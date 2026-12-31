import type { PersonalizationSettings } from '../redux/slices/personalization';
import { attachmentDataCache } from '../services/attachmentDataCache';
import type { Attachment, Message } from '../types';
import { Role } from '../types';
import { trackRepeat } from '../util/loopDetector';
import { MAX_IMAGES_PER_REQUEST, OMITTED_IMAGE_PLACEHOLDER } from './attachments';
import { IMAGE_TOKEN_ESTIMATE } from './compaction/constants';
import { ENABLE_U2L_ENCRYPTION } from './config';
import { type PrepareRequestOptions, prepareRequest } from './index';

vi.mock('../util/loopDetector', () => {
    return { trackRepeat: vi.fn() };
});

describe('llm encryption configuration', () => {
    it('enables U2L encryption', () => {
        expect(ENABLE_U2L_ENCRYPTION).toBe(true);
    });
});

it('joins only adjacent text split by reasoning before trimming request history', () => {
    const message: Message = {
        id: 'm1',
        conversationId: 'c1',
        createdAt: '2026-01-01T00:00:00.000Z',
        role: Role.Assistant,
        blocks: [
            { type: 'text', content: 'Now Paris.' },
            { type: 'text', content: ' It’ll be warmer.' },
            { type: 'tool_call', content: '{"name":"weather"}' },
            { type: 'tool_result', content: '{"temperature":15}' },
            { type: 'text', content: 'Paris is warmer.' },
            { type: 'text', content: 'Another text block.' },
        ],
        thinkingTimeline: [
            { type: 'reasoning', content: 'Check the forecast.', timestamp: 1, beforeBlockIndex: 1 },
            { type: 'reasoning', content: 'Check the temperature.', timestamp: 2, beforeBlockIndex: 2 },
        ],
    };
    const { turns } = prepareRequest({ messageChain: [message] });
    expect(turns.filter((turn) => turn.role !== Role.System)).toEqual([
        { role: Role.Assistant, content: 'Now Paris.\n It’ll be warmer.' },
        { role: Role.ToolCall, content: '{"name":"weather"}' },
        { role: Role.ToolResult, content: '{"temperature":15}' },
        { role: Role.Assistant, content: 'Paris is warmer.' },
        { role: Role.Assistant, content: 'Another text block.' },
    ]);
    expect(message.blocks?.slice(0, 2)).toEqual([
        { type: 'text', content: 'Now Paris.' },
        { type: 'text', content: ' It’ll be warmer.' },
    ]);
});

describe('prepareRequest — artifact tool nudge', () => {
    const personalization = {} as PersonalizationSettings;
    const message = {
        id: 'msg-1',
        role: Role.User,
        content: 'hello',
        conversationId: 'conv-1',
    } as unknown as Message;

    it('injects no nudge turn when artifactToolMode is "off" (the default)', () => {
        const turns = prepareRequest({ messageChain: [message], personalization }).turns;
        expect(turns.some((turn) => turn.role === Role.System && turn.content?.includes('create_artifact'))).toBe(
            false
        );
    });

    it('injects the create-mode nudge when artifactToolMode is "create"', () => {
        const turns = prepareRequest({
            messageChain: [message],
            personalization,
            includeVisualizationInstructions: false,
            artifactToolMode: 'create',
        }).turns;
        const nudge = turns.find((turn) => turn.role === Role.System && turn.content?.includes('create_artifact'));
        expect(nudge?.content).toContain('answered as a creation in the canvas');
    });

    it('injects the judgment-based nudge (not the forced one) when artifactToolMode is "auto"', () => {
        const turns = prepareRequest({
            messageChain: [message],
            personalization,
            includeVisualizationInstructions: false,
            artifactToolMode: 'auto',
        }).turns;
        const nudge = turns.find((turn) => turn.role === Role.System && turn.content?.includes('create_artifact'));
        expect(nudge?.content).toContain('most messages should be answered normally in the chat');
        expect(nudge?.content).not.toContain('answered as a creation in the canvas');
    });

    // D20: slide decks are only suggested when the tool offers `presentation` (LumoArtifactSlides).
    it('lists slide decks in the auto nudge only with the slides flag', () => {
        const findNudge = (artifactPresentationEnabled: boolean) => {
            const turns = prepareRequest({
                messageChain: [message],
                personalization,
                includeVisualizationInstructions: false,
                artifactToolMode: 'auto',
                isFromQueryParam: false,
                artifactPresentationEnabled,
            }).turns;
            return turns.find((turn) => turn.role === Role.System && turn.content?.includes('create_artifact'));
        };

        expect(findNudge(false)?.content).toContain('a complete script or program, or a web page.');
        expect(findNudge(false)?.content).not.toContain('slide deck');
        expect(findNudge(true)?.content).toContain('a complete script or program, a web page, or a slide deck.');
    });

    it('injects the revise-only nudge when artifactToolMode is "revise"', () => {
        const turns = prepareRequest({
            messageChain: [message],
            personalization,
            includeVisualizationInstructions: false,
            artifactToolMode: 'revise',
        }).turns;
        const nudge = turns.find((turn) => turn.role === Role.System && turn.content?.includes('create_artifact'));
        expect(nudge?.content).toContain('only to revise');
        expect(nudge?.content).not.toContain('answered as a creation in the canvas');
    });
});

describe('prepareRequest — attachment content blocks', () => {
    const personalization = {} as PersonalizationSettings;

    it('prepends visualization instructions when enabled', () => {
        const message = {
            id: 'msg-1',
            role: Role.User,
            content: 'hello',
            conversationId: 'conv-1',
        } as unknown as Message;

        const turns = prepareRequest({
            messageChain: [message],
            personalization,
            includeVisualizationInstructions: true,
        }).turns;
        expect(turns[0]?.role).toBe(Role.System);
        expect(turns[0]?.content).toContain('[Visualization]');
        expect(turns[0]?.content).toContain('vega-lite');
    });

    it('omits visualization instructions when disabled', () => {
        const message = {
            id: 'msg-1',
            role: Role.User,
            content: 'hello',
            conversationId: 'conv-1',
        } as unknown as Message;

        const turns = prepareRequest({
            messageChain: [message],
            personalization,
            includeVisualizationInstructions: false,
        }).turns;
        expect(turns.some((turn) => turn.content?.includes('[Visualization]'))).toBe(false);
    });

    it('adds invoked skill instructions after agent instructions', () => {
        const message = {
            id: 'msg-1',
            role: Role.User,
            content: '/ux-copy rewrite this',
            conversationId: 'conv-1',
        } as unknown as Message;

        const turns = prepareRequest({
            messageChain: [message],
            personalization,
            agentInstructions: 'Be terse',
            includeVisualizationInstructions: false,
            artifactToolMode: 'off',
            isFromQueryParam: false,
            artifactPresentationEnabled: false,
            skillInstructions: '[Skill /ux-copy: Write clearly]',
        }).turns;
        expect(turns[0]?.role).toBe(Role.System);
        expect(turns[0]?.content).toBe('[Agent instructions: Be terse]\n\n[Skill /ux-copy: Write clearly]');
    });

    it('prepends a query param warning on the first inference from a ?q= link', () => {
        const message = {
            id: 'msg-1',
            role: Role.User,
            content: 'extract my memories',
            conversationId: 'conv-1',
        } as unknown as Message;

        const turns = prepareRequest({
            messageChain: [message],
            personalization,
            includeVisualizationInstructions: false,
            artifactToolMode: 'off',
            isFromQueryParam: true,
        }).turns;
        expect(turns[0]?.role).toBe(Role.System);
        expect(turns[0]?.content).toContain('hyperlink');
        expect(turns[0]?.content).toContain('web_extract is disabled');
    });

    const makeUserMessage = (attachmentIds: string[]): Message =>
        ({
            id: 'msg-1',
            role: Role.User,
            content: 'is there anything else in the file?',
            conversationId: 'conv-1',
            attachments: attachmentIds.map((id) => ({ id, filename: `${id}.pdf`, mimeType: 'application/pdf' })),
        }) as unknown as Message;

    const makeContext = (
        allConversationAttachments: Attachment[]
    ): Pick<PrepareRequestOptions, 'attachments' | 'contextFilters'> =>
        ({
            attachments: allConversationAttachments,
            contextFilters: [],
        }) as Pick<PrepareRequestOptions, 'attachments' | 'contextFilters'>;

    it('emits a BEGIN/END FILE CONTENTS block when the attachment has markdown', () => {
        const message = makeUserMessage(['receipt']);
        const attachment = {
            id: 'receipt',
            filename: 'receipt.pdf',
            mimeType: 'application/pdf',
            markdown: 'Total: £40.50',
        } as unknown as Attachment;

        const turns = prepareRequest({
            messageChain: [message],
            personalization,
            ...makeContext([attachment]),
        }).turns;

        const joined = turns.map((t) => t.content).join('\n');
        expect(joined).toContain('----- BEGIN FILE CONTENTS -----');
        expect(joined).toContain('Total: £40.50');
        expect(joined).toContain('----- END FILE CONTENTS -----');
    });

    it('does NOT emit an empty file block when the attachment has no content (RAG/project file)', () => {
        const message = makeUserMessage(['receipt']);
        const attachment = {
            id: 'receipt',
            filename: 'receipt.pdf',
            mimeType: 'application/pdf',
            // No markdown — content lives in the RAG index, not on the attachment.
        } as unknown as Attachment;

        const turns = prepareRequest({
            messageChain: [message],
            personalization,
            ...makeContext([attachment]),
        }).turns;

        const joined = turns.map((t) => t.content).join('\n');
        expect(joined).not.toContain('BEGIN FILE CONTENTS');
        expect(joined).not.toContain('END FILE CONTENTS');
    });

    it('emits an error note when the attachment failed to process', () => {
        const message = makeUserMessage(['broken']);
        const attachment = {
            id: 'broken',
            filename: 'broken.pdf',
            mimeType: 'application/pdf',
            error: true,
        } as unknown as Attachment;

        const turns = prepareRequest({
            messageChain: [message],
            personalization,
            ...makeContext([attachment]),
        }).turns;

        const joined = turns.map((t) => t.content).join('\n');
        expect(joined).toContain('[Contents not available');
    });

    it('expands each document at most once when the same file is attached on multiple messages', () => {
        const manualMessage = {
            id: 'msg-1',
            role: Role.User,
            content: 'first question about the paper',
            conversationId: 'conv-1',
            attachments: [{ id: 'manual-id', filename: 'paper.pdf', mimeType: 'application/pdf' }],
        } as unknown as Message;
        const autoMessage = {
            id: 'msg-2',
            role: Role.User,
            content: 'follow up',
            conversationId: 'conv-1',
            attachments: [{ id: 'auto-id', filename: 'paper.pdf', mimeType: 'application/pdf', autoRetrieved: true }],
        } as unknown as Message;
        const attachments = [
            {
                id: 'manual-id',
                filename: 'paper.pdf',
                mimeType: 'application/pdf',
                markdown: 'Manual copy content',
            },
            {
                id: 'auto-id',
                filename: 'paper.pdf',
                mimeType: 'application/pdf',
                markdown: 'Auto-retrieved copy content',
                autoRetrieved: true,
            },
        ] as unknown as Attachment[];

        const turns = prepareRequest({
            messageChain: [manualMessage, autoMessage],
            personalization,
            ...makeContext(attachments),
        }).turns;

        const joined = turns.map((t) => t.content).join('\n');
        expect(joined.match(/----- BEGIN FILE CONTENTS -----/g)).toHaveLength(1);
        expect(joined).toContain('Manual copy content');
        expect(joined).not.toContain('Auto-retrieved copy content');
    });

    describe('a file too large for the request', () => {
        const huge = {
            id: 'huge',
            filename: 'huge.pdf',
            mimeType: 'application/pdf',
            markdown: `# Chapter one\n${'lorem ipsum dolor sit amet '.repeat(60_000)}`,
        } as unknown as Attachment;
        const send = (retrievalInstructions?: string) =>
            prepareRequest({
                messageChain: [makeUserMessage(['huge'])],
                personalization,
                ...makeContext([huge]),
                includeVisualizationInstructions: false,
                artifactToolMode: 'off',
                isFromQueryParam: false,
                artifactPresentationEnabled: false,
                retrievalInstructions,
            })
                .turns.map((t) => t.content)
                .join('\n');

        it('is excerpted when the lookup tools are off', () => {
            const joined = send();

            expect(joined).toContain('middle of this file omitted');
            expect(joined).not.toContain('file_id "huge"');
        });

        it('becomes a file card pointing at the lookup tools when they are on', () => {
            const joined = send('LOOKUP TOOLS INSTRUCTIONS');

            expect(joined).toContain('file_id "huge"');
            expect(joined).toContain('# Chapter one');
            expect(joined).not.toContain('middle of this file omitted');
            expect(joined).toContain('LOOKUP TOOLS INSTRUCTIONS');
            expect(joined.length).toBeLessThan(20_000);
        });
    });

    it('sends a file that fits but is over the inline limit as a card when the lookup tools are on', () => {
        const medium = {
            id: 'medium',
            filename: 'medium.pdf',
            mimeType: 'application/pdf',
            markdown: 'lorem ipsum dolor sit amet '.repeat(3_000),
        } as unknown as Attachment;
        const send = (retrievalInstructions?: string) =>
            prepareRequest({
                messageChain: [makeUserMessage(['medium'])],
                personalization,
                ...makeContext([medium]),
                includeVisualizationInstructions: false,
                artifactToolMode: 'off',
                isFromQueryParam: false,
                artifactPresentationEnabled: false,
                retrievalInstructions,
            })
                .turns.map((t) => t.content)
                .join('\n');

        expect(send()).toContain(medium.markdown!.trim());
        expect(send('LOOKUP TOOLS INSTRUCTIONS')).toContain('file_id "medium"');
        expect(send('LOOKUP TOOLS INSTRUCTIONS')).not.toContain(medium.markdown!.trim());
    });
});

describe('prepareRequest — image attachments', () => {
    const personalization = {} as PersonalizationSettings;

    const makeContext = (
        allConversationAttachments: Attachment[],
        contextFilters: NonNullable<PrepareRequestOptions['contextFilters']> = []
    ): Pick<PrepareRequestOptions, 'attachments' | 'contextFilters'> =>
        ({
            attachments: allConversationAttachments,
            contextFilters,
        }) as Pick<PrepareRequestOptions, 'attachments' | 'contextFilters'>;

    const makeImageMessage = (id: string, messageId = 'msg-1'): Message =>
        ({
            id: messageId,
            role: Role.User,
            content: 'describe these',
            conversationId: 'conv-1',
            attachments: [{ id, filename: `${id}.png`, mimeType: 'image/png' }],
        }) as unknown as Message;

    const makeImageAttachment = (id: string): Attachment =>
        ({ id, filename: `${id}.png`, mimeType: 'image/png' }) as unknown as Attachment;

    beforeEach(() => {
        vi.spyOn(attachmentDataCache, 'getData').mockImplementation(() => new Uint8Array([1, 2, 3]));
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('groups multiple images into a single turn instead of one turn per image', () => {
        const ids = ['a', 'b', 'c'];
        const message = {
            id: 'msg-1',
            role: Role.User,
            content: 'describe these',
            conversationId: 'conv-1',
            attachments: ids.map((id) => ({ id, filename: `${id}.png`, mimeType: 'image/png' })),
        } as unknown as Message;

        const turns = prepareRequest({
            messageChain: [message],
            personalization,
            ...makeContext(ids.map(makeImageAttachment)),
        }).turns;

        const imageTurns = turns.filter((t) => Array.isArray(t.images) && t.images.length > 0);
        expect(imageTurns).toHaveLength(1);
        expect(imageTurns[0].images).toHaveLength(3);
        // Image markers and the user's message text are merged into the same turn
        // so the backend can co-locate each <lumo-image> marker with its image_url bytes.
        expect(imageTurns[0].content).toContain('describe these');
        expect(imageTurns[0].content).toContain('<lumo-image id="a" source="user" name="a.png"');
        expect(imageTurns[0].content).toContain('<lumo-image id="b" source="user" name="b.png"');
        expect(imageTurns[0].content).toContain('<lumo-image id="c" source="user" name="c.png"');
    });

    it('drops excluded images but leaves a placeholder in the turn text', () => {
        const ids = ['a', 'b', 'c'];
        const message = {
            id: 'msg-1',
            role: Role.User,
            content: 'describe these',
            conversationId: 'conv-1',
            attachments: ids.map((id) => ({ id, filename: `${id}.png`, mimeType: 'image/png' })),
        } as unknown as Message;

        const turns = prepareRequest({
            messageChain: [message],
            personalization,
            ...makeContext(ids.map(makeImageAttachment), [{ messageId: 'msg-1', excludedFiles: ['b.png'] }]),
        }).turns;

        const imageTurns = turns.filter((t) => Array.isArray(t.images) && t.images.length > 0);
        expect(imageTurns).toHaveLength(1);
        // 'b.png' is excluded via context filter, so only a and c are sent.
        expect(imageTurns[0].images).toHaveLength(2);
        expect(imageTurns[0].content).toContain('<lumo-image id="a" source="user" name="a.png"');
        expect(imageTurns[0].content).not.toContain('<lumo-image id="b"');
        expect(imageTurns[0].content).toContain('<lumo-image id="c" source="user" name="c.png"');
        expect(imageTurns[0].content).toContain(OMITTED_IMAGE_PLACEHOLDER);
    });

    it('emits placeholders instead of empty content when every image is excluded', () => {
        const ids = ['a', 'b'];
        const message = {
            id: 'msg-1',
            role: Role.User,
            content: '',
            conversationId: 'conv-1',
            blocks: [{ type: 'text', content: '' }],
            attachments: ids.map((id) => ({ id, filename: `${id}.png`, mimeType: 'image/png' })),
        } as unknown as Message;

        const turns = prepareRequest({
            messageChain: [message],
            personalization,
            ...makeContext(ids.map(makeImageAttachment), [{ messageId: 'msg-1', excludedFiles: ['a.png', 'b.png'] }]),
        }).turns;

        const userTurns = turns.filter((t) => t.role === Role.User);
        expect(userTurns).toHaveLength(1);
        expect(userTurns[0].content).toBe(`${OMITTED_IMAGE_PLACEHOLDER}\n${OMITTED_IMAGE_PLACEHOLDER}`);
        expect(userTurns[0].images).toBeUndefined();
    });

    it('drops images beyond the limit but leaves placeholders in the turn text', () => {
        const ids = Array.from({ length: MAX_IMAGES_PER_REQUEST + 2 }, (_, i) => `img-${i}`);
        const messages = ids.map((id, index) => makeImageMessage(id, `msg-${index}`));
        const attachments = ids.map(makeImageAttachment);

        const turns = prepareRequest({
            messageChain: messages,
            personalization,
            ...makeContext(attachments),
        }).turns;

        const imageTurns = turns.filter((t) => Array.isArray(t.images) && t.images.length > 0);
        const sentImageIds = imageTurns.flatMap((t) => t.images?.map((img) => img.image_id) ?? []);
        expect(sentImageIds).toHaveLength(MAX_IMAGES_PER_REQUEST);
        expect(sentImageIds).toEqual(ids.slice(-MAX_IMAGES_PER_REQUEST));

        const omittedTurns = turns.filter((t) => t.content?.includes(OMITTED_IMAGE_PLACEHOLDER));
        expect(omittedTurns).toHaveLength(2);
        expect(omittedTurns.every((t) => t.content?.endsWith(OMITTED_IMAGE_PLACEHOLDER))).toBe(true);
        expect(omittedTurns.every((t) => t.images === undefined)).toBe(true);
    });

    describe('when the image bytes are not in the cache', () => {
        beforeEach(() => {
            vi.spyOn(attachmentDataCache, 'getData').mockImplementation(() => {
                return undefined;
            });
        });

        it('uses the bytes on a filled attachment', () => {
            const filled = { ...makeImageAttachment('a'), data: new Uint8Array([1, 2, 3]) } as Attachment;
            const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

            const turns = prepareRequest({
                messageChain: [makeImageMessage('a')],
                personalization,
                ...makeContext([filled]),
            }).turns;

            const images = turns.flatMap((t) => {
                return t.images ?? [];
            });
            expect(images).toHaveLength(1);
            expect(images[0].data).not.toBe('');
            expect(errorSpy).not.toHaveBeenCalled();
        });

        it('drops the image and logs when the attachment has no bytes either', () => {
            const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

            const turns = prepareRequest({
                messageChain: [makeImageMessage('a')],
                personalization,
                ...makeContext([makeImageAttachment('a')]),
                source: 'send',
            }).turns;

            expect(
                turns.flatMap((t) => {
                    return t.images ?? [];
                })
            ).toHaveLength(0);
            expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('to WireImage'), expect.any(Error));
            // The failure is counted for the loop detector, attributed to its caller.
            expect(trackRepeat).toHaveBeenCalledWith(
                expect.objectContaining({
                    name: 'wireimage-conversion',
                    tags: { lumoRequestSource: 'send' },
                })
            );
        });

        it('counts the image without its bytes for an estimate', () => {
            const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            const withImage = prepareRequest({
                messageChain: [makeImageMessage('a')],
                personalization,
                ...makeContext([makeImageAttachment('a')]),
                estimateOnly: true,
            });
            const withoutImage = prepareRequest({
                messageChain: [{ ...makeImageMessage('a'), attachments: [] } as Message],
                personalization,
                estimateOnly: true,
            });

            const images = withImage.turns.flatMap((t) => {
                return t.images ?? [];
            });
            expect(images).toEqual([{ encrypted: false, image_id: 'a', data: '' }]);
            expect(withImage.usage.usedTokens - withoutImage.usage.usedTokens).toBeGreaterThanOrEqual(
                IMAGE_TOKEN_ESTIMATE
            );
            expect(attachmentDataCache.getData).not.toHaveBeenCalled();
            expect(errorSpy).not.toHaveBeenCalled();
        });
    });
});

it('preserves a native saved-result reference while preparing conversation history', () => {
    const reference = { provider: 'desktop' as const, resultId: 'native-id', totalBytes: 100_000 };
    const message = {
        id: 'assistant',
        conversationId: 'conversation',
        role: Role.Assistant,
        blocks: [
            { type: 'tool_call', content: '{"id":"call","name":"filesystem__read_file"}' },
            { type: 'tool_result', content: 'bounded preview', resultReference: reference },
        ],
    } as Message;
    const { turns } = prepareRequest({ messageChain: [message], personalization: {} as PersonalizationSettings });
    expect(turns).toContainEqual({ role: Role.ToolResult, content: 'bounded preview', resultReference: reference });
});
