import { type Message, Role } from '../../types';
import type { Attachment } from '../../types';
import { SERVER_SYSTEM_PROMPT_TOKEN_ESTIMATE, estimateRequestContextUsage } from '../requestContextUsage';
import { collectClearedToolNames, collectDroppedToolNames, collectRemovedFiles } from './audit';
import { SUMMARY_TURN_PREFIX, collapseCompactedChain } from './collapse';
import { CLEARED_TOOL_RESULT_PLACEHOLDER, IMAGE_TOKEN_ESTIMATE } from './constants';
import { compactConversation } from './engine';
import { NotEnoughToCompactError, partitionChain } from './partition';
import { clearOldToolResults, dropToolPairs, stripContext } from './strategies';
import { getLatestCompactionBoundary } from './summarizedMessages';
import { estimateChainAttachmentTokens } from './tokens';
import { buildTranscript } from './transcript';

let seq = 0;
function textMsg(role: Role, content: string, overrides: Partial<Message> = {}): Message {
    seq += 1;
    return {
        id: `m${seq}`,
        conversationId: 'conv',
        createdAt: new Date(Date.now() + seq).toISOString(),
        role,
        blocks: [{ type: 'text', content }],
        ...overrides,
    };
}

it('keeps separate paragraphs when compaction drops tool blocks', () => {
    const message = textMsg(Role.Assistant, '', {
        blocks: [
            { type: 'text', content: 'Before tool.' },
            { type: 'tool_call', content: '{"name":"weather"}' },
            { type: 'tool_result', content: '{}' },
            { type: 'text', content: 'After tool.' },
            { type: 'text', content: ' Another paragraph.' },
        ],
        thinkingTimeline: [
            { type: 'reasoning', content: 'Check.', timestamp: 1, beforeBlockIndex: 1 },
            { type: 'reasoning', content: 'Compare.', timestamp: 2, beforeBlockIndex: 4 },
        ],
    });

    expect(buildTranscript([message])).toContain('After tool.\nAnother paragraph.');
    expect(buildTranscript(dropToolPairs([message]).messages)).toBe(
        'Assistant: Before tool.\nAfter tool.\nAnother paragraph.'
    );
});

function toolMsg(content: string): Message {
    seq += 1;
    return {
        id: `t${seq}`,
        conversationId: 'conv',
        createdAt: new Date(Date.now() + seq).toISOString(),
        role: Role.Assistant,
        blocks: [
            { type: 'tool_call', content: '{"name":"web_search"}' },
            { type: 'tool_result', content },
        ],
    };
}

beforeEach(() => {
    seq = 0;
});

it('summarizes tool images by filename without sending their encoded bytes as text', () => {
    const data = btoa('\x89PNG\r\n\x1a\n' + 'x'.repeat(40_000));
    const content = JSON.stringify({
        type: 'lumo_file_image',
        image_id: 'image',
        path: '/cat.png',
        mime_type: 'image/png',
        data,
    });
    const message = toolMsg('Image read from /cat.png');
    const block = message.blocks![1];
    if (block.type === 'tool_result') block.toolImages = [JSON.parse(content)];
    const transcript = buildTranscript([message]);
    expect(transcript).toContain('[tool result] Image read from /cat.png');
    expect(transcript).not.toContain(data);
});

describe('partitionChain', () => {
    it('throws when there is nothing to compact', () => {
        expect(() => partitionChain([textMsg(Role.User, 'hi')])).toThrow(NotEnoughToCompactError);
    });

    it('keeps both head and tail non-empty', () => {
        const chain = [
            textMsg(Role.User, 'a'),
            textMsg(Role.Assistant, 'b'),
            textMsg(Role.User, 'c'),
            textMsg(Role.Assistant, 'd'),
        ];
        const { head, tail } = partitionChain(chain, { keepRecentTokenBudget: 1, keepMinRecentMessages: 1 });
        expect(head.length).toBeGreaterThanOrEqual(1);
        expect(tail.length).toBeGreaterThanOrEqual(1);
        expect(head.length + tail.length).toBe(chain.length);
        // The most recent message is always preserved.
        expect(tail[tail.length - 1].id).toBe(chain[chain.length - 1].id);
    });

    it('includes attachment tokens when sizing the recent tail', () => {
        const fullAttachment = (id: string, filename: string, tokens: number): Attachment =>
            ({ id, filename, tokenCount: tokens, markdown: 'x', processing: false }) as unknown as Attachment;

        const old1 = textMsg(Role.User, 'old 1');
        const old2 = textMsg(Role.Assistant, 'old 2');
        const heavy = textMsg(Role.User, 'latest with file', {
            attachments: [{ id: 'a1', filename: 'big.pdf' }] as any,
        });
        const chain = [old1, old2, heavy];
        const attachments = [fullAttachment('a1', 'big.pdf', 30_000)];

        const withoutAttachments = partitionChain(chain, {
            keepRecentTokenBudget: 10_000,
            keepMinRecentMessages: 1,
        });
        const withAttachments = partitionChain(chain, {
            keepRecentTokenBudget: 10_000,
            keepMinRecentMessages: 1,
            attachments,
        });

        expect(withoutAttachments.head).toHaveLength(1);
        expect(withAttachments.head).toHaveLength(2);
        expect(withAttachments.tail.map((m) => m.id)).toEqual([heavy.id]);
    });

    it('stops the tail before a file-heavy message pushes it over the budget', () => {
        const fullAttachment = (id: string, filename: string, tokens: number): Attachment =>
            ({ id, filename, tokenCount: tokens, markdown: 'x', processing: false }) as unknown as Attachment;

        const oldest = textMsg(Role.User, 'oldest');
        const heavy = textMsg(Role.User, 'heavy history', {
            attachments: [{ id: 'a1', filename: 'big.pdf' }] as any,
        });
        const recentA = textMsg(Role.Assistant, 'recent answer');
        const recentB = textMsg(Role.User, 'current question');

        const { head, tail } = partitionChain([oldest, heavy, recentA, recentB], {
            keepRecentTokenBudget: 10_000,
            keepMinRecentMessages: 2,
            attachments: [fullAttachment('a1', 'big.pdf', 80_000)],
        });

        // The 80K message belongs in the summarized head; keeping it would leave the
        // tail eight times over budget and give compaction nothing worth reclaiming.
        expect(head.map((m) => m.id)).toEqual([oldest.id, heavy.id]);
        expect(tail.map((m) => m.id)).toEqual([recentA.id, recentB.id]);
    });
});

describe('strategies', () => {
    it('clearOldToolResults clears all but the most recent N results', () => {
        const messages = [toolMsg('result-1'), toolMsg('result-2'), toolMsg('result-3')];
        const { messages: out, affected } = clearOldToolResults(messages, 1);
        expect(affected).toBe(2);
        const results = out.flatMap((m) => m.blocks ?? []).filter((b) => b.type === 'tool_result');
        expect(results[0].content).toBe(CLEARED_TOOL_RESULT_PLACEHOLDER);
        expect(results[1].content).toBe(CLEARED_TOOL_RESULT_PLACEHOLDER);
        expect(results[2].content).toBe('result-3');
    });

    it('dropToolPairs removes all tool blocks', () => {
        const messages = [toolMsg('r1'), textMsg(Role.Assistant, 'prose')];
        const { messages: out, affected } = dropToolPairs(messages);
        expect(affected).toBe(2); // one tool_call + one tool_result
        const toolBlocks = out.flatMap((m) => m.blocks ?? []).filter((b) => b.type !== 'text');
        expect(toolBlocks).toHaveLength(0);
    });

    it('stripContext removes the context field', () => {
        const messages = [textMsg(Role.User, 'q', { context: 'big file content' })];
        const { messages: out, affected } = stripContext(messages);
        expect(affected).toBe(1);
        expect(out[0].context).toBeUndefined();
    });
});

describe('compactConversation', () => {
    it('throws when text-only compaction would reclaim no tokens', async () => {
        const chain = [textMsg(Role.User, 'hello'), textMsg(Role.Assistant, 'hi'), textMsg(Role.User, 'how are you')];
        const summarize = vi.fn();

        await expect(compactConversation(chain, undefined, { targetTokens: 1e9, summarize })).rejects.toThrow(
            NotEnoughToCompactError
        );
        expect(summarize).not.toHaveBeenCalled();
    });

    it('falls back to the LLM summary when reduction is insufficient', async () => {
        const big = 'x'.repeat(8000);
        const chain = [
            textMsg(Role.User, big),
            textMsg(Role.Assistant, big),
            textMsg(Role.User, big),
            textMsg(Role.Assistant, big),
            textMsg(Role.User, 'latest question'),
        ];
        const summarize = vi.fn().mockResolvedValue('CONDENSED SUMMARY');
        const result = await compactConversation(chain, undefined, {
            targetTokens: 10,
            keepRecentTokenBudget: 10,
            keepMinRecentMessages: 1,
            summarize,
        });
        expect(summarize).toHaveBeenCalledTimes(1);
        expect(result.summary).toBe('CONDENSED SUMMARY');
        expect(result.stats.usedLlmSummary).toBe(true);
        expect(result.stats.appliedStrategies).toContain('llm_summary');
        expect(result.stats.tokensRemoved).toBeGreaterThan(0);
        // The latest question is preserved verbatim.
        expect(result.keptMessageIds).toContain(chain[chain.length - 1].id);
    });

    it('clears tool results before resorting to the LLM', async () => {
        const big = 'y'.repeat(8000);
        const chain = [
            toolMsg(big),
            toolMsg(big),
            toolMsg(big),
            toolMsg(big),
            toolMsg(big),
            textMsg(Role.User, 'latest'),
        ];
        const summarize = vi.fn().mockResolvedValue('SUMMARY');
        const result = await compactConversation(chain, undefined, {
            targetTokens: 5000,
            keepRecentTokenBudget: 10,
            keepMinRecentMessages: 1,
            summarize,
        });
        expect(result.stats.appliedStrategies[0]).toBe('clear_tool_results');
        expect(result.stats.clearedToolResultCount).toBeGreaterThan(0);
        expect(result.stats.audit?.clearedTools).toContain('web_search');
    });

    it('records removed files in audit metadata', async () => {
        const chain = [
            textMsg(Role.User, 'review this', {
                attachments: [{ id: 'a1', filename: 'contract.pdf' }],
                contextFiles: ['a2'],
            } as Partial<Message>),
            textMsg(Role.Assistant, 'done'),
            textMsg(Role.User, 'latest'),
        ];
        const attachments = [
            { id: 'a1', filename: 'contract.pdf', tokenCount: 5000, markdown: 'x', processing: false },
            { id: 'a2', filename: 'evidence.xlsx', tokenCount: 3000, markdown: 'x', processing: false },
        ] as Attachment[];

        const result = await compactConversation(chain, undefined, {
            targetTokens: 1e9,
            attachments,
            keepRecentTokenBudget: 1,
            keepMinRecentMessages: 1,
        });

        expect(result.stats.audit?.removedFiles).toEqual(['contract.pdf', 'evidence.xlsx']);
    });

    it('does not re-summarize messages already collapsed by an earlier boundary', async () => {
        const oldUser = textMsg(Role.User, 'OLD_USER_CONTENT');
        const oldAssistant = textMsg(Role.Assistant, 'OLD_ASSISTANT_CONTENT');
        const keptAfterFirst = textMsg(Role.User, 'KEPT'.repeat(8000));
        const firstBoundary = textMsg(Role.Assistant, '', {
            compaction: {
                summary: 'FIRST SUMMARY',
                summarizedMessageIds: [oldUser.id, oldAssistant.id],
                keptMessageIds: [keptAfterFirst.id],
                stats: {
                    tokensBefore: 100,
                    tokensAfter: 10,
                    tokensRemoved: 90,
                    summarizedMessageCount: 2,
                    keptMessageCount: 1,
                    clearedToolResultCount: 0,
                    appliedStrategies: ['llm_summary'],
                    usedLlmSummary: true,
                },
                createdAt: new Date().toISOString(),
            },
        });
        const latestQuestion = textMsg(Role.User, 'latest question');
        const chain = [oldUser, oldAssistant, keptAfterFirst, firstBoundary, latestQuestion];

        const summarize = vi.fn().mockResolvedValue('SECOND SUMMARY');
        const result = await compactConversation(chain, undefined, {
            targetTokens: 10,
            keepRecentTokenBudget: 10,
            keepMinRecentMessages: 1,
            summarize,
        });

        expect(summarize).toHaveBeenCalledTimes(1);
        expect(summarize.mock.calls[0][0]).not.toContain('OLD_USER_CONTENT');
        expect(summarize.mock.calls[0][0]).not.toContain('OLD_ASSISTANT_CONTENT');
        expect(result.summarizedMessageIds).not.toContain(oldUser.id);
        expect(result.summarizedMessageIds).not.toContain(oldAssistant.id);
        expect(result.summarizedMessageIds).toContain(keptAfterFirst.id);
    });

    it('carries an earlier summary forward so its history is not lost', async () => {
        const oldUser = textMsg(Role.User, 'OLD_USER_CONTENT');
        const keptAfterFirst = textMsg(Role.User, 'KEPT'.repeat(8000));
        const firstBoundary = textMsg(Role.Assistant, '', {
            compaction: {
                summary: 'FIRST SUMMARY',
                summarizedMessageIds: [oldUser.id],
                keptMessageIds: [keptAfterFirst.id],
                stats: {
                    tokensBefore: 100,
                    tokensAfter: 10,
                    tokensRemoved: 90,
                    summarizedMessageCount: 1,
                    keptMessageCount: 1,
                    clearedToolResultCount: 0,
                    appliedStrategies: ['llm_summary'],
                    usedLlmSummary: true,
                },
                createdAt: new Date().toISOString(),
            },
        });
        const chain = [oldUser, keptAfterFirst, firstBoundary, textMsg(Role.User, 'latest question')];

        const summarize = vi.fn().mockResolvedValue('SECOND SUMMARY');
        await compactConversation(chain, undefined, {
            targetTokens: 10,
            keepRecentTokenBudget: 10,
            keepMinRecentMessages: 1,
            summarize,
        });

        // Only the newest boundary's summary is ever sent, so the second pass has to
        // subsume the first — otherwise the history behind 'FIRST SUMMARY' disappears.
        expect(summarize.mock.calls[0][0]).toContain('FIRST SUMMARY');
    });

    it('keeps the carried summary readable instead of nesting display preambles', async () => {
        const oldUser = textMsg(Role.User, 'OLD_USER_CONTENT');
        const keptAfterFirst = textMsg(Role.User, 'KEPT'.repeat(8000));
        const firstBoundary = textMsg(Role.Assistant, '', {
            compaction: {
                summary: 'FIRST SUMMARY',
                summarizedMessageIds: [oldUser.id],
                keptMessageIds: [keptAfterFirst.id],
                stats: {
                    tokensBefore: 100,
                    tokensAfter: 10,
                    tokensRemoved: 90,
                    summarizedMessageCount: 1,
                    keptMessageCount: 1,
                    clearedToolResultCount: 0,
                    appliedStrategies: ['llm_summary'],
                    usedLlmSummary: true,
                },
                createdAt: new Date().toISOString(),
            },
        });
        const chain = [oldUser, keptAfterFirst, firstBoundary, textMsg(Role.User, 'latest question')];

        const summarize = vi.fn().mockResolvedValue('SECOND SUMMARY');
        await compactConversation(chain, undefined, {
            targetTokens: 10,
            keepRecentTokenBudget: 10,
            keepMinRecentMessages: 1,
            summarize,
        });

        expect(summarize.mock.calls[0][0]).not.toContain(SUMMARY_TURN_PREFIX);
    });

    it('throws when compaction would reclaim no tokens', async () => {
        const onlyContent = 'x'.repeat(400);
        const chain = [
            textMsg(Role.User, onlyContent),
            textMsg(Role.Assistant, 'reply'),
            textMsg(Role.User, 'latest question'),
        ];

        await expect(
            compactConversation(chain, undefined, {
                targetTokens: 1_000_000,
                keepRecentTokenBudget: 10,
                keepMinRecentMessages: 1,
            })
        ).rejects.toThrow(NotEnoughToCompactError);
    });
});

describe('compaction audit helpers', () => {
    it('collects cleared and dropped tool names separately', () => {
        const before = [toolMsg('result-1'), toolMsg('result-2'), textMsg(Role.Assistant, 'prose')];
        const afterClear = clearOldToolResults(before, 1).messages;
        expect(collectClearedToolNames(before, afterClear)).toEqual(['web_search']);

        const afterDrop = dropToolPairs(before).messages;
        expect(collectDroppedToolNames(before, afterDrop)).toEqual(['web_search']);
    });

    it('collects filenames from attachments and context files', () => {
        const messages = [
            textMsg(Role.User, 'x', {
                attachments: [{ id: 'a1', filename: 'a.pdf' }],
                contextFiles: ['a2'],
            } as Partial<Message>),
        ];
        const attachments = [{ id: 'a2', filename: 'b.xlsx' }] as Attachment[];
        expect(collectRemovedFiles(messages, attachments)).toEqual(['a.pdf', 'b.xlsx']);
    });
});

describe('estimateRequestContextUsage', () => {
    it('counts text content and adds a flat estimate per image', () => {
        const turns = [
            { role: Role.User, content: 'a'.repeat(40) }, // ~10 tokens
            { role: Role.User, content: 'image turn', images: [{ encrypted: false, image_id: 'i', data: 'x' }] },
        ];
        const tokens = estimateRequestContextUsage(turns).usedTokens;
        expect(tokens).toBe(SERVER_SYSTEM_PROMPT_TOKEN_ESTIMATE + 13 + IMAGE_TOKEN_ESTIMATE);
    });
});

describe('estimateChainAttachmentTokens', () => {
    const fullAttachment = (id: string, filename: string, tokens: number): Attachment =>
        ({ id, filename, tokenCount: tokens, markdown: 'x', processing: false }) as unknown as Attachment;

    it('counts active attachments and ignores excluded files', () => {
        const msg = textMsg(Role.User, 'see files', {
            id: 'mA',
            attachments: [
                { id: 'a1', filename: 'keep.md' },
                { id: 'a2', filename: 'drop.md' },
            ] as any,
        });
        const all = [fullAttachment('a1', 'keep.md', 100), fullAttachment('a2', 'drop.md', 900)];

        const noFilter = estimateChainAttachmentTokens([msg], all, []);
        const withFilter = estimateChainAttachmentTokens([msg], all, [{ messageId: 'mA', excludedFiles: ['drop.md'] }]);

        expect(noFilter).toBe(1000);
        expect(withFilter).toBe(100);
    });
});

describe('collapseCompactedChain', () => {
    it('returns the chain untouched when there is no boundary', () => {
        const chain = [textMsg(Role.User, 'a'), textMsg(Role.Assistant, 'b')];
        const { summaryTurn, chain: out } = collapseCompactedChain(chain);
        expect(summaryTurn).toBeNull();
        expect(out).toBe(chain);
    });

    it('drops summarized messages and markers and injects a summary turn', () => {
        const u1 = textMsg(Role.User, 'old question');
        const a1 = textMsg(Role.Assistant, 'old answer');
        const u2 = textMsg(Role.User, 'recent question');
        const boundary = textMsg(Role.Assistant, '', {
            compaction: {
                summary: 'SUMMARY OF OLD STUFF',
                summarizedMessageIds: [u1.id, a1.id],
                keptMessageIds: [u2.id],
                stats: {
                    tokensBefore: 100,
                    tokensAfter: 10,
                    tokensRemoved: 90,
                    summarizedMessageCount: 2,
                    keptMessageCount: 1,
                    clearedToolResultCount: 0,
                    appliedStrategies: ['llm_summary'],
                    usedLlmSummary: true,
                },
                createdAt: new Date().toISOString(),
            },
        });
        const u3 = textMsg(Role.User, 'newest question');

        const { summaryTurn, chain: out } = collapseCompactedChain([u1, a1, u2, boundary, u3]);
        expect(summaryTurn).not.toBeNull();
        expect(summaryTurn!.role).toBe(Role.System);
        expect(summaryTurn!.content).toContain('SUMMARY OF OLD STUFF');
        expect(out.map((m) => m.id)).toEqual([u2.id, u3.id]);
    });

    it('uses only the latest boundary summary when multiple boundaries exist', () => {
        const u1 = textMsg(Role.User, 'old');
        const boundary1 = textMsg(Role.Assistant, '', {
            compaction: {
                summary: 'FIRST SUMMARY',
                summarizedMessageIds: [u1.id],
                keptMessageIds: [],
                stats: {
                    tokensBefore: 10,
                    tokensAfter: 2,
                    tokensRemoved: 8,
                    summarizedMessageCount: 1,
                    keptMessageCount: 0,
                    clearedToolResultCount: 0,
                    appliedStrategies: ['llm_summary'],
                    usedLlmSummary: true,
                },
                createdAt: new Date().toISOString(),
            },
        });
        const u2 = textMsg(Role.User, 'recent');
        const boundary2 = textMsg(Role.Assistant, '', {
            compaction: {
                summary: 'LATEST SUMMARY',
                summarizedMessageIds: [u2.id],
                keptMessageIds: [],
                stats: {
                    tokensBefore: 10,
                    tokensAfter: 2,
                    tokensRemoved: 8,
                    summarizedMessageCount: 1,
                    keptMessageCount: 0,
                    clearedToolResultCount: 0,
                    appliedStrategies: ['llm_summary'],
                    usedLlmSummary: true,
                },
                createdAt: new Date().toISOString(),
            },
        });

        const { summaryTurn } = collapseCompactedChain([u1, boundary1, u2, boundary2]);
        expect(summaryTurn!.content).toContain('LATEST SUMMARY');
        expect(summaryTurn!.content).not.toContain('FIRST SUMMARY');
        expect(getLatestCompactionBoundary([u1, boundary1, u2, boundary2])?.id).toBe(boundary2.id);
    });

    it('uses the previous done boundary while a newer boundary is still compacting', () => {
        const u1 = textMsg(Role.User, 'old');
        const doneBoundary = textMsg(Role.Assistant, '', {
            compaction: {
                status: 'done',
                summary: 'DONE SUMMARY',
                summarizedMessageIds: [u1.id],
                keptMessageIds: [],
                stats: {
                    tokensBefore: 10,
                    tokensAfter: 2,
                    tokensRemoved: 8,
                    summarizedMessageCount: 1,
                    keptMessageCount: 0,
                    clearedToolResultCount: 0,
                    appliedStrategies: ['llm_summary'],
                    usedLlmSummary: true,
                },
                createdAt: new Date().toISOString(),
            },
        });
        const compactingBoundary = textMsg(Role.Assistant, '', {
            compaction: {
                status: 'compacting',
                summary: '',
                summarizedMessageIds: [],
                keptMessageIds: [],
                stats: {
                    tokensBefore: 0,
                    tokensAfter: 0,
                    tokensRemoved: 0,
                    summarizedMessageCount: 0,
                    keptMessageCount: 0,
                    clearedToolResultCount: 0,
                    appliedStrategies: [],
                    usedLlmSummary: false,
                },
                createdAt: new Date().toISOString(),
            },
        });

        const { summaryTurn, chain } = collapseCompactedChain([u1, doneBoundary, compactingBoundary]);
        expect(getLatestCompactionBoundary([u1, doneBoundary, compactingBoundary])?.id).toBe(doneBoundary.id);
        expect(summaryTurn?.content).toContain('DONE SUMMARY');
        expect(chain.map((m) => m.id)).toEqual([]);
    });
});
