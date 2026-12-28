import type { ClientToolResult } from '@proton/lumo-api-client/core/client-tools';

import { buildChangeDigest } from '../../../lib/attachments/pdfChangeMarkup';
import { type Attachment, type Conversation, type Message, Role } from '../../../types';
import { countAnalysisCalls } from './fileAnalysis';
import { formatFileCard, formatRetrievalInstructions } from './instructions';
import { PAGE_CHARS, splitIntoPages } from './pages';
import {
    MAX_ANALYSES_PER_REPLY,
    MAX_READS_PER_REPLY,
    MAX_READ_CHARS_PER_REPLY,
    MAX_RETRIEVAL_CALLS_PER_REPLY,
    type RetrievalContext,
    type RetrievalIndex,
    createRetrievalToolExecutor,
    distinctWords,
    findRelatedChats,
} from './retrievalTool';
import { ANALYZE_FILE_TOOL_NAME, READ_KNOWLEDGE_TOOL_NAME, SEARCH_KNOWLEDGE_TOOL_NAME } from './schema';

const now = new Date().toISOString();

const conversation = (id: string, overrides: Partial<Conversation> = {}): Conversation =>
    ({ id, spaceId: 'space', title: `Chat ${id}`, createdAt: now, updatedAt: now, ...overrides }) as Conversation;

const message = (id: string, conversationId: string, content: string, role = Role.User): Message => ({
    id,
    conversationId,
    role,
    createdAt: now,
    blocks: [{ type: 'text', content }],
});

const attachment = (id: string, filename: string, markdown: string): Attachment =>
    ({ id, filename, markdown, uploadedAt: now, mimeType: 'text/markdown' }) as Attachment;

const report = attachment('report', 'report.md', '# Budget\nThe marketing budget for 2027 is 40,000 euros.');

function makeContext(overrides: Partial<RetrievalContext> = {}): RetrievalContext {
    const conversations = {
        current: conversation('current'),
        other: conversation('other', { spaceId: 'elsewhere' }),
        ghost: conversation('ghost', { ghost: true }),
    };
    const messages = {
        visible: message('visible', 'current', 'The marketing budget question I am asking now'),
        earlier: message('earlier', 'current', 'We agreed the launch slips to March', Role.Assistant),
        otherChat: message('otherChat', 'other', 'Supplier invoice for the marketing budget'),
        ghostChat: message('ghostChat', 'ghost', 'Secret marketing budget notes'),
    };
    return {
        conversationId: 'current',
        spaceId: 'space',
        isProject: false,
        allowWideScopes: true,
        chatSearch: 'all',
        searchOtherSpaces: true,
        allowsSearchFromOutside: () => true,
        exclusions: { attachmentIds: new Set(), documentIds: new Set() },
        hasLumoPlus: true,
        getVisibleMessageIds: () => new Set(['visible']),
        chatAttachments: [report],
        getState: () => ({ conversations, messages }) as unknown as ReturnType<RetrievalContext['getState']>,
        ...overrides,
    };
}

async function call(
    context: RetrievalContext | ReturnType<typeof createRetrievalToolExecutor>,
    name: string,
    args: unknown
) {
    const executor = 'execute' in context ? context : createRetrievalToolExecutor(context);
    const [result] = await executor.execute([{ id: 'call', name, arguments: JSON.stringify(args) }]);
    return { result: result as ClientToolResult, body: JSON.parse((result as ClientToolResult).content) };
}

describe('search_knowledge', () => {
    it("searches this chat's files and earlier messages, skipping what the request already carries", async () => {
        const { body } = await call(makeContext(), SEARCH_KNOWLEDGE_TOOL_NAME, {
            query: 'marketing budget',
            scope: 'this_chat',
        });

        expect(body.ok).toBe(true);
        expect(body.scope).toBe('this_chat');
        expect(body.results).toEqual([
            expect.objectContaining({ type: 'file', file_id: 'report', file_name: 'report.md', page: 1, pages: 1 }),
        ]);
    });

    it('searches as widely as allowed when no scope is given', async () => {
        const scopeOf = async (overrides: Partial<RetrievalContext>) =>
            (await call(makeContext(overrides), SEARCH_KNOWLEDGE_TOOL_NAME, { query: 'marketing budget' })).body.scope;

        expect(await scopeOf({})).toBe('all');
        expect(await scopeOf({ chatSearch: 'none' })).toBe('all');
        expect(await scopeOf({ chatSearch: 'none', searchOtherSpaces: false })).toBe('this_chat');
        expect(await scopeOf({ isProject: true })).toBe('project');
        expect(await scopeOf({ allowWideScopes: false })).toBe('this_chat');
    });

    it('tells the model to search chats and files before the web, only when they are searchable', () => {
        const input = { isProject: false, allowWideScopes: true, searchOtherSpaces: false, projectFiles: [] };

        expect(formatRetrievalInstructions({ ...input, chatSearch: 'all' })).toContain('before searching the web');
        expect(formatRetrievalInstructions({ ...input, chatSearch: 'none' })).not.toContain('before searching the web');
    });

    it('finds messages of earlier chats with scope "all", never ghost chats', async () => {
        const { body } = await call(makeContext(), SEARCH_KNOWLEDGE_TOOL_NAME, {
            query: 'marketing budget',
            scope: 'all',
            sources: ['messages'],
        });

        expect(body.results.map((result: { message_id: string }) => result.message_id)).toEqual(['otherChat']);
        expect(body.results[0]).toMatchObject({ chat_title: 'Chat other', in_this_chat: false });
    });

    describe('with conversation search off', () => {
        const off = () => makeContext({ chatSearch: 'none' });

        it("still finds this chat's earlier messages", async () => {
            const { body } = await call(off(), SEARCH_KNOWLEDGE_TOOL_NAME, {
                query: 'launch March',
                sources: ['messages'],
            });

            expect(body.results.map((result: { message_id: string }) => result.message_id)).toEqual(['earlier']);
        });

        it('never searches or reads other chats, whatever the scope', async () => {
            const { body } = await call(off(), SEARCH_KNOWLEDGE_TOOL_NAME, {
                query: 'supplier invoice marketing budget',
                scope: 'all',
                sources: ['messages'],
            });
            const read = await call(off(), READ_KNOWLEDGE_TOOL_NAME, { message_id: 'otherChat' });

            expect(body.results).toEqual([]);
            expect(read.result.is_error).toBe(true);
        });

        it('keeps file search across scopes', async () => {
            const { body } = await call(off(), SEARCH_KNOWLEDGE_TOOL_NAME, { query: 'marketing budget', scope: 'all' });

            expect(body.results.map((result: { file_id?: string }) => result.file_id)).toEqual(['report']);
        });

        it('tells the model other chats are not searchable', () => {
            const instructions = formatRetrievalInstructions({
                isProject: true,
                allowWideScopes: true,
                chatSearch: 'none',
                searchOtherSpaces: false,
                projectFiles: [],
            });

            expect(instructions).toContain('"project" (all files of this project)');
            expect(instructions).not.toContain('"all"');
            expect(instructions).toContain("Other chats can't be searched");
            expect(instructions).toContain("Files outside this project can't be searched");
        });
    });

    describe("with search limited to this project's chats", () => {
        const projectOnly = () => {
            const conversations = {
                current: conversation('current'),
                sibling: conversation('sibling'),
                other: conversation('other', { spaceId: 'elsewhere' }),
            };
            const messages = {
                siblingChat: message('siblingChat', 'sibling', 'Marketing budget agreed at the project kickoff'),
                otherChat: message('otherChat', 'other', 'Supplier invoice for the marketing budget'),
            };
            return makeContext({
                isProject: true,
                chatSearch: 'project',
                searchOtherSpaces: false,
                getState: () => ({ conversations, messages }) as unknown as ReturnType<RetrievalContext['getState']>,
            });
        };
        const messageIds = (body: { results: { message_id?: string }[] }) =>
            body.results.map((result) => result.message_id).filter(Boolean);

        it("finds the project's other chats but not chats elsewhere, whatever the scope", async () => {
            const project = await call(projectOnly(), SEARCH_KNOWLEDGE_TOOL_NAME, {
                query: 'marketing budget',
                scope: 'project',
                sources: ['messages'],
            });

            expect(messageIds(project.body)).toEqual(['siblingChat']);
            expect((await call(projectOnly(), READ_KNOWLEDGE_TOOL_NAME, { message_id: 'siblingChat' })).body.ok).toBe(
                true
            );
            expect(
                (await call(projectOnly(), READ_KNOWLEDGE_TOOL_NAME, { message_id: 'otherChat' })).result.is_error
            ).toBe(true);
        });

        it('rejects scope "all" when nothing outside the project is searchable', async () => {
            const { result, body } = await call(projectOnly(), SEARCH_KNOWLEDGE_TOOL_NAME, {
                query: 'marketing budget',
                scope: 'all',
            });

            expect(result.is_error).toBe(true);
            expect(body.error).toContain('outside this project is turned off');
        });

        it('keeps "all" to the project\'s chats when only other projects\' files are allowed', async () => {
            const { body } = await call({ ...projectOnly(), searchOtherSpaces: true }, SEARCH_KNOWLEDGE_TOOL_NAME, {
                query: 'marketing budget',
                scope: 'all',
                sources: ['messages'],
            });

            expect(messageIds(body)).toEqual(['siblingChat']);
        });

        it("tells the model only the project's chats can be searched", () => {
            const instructions = formatRetrievalInstructions({
                isProject: true,
                allowWideScopes: true,
                chatSearch: 'project',
                searchOtherSpaces: false,
                projectFiles: [],
            });

            expect(instructions).toContain('"project" (all files and chats of this project)');
            expect(instructions).not.toContain('"all"');
            expect(instructions).toContain("Only this project's chats can be searched");
        });
    });

    describe('into a project that keeps its chats to itself', () => {
        const closed = () => makeContext({ allowsSearchFromOutside: (spaceId) => spaceId !== 'elsewhere' });

        it('neither finds nor reads its chats, even with all chats allowed here', async () => {
            const { body } = await call(closed(), SEARCH_KNOWLEDGE_TOOL_NAME, {
                query: 'supplier invoice marketing budget',
                scope: 'all',
                sources: ['messages'],
            });
            const read = await call(closed(), READ_KNOWLEDGE_TOOL_NAME, { message_id: 'otherChat' });

            expect(body.results).toEqual([]);
            expect(read.result.is_error).toBe(true);
        });

        it('still finds them when the project is open', async () => {
            const { body } = await call(makeContext(), SEARCH_KNOWLEDGE_TOOL_NAME, {
                query: 'supplier invoice',
                scope: 'all',
                sources: ['messages'],
            });

            expect(body.results.map((result: { message_id: string }) => result.message_id)).toContain('otherChat');
        });
    });

    describe('shortlisting other chats with the chat index', () => {
        const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();
        const withChats = (ranked: string[]) => {
            const ids = ['r1', 'r2', 'r3', 'r4', 'r5', 'stale', 'old'];
            const conversations = Object.fromEntries([
                ['current', conversation('current')],
                ...ids.map((id, position) => [id, conversation(id, { updatedAt: hoursAgo(position + 1) })]),
            ]);
            const messages = Object.fromEntries(
                ids.map((id) => [`${id}-msg`, message(`${id}-msg`, id, `Budget notes from chat ${id}`)])
            );
            const rankConversations = vi.fn(async () => ranked);
            const context = makeContext({
                getState: () => ({ conversations, messages }) as unknown as ReturnType<RetrievalContext['getState']>,
                index: {
                    rankConversations,
                    rankDocumentsInScope: async () => [],
                    getIndexedDocument: async () => undefined,
                    listDocuments: async () => [],
                },
            });
            return { context, rankConversations };
        };
        const searchedChats = async (context: RetrievalContext) => {
            const { body } = await call(context, SEARCH_KNOWLEDGE_TOOL_NAME, {
                query: 'budget notes',
                scope: 'all',
                sources: ['messages'],
                limit: 10,
            });
            return body.results.map((result: { message_id: string }) => result.message_id.replace('-msg', '')).sort();
        };

        it("searches the index's matches and the latest chats, not every chat", async () => {
            const { context, rankConversations } = withChats(['old', 'ghost-or-unknown']);

            expect(await searchedChats(context)).toEqual(['old', 'r1', 'r2', 'r3', 'r4', 'r5']);
            expect(rankConversations).toHaveBeenCalledWith(
                'budget notes',
                expect.any(Number),
                new Set(['r1', 'r2', 'r3', 'r4', 'r5', 'old', 'stale'])
            );
        });

        it('searches every allowed chat when the index has no matches', async () => {
            const { context } = withChats([]);

            expect(await searchedChats(context)).toEqual(['old', 'r1', 'r2', 'r3', 'r4', 'r5', 'stale']);
        });
    });

    it('defaults to this chat in a project chat that has no index', async () => {
        const { result, body } = await call(
            makeContext({ isProject: true, allowWideScopes: false }),
            SEARCH_KNOWLEDGE_TOOL_NAME,
            { query: 'launch March', sources: ['messages'] }
        );

        expect(result.is_error).toBeFalsy();
        expect(body.scope).toBe('this_chat');
    });

    it('reads which messages the request carries at call time, not when the tools were set up', async () => {
        const visible = new Set(['visible', 'earlier']);
        const executor = createRetrievalToolExecutor(makeContext({ getVisibleMessageIds: () => visible }));
        const search = async () =>
            (await call(executor, SEARCH_KNOWLEDGE_TOOL_NAME, { query: 'launch March', sources: ['messages'] })).body
                .results;

        expect(await search()).toEqual([]);
        visible.delete('earlier');
        expect(await search()).toEqual([expect.objectContaining({ message_id: 'earlier' })]);
    });

    it('only allows this chat in ghost chats and for guests', async () => {
        const { result, body } = await call(makeContext({ allowWideScopes: false }), SEARCH_KNOWLEDGE_TOOL_NAME, {
            query: 'budget',
            scope: 'all',
        });

        expect(result.is_error).toBe(true);
        expect(body.error).toContain('this_chat');
    });

    it('refuses the project scope outside a project', async () => {
        const { result } = await call(makeContext(), SEARCH_KNOWLEDGE_TOOL_NAME, { query: 'budget', scope: 'project' });

        expect(result.is_error).toBe(true);
    });

    it('rejects malformed arguments', async () => {
        const executor = createRetrievalToolExecutor(makeContext());
        for (const args of [
            {},
            { query: 'x', sources: ['web'] },
            { query: 'x', limit: 50 },
            { query: 'x', file_ids: [] },
        ]) {
            const { result } = await call(executor, SEARCH_KNOWLEDGE_TOOL_NAME, args);
            expect(result.is_error).toBe(true);
        }
    });

    it('ranks pages of indexed project files, scoped to the project', async () => {
        const index: RetrievalIndex = {
            rankDocumentsInScope: vi.fn(async () => [
                { id: 'drive-1', name: 'plan.pdf', content: '', score: 1, coverage: 1 },
            ]),
            getIndexedDocument: vi.fn(async (id: string) => ({
                id,
                name: 'plan.pdf',
                spaceId: 'space',
                text: 'Hiring plan: two engineers join in April.',
            })),
            listDocuments: vi.fn(async () => []),
            rankConversations: vi.fn(async () => []),
        };
        const { body } = await call(
            makeContext({ isProject: true, index, chatAttachments: [] }),
            SEARCH_KNOWLEDGE_TOOL_NAME,
            { query: 'hiring engineers', sources: ['files'] }
        );

        expect(index.rankDocumentsInScope).toHaveBeenCalledWith(
            'hiring engineers',
            { spaceId: 'space', documentIds: undefined },
            expect.any(Number)
        );
        expect(body.scope).toBe('project');
        expect(body.results[0]).toMatchObject({ file_id: 'drive-1', file_name: 'plan.pdf' });
    });

    describe('when the file index fails', () => {
        const failingIndex: RetrievalIndex = {
            rankDocumentsInScope: async () => {
                throw new Error('index unavailable');
            },
            getIndexedDocument: async () => undefined,
            listDocuments: async () => [],
            rankConversations: async () => [],
        };

        it('still returns the chats it found, and says files were left out', async () => {
            const { result, body } = await call(
                makeContext({ index: failingIndex, chatAttachments: [] }),
                SEARCH_KNOWLEDGE_TOOL_NAME,
                { query: 'marketing budget', scope: 'all' }
            );

            expect(result.is_error).toBeFalsy();
            expect(body.unavailable_sources).toEqual(['files']);
            expect(body.results).toEqual([expect.objectContaining({ type: 'message', message_id: 'otherChat' })]);
        });

        it('fails the lookup when files were all it was asked to search', async () => {
            const { result, body } = await call(
                makeContext({ index: failingIndex, chatAttachments: [] }),
                SEARCH_KNOWLEDGE_TOOL_NAME,
                { query: 'marketing budget', scope: 'all', sources: ['files'] }
            );

            expect(result.is_error).toBe(true);
            expect(body.ok).toBe(false);
        });
    });
});

describe('read_knowledge', () => {
    it('reads a page of a chat file', async () => {
        const { body } = await call(makeContext(), READ_KNOWLEDGE_TOOL_NAME, { file_id: 'report' });

        expect(body).toMatchObject({ ok: true, file_name: 'report.md', page: 1, pages: 1 });
        expect(body.content).toContain('40,000 euros');
    });

    it('refuses files and messages outside what this chat may see', async () => {
        const narrow = makeContext({ allowWideScopes: false });
        for (const args of [{ file_id: 'unknown' }, { message_id: 'otherChat' }, { message_id: 'ghostChat' }]) {
            const { result } = await call(narrow, READ_KNOWLEDGE_TOOL_NAME, args);
            expect(result.is_error).toBe(true);
        }
        const { result } = await call(makeContext(), READ_KNOWLEDGE_TOOL_NAME, { message_id: 'ghostChat' });
        expect(result.is_error).toBe(true);
    });

    it('reads a message of another chat when wide scopes are allowed', async () => {
        const { body } = await call(makeContext(), READ_KNOWLEDGE_TOOL_NAME, { message_id: 'otherChat' });

        expect(body).toMatchObject({
            ok: true,
            message_id: 'otherChat',
            content: 'Supplier invoice for the marketing budget',
        });
    });

    it('keeps the 128-character message id limit', async () => {
        const maxId = 'm'.repeat(128);
        const overlongId = `${maxId}m`;
        const context = makeContext();
        const { conversations } = context.getState();
        const executor = createRetrievalToolExecutor({
            ...context,
            getState: () => ({
                conversations,
                messages: {
                    [maxId]: message(maxId, 'current', 'A message with a maximum-length id'),
                    [overlongId]: message(overlongId, 'current', 'A message with an overlong id'),
                },
            }),
        });

        const accepted = await call(executor, READ_KNOWLEDGE_TOOL_NAME, { message_id: maxId });
        const rejected = await call(executor, READ_KNOWLEDGE_TOOL_NAME, { message_id: overlongId });

        expect(accepted.body).toMatchObject({ ok: true, message_id: maxId });
        expect(rejected.body).toMatchObject({ ok: false, error: expect.stringContaining('message_id must') });
    });

    it('rejects a page past the end and ambiguous ids', async () => {
        const executor = createRetrievalToolExecutor(makeContext());
        for (const args of [
            { file_id: 'report', page: 2 },
            { file_id: 'report', message_id: 'earlier' },
            { page: 0 },
        ]) {
            const { result } = await call(executor, READ_KNOWLEDGE_TOOL_NAME, args);
            expect(result.is_error).toBe(true);
        }
    });
});

type IndexedDoc = { id: string; name: string; spaceId: string; folderPath?: string; text: string };

/** Ranks documents by how many query words their name or text contains, like a tiny search index. */
function memoryIndex(docs: IndexedDoc[]): RetrievalIndex {
    const words = (text: string) =>
        text
            .toLowerCase()
            .split(/\W+/)
            .filter((word) => word.length > 2);
    return {
        rankDocumentsInScope: async (query, scope = {}) =>
            docs
                .filter((doc) => !scope.spaceId || doc.spaceId === scope.spaceId)
                .filter((doc) => !scope.documentIds || scope.documentIds.has(doc.id))
                .map((doc) => ({
                    doc,
                    score: words(query).filter((word) => words(`${doc.name} ${doc.text}`).includes(word)).length,
                }))
                .filter(({ score }) => score > 0)
                .sort((a, b) => b.score - a.score)
                .map(({ doc, score }) => ({
                    id: doc.id,
                    name: doc.name,
                    spaceId: doc.spaceId,
                    content: doc.text,
                    score,
                    coverage: 1,
                })),
        getIndexedDocument: async (id) => docs.find((doc) => doc.id === id),
        rankConversations: async () => [],
        listDocuments: async (scope = {}) =>
            docs
                .filter((doc) => !scope.spaceId || doc.spaceId === scope.spaceId)
                .map(({ id, name, folderPath }) => ({ id, name, folderPath })),
    };
}

describe('Drive file ids', () => {
    const driveFileId = `${'Ab-_'.repeat(21)}AA==~${'Cd_-'.repeat(21)}BA==`;
    const driveFile = {
        id: driveFileId,
        name: 'Supplier terms.md',
        spaceId: 'space',
        folderPath: 'Drive/Legal',
        text: `${'a'.repeat(PAGE_CHARS - 2)}\n\n${'b'.repeat(PAGE_CHARS - 2)}\n\nAcme payment terms: net 60.`,
    };
    const duplicate = {
        ...driveFile,
        id: 'draft',
        folderPath: 'Drive/Drafts',
        text: 'Draft Acme payment terms: net 30.',
    };

    it('uses the id returned for a duplicate name to read more pages and filter search', async () => {
        const executor = createRetrievalToolExecutor(
            makeContext({ isProject: true, index: memoryIndex([driveFile, duplicate]) })
        );
        const ambiguous = await call(executor, READ_KNOWLEDGE_TOOL_NAME, { file_name: driveFile.name });

        expect(ambiguous.result.is_error).toBe(true);
        expect(ambiguous.body.matches).toEqual([
            { file_id: driveFileId, file_name: driveFile.name, folder: driveFile.folderPath },
            { file_id: duplicate.id, file_name: duplicate.name, folder: duplicate.folderPath },
        ]);
        const fileId = ambiguous.body.matches[0].file_id;

        const first = await call(executor, READ_KNOWLEDGE_TOOL_NAME, { file_id: fileId, page_count: 2 });
        expect(first.body).toMatchObject({ ok: true, file_id: driveFileId, page: 1, last_page: 2, next_page: 3 });

        const last = await call(executor, READ_KNOWLEDGE_TOOL_NAME, { file_id: fileId, page: first.body.next_page });
        expect(last.body).toMatchObject({
            ok: true,
            file_id: driveFileId,
            page: 3,
            content: 'Acme payment terms: net 60.',
        });
        expect(last.body.next_page).toBeUndefined();

        const search = await call(executor, SEARCH_KNOWLEDGE_TOOL_NAME, { query: 'Acme payment', file_ids: [fileId] });
        expect(search.body.results).toEqual([expect.objectContaining({ file_id: driveFileId, page: 3 })]);
    });

    it('analyzes an indexed file by its full Drive id', async () => {
        const analyze = vi.fn(async () => 'Payment is due in 60 days.');
        const context = makeContext({ index: memoryIndex([driveFile]), analyze });

        const { body } = await call(context, ANALYZE_FILE_TOOL_NAME, {
            file_id: driveFileId,
            goal: 'Find payment terms',
        });

        expect(body).toMatchObject({ ok: true, file_id: driveFileId, file_name: driveFile.name, pages: 3 });
        expect(body.notes).toContain('Payment is due in 60 days.');
        expect(analyze).toHaveBeenCalled();
    });

    it('keeps an excluded Drive file out of read, search and analysis', async () => {
        const index = memoryIndex([driveFile]);
        const lookup = vi.spyOn(index, 'getIndexedDocument');
        const analyze = vi.fn(async () => 'Payment is due in 60 days.');
        const executor = createRetrievalToolExecutor(
            makeContext({
                index,
                analyze,
                exclusions: { documentIds: new Set([driveFileId]), attachmentIds: new Set() },
            })
        );

        const read = await call(executor, READ_KNOWLEDGE_TOOL_NAME, { file_id: driveFileId });
        const search = await call(executor, SEARCH_KNOWLEDGE_TOOL_NAME, { query: 'payment', file_ids: [driveFileId] });
        const analysis = await call(executor, ANALYZE_FILE_TOOL_NAME, {
            file_id: driveFileId,
            goal: 'Find payment terms',
        });

        expect(read.body.error).toContain('Unknown file_id');
        expect(search.body.results).toEqual([]);
        expect(analysis.body.error).toContain('Unknown file_id');
        expect(lookup).not.toHaveBeenCalled();
        expect(analyze).not.toHaveBeenCalled();
    });

    it.each(['', ' \t\n', 42])('rejects an invalid file id (%j) before looking it up', async (fileId) => {
        const index = memoryIndex([driveFile]);
        const lookup = vi.spyOn(index, 'getIndexedDocument');
        const rank = vi.spyOn(index, 'rankDocumentsInScope');
        const executor = createRetrievalToolExecutor(makeContext({ index, analyze: async () => '' }));

        const read = await call(executor, READ_KNOWLEDGE_TOOL_NAME, { file_id: fileId });
        const search = await call(executor, SEARCH_KNOWLEDGE_TOOL_NAME, { query: 'payment', file_ids: [fileId] });
        const analysis = await call(executor, ANALYZE_FILE_TOOL_NAME, { file_id: fileId, goal: 'Find payment terms' });

        expect(read.body.error).toContain('file_id must be a non-blank string');
        expect(search.body.error).toContain('Each entry in file_ids must be a non-blank string');
        expect(analysis.body.error).toContain('file_id must be a non-blank string');
        expect(lookup).not.toHaveBeenCalled();
        expect(rank).not.toHaveBeenCalled();
    });
});

describe('following references between files', () => {
    const docs: IndexedDoc[] = [
        {
            id: 'manifest',
            name: 'Vendor index.md',
            spaceId: 'space',
            text: 'Vendor index. The signed terms for every supplier are in "Supplier contracts 2026.pdf"; prices are in pricing_sheet.xlsx.',
        },
        {
            id: 'contracts',
            name: 'Supplier contracts 2026.pdf',
            spaceId: 'space',
            folderPath: 'Drive/Legal',
            text: 'Acme Ltd: net 60 payment terms, renewal on 1 March.',
        },
        { id: 'pricing', name: 'pricing_sheet.xlsx', spaceId: 'space', text: 'Widgets: 4 euros each.' },
        { id: 'draft', name: 'Supplier contracts draft.docx', spaceId: 'space', text: 'Unsigned draft.' },
        { id: 'elsewhere', name: 'Supplier contracts 2025.pdf', spaceId: 'other', text: 'Old terms.' },
    ];
    const projectContext = () => makeContext({ isProject: true, chatAttachments: [], index: memoryIndex(docs) });

    it('finds the manifest, lists the files it mentions, and reads the one the question needs by name', async () => {
        const executor = createRetrievalToolExecutor(projectContext());

        const search = await call(executor, SEARCH_KNOWLEDGE_TOOL_NAME, { query: 'vendor overview' });
        expect(search.body.results.map((result: { file_id: string }) => result.file_id)).toEqual(['manifest']);

        const manifest = await call(executor, READ_KNOWLEDGE_TOOL_NAME, { file_id: 'manifest' });
        expect(manifest.body.mentioned_files).toEqual([
            { file_id: 'contracts', file_name: 'Supplier contracts 2026.pdf', folder: 'Drive/Legal' },
            { file_id: 'pricing', file_name: 'pricing_sheet.xlsx' },
        ]);

        const contracts = await call(executor, READ_KNOWLEDGE_TOOL_NAME, { file_name: 'supplier contracts 2026' });
        expect(contracts.body).toMatchObject({
            ok: true,
            file_id: 'contracts',
            content: expect.stringContaining('net 60'),
        });
    });

    it('resolves names by path, case and missing extension, preferring the current space', async () => {
        const executor = createRetrievalToolExecutor(projectContext());

        for (const fileName of ['Legal/Supplier contracts 2026.pdf', 'SUPPLIER_CONTRACTS_2026', 'pricing sheet']) {
            const { body } = await call(executor, READ_KNOWLEDGE_TOOL_NAME, { file_name: fileName });
            expect(body.ok).toBe(true);
        }
    });

    it('asks the model to pick when a name is ambiguous, without using up a read', async () => {
        const executor = createRetrievalToolExecutor(projectContext());

        const ambiguous = await call(executor, READ_KNOWLEDGE_TOOL_NAME, { file_name: 'supplier' });
        expect(ambiguous.result.is_error).toBe(true);
        expect(ambiguous.body.matches.map((match: { file_id: string }) => match.file_id)).toEqual([
            'contracts',
            'draft',
        ]);

        for (let i = 0; i < MAX_READS_PER_REPLY; i++) {
            expect((await call(executor, READ_KNOWLEDGE_TOOL_NAME, { file_id: 'pricing' })).body.ok).toBe(true);
        }
    });

    it("only resolves names among the chat's own files in ghost chats", async () => {
        const executor = createRetrievalToolExecutor(
            makeContext({ allowWideScopes: false, index: undefined, chatAttachments: [report] })
        );

        expect((await call(executor, READ_KNOWLEDGE_TOOL_NAME, { file_name: 'report' })).body.ok).toBe(true);
        expect((await call(executor, READ_KNOWLEDGE_TOOL_NAME, { file_name: 'pricing sheet' })).result.is_error).toBe(
            true
        );
    });
});

describe('a chat file the user switched off', () => {
    const excluded = () =>
        makeContext({ exclusions: { attachmentIds: new Set(['report']), documentIds: new Set(['report']) } });

    it('is neither found nor read', async () => {
        const search = await call(excluded(), SEARCH_KNOWLEDGE_TOOL_NAME, {
            query: 'marketing budget',
            sources: ['files'],
        });
        const read = await call(excluded(), READ_KNOWLEDGE_TOOL_NAME, { file_id: 'report' });
        const byName = await call(excluded(), READ_KNOWLEDGE_TOOL_NAME, { file_name: 'report.md' });

        expect(search.body.results).toEqual([]);
        expect(read.result.is_error).toBe(true);
        expect(byName.result.is_error).toBe(true);
    });
});

describe('usage counts', () => {
    it('counts searches, empty searches, reads, errors and limits, without any content', async () => {
        const executor = createRetrievalToolExecutor(makeContext());
        await call(executor, SEARCH_KNOWLEDGE_TOOL_NAME, { query: 'marketing budget' });
        await call(executor, SEARCH_KNOWLEDGE_TOOL_NAME, { query: 'zebra xylophone' });
        await call(executor, READ_KNOWLEDGE_TOOL_NAME, { file_id: 'report' });
        await call(executor, READ_KNOWLEDGE_TOOL_NAME, { file_id: 'missing' });
        for (let index = 0; index < MAX_RETRIEVAL_CALLS_PER_REPLY; index += 1) {
            await call(executor, SEARCH_KNOWLEDGE_TOOL_NAME, { query: 'budget' });
        }

        expect(executor.getUsage()).toEqual({
            searches: MAX_RETRIEVAL_CALLS_PER_REPLY - 2,
            emptySearches: 1,
            reads: 1,
            errors: 1,
            callLimitHit: true,
            readLimitHit: false,
        });
    });
});

describe('per-reply limits', () => {
    it(`stops reads after ${MAX_READS_PER_REPLY} and all calls after ${MAX_RETRIEVAL_CALLS_PER_REPLY}`, async () => {
        const executor = createRetrievalToolExecutor(makeContext());
        for (let i = 0; i < MAX_READS_PER_REPLY; i++) {
            expect((await call(executor, READ_KNOWLEDGE_TOOL_NAME, { file_id: 'report' })).body.ok).toBe(true);
        }
        const overRead = await call(executor, READ_KNOWLEDGE_TOOL_NAME, { file_id: 'report' });
        expect(overRead.body.error).toContain('Read limit');

        for (let i = MAX_READS_PER_REPLY + 1; i < MAX_RETRIEVAL_CALLS_PER_REPLY; i++) {
            expect((await call(executor, SEARCH_KNOWLEDGE_TOOL_NAME, { query: 'budget' })).body.ok).toBe(true);
        }
        const overCall = await call(executor, SEARCH_KNOWLEDGE_TOOL_NAME, { query: 'budget' });
        expect(overCall.body.error).toContain('Retrieval limit');
    });
});

describe('analyze_file', () => {
    const longFile = attachment(
        'long',
        'long.md',
        Array.from({ length: 7 }, (_, i) => `PAGE-${i + 1} ${'x '.repeat(PAGE_CHARS / 2 - 12)}`).join('\n\n')
    );
    const analyzeContext = (reply: (prompt: string) => string = () => 'a note on page 2') => {
        const prompts: string[] = [];
        const context = makeContext({
            chatAttachments: [longFile],
            analyze: async (prompt) => {
                prompts.push(prompt);
                return reply(prompt);
            },
        });
        return { context, prompts };
    };

    it('is only offered when a helper is available', async () => {
        const without = createRetrievalToolExecutor(makeContext());
        const withHelper = createRetrievalToolExecutor(analyzeContext().context);

        expect((await without.getClientTools?.())?.map((tool) => tool.function.name)).toEqual([
            SEARCH_KNOWLEDGE_TOOL_NAME,
            READ_KNOWLEDGE_TOOL_NAME,
        ]);
        expect(withHelper.canExecute?.(ANALYZE_FILE_TOOL_NAME)).toBe(true);
        expect(without.canExecute?.(ANALYZE_FILE_TOOL_NAME)).toBe(false);
    });

    it('has the helper read the whole file for the goal and returns its notes with the file', async () => {
        const { context, prompts } = analyzeContext();

        const { body } = await call(context, ANALYZE_FILE_TOOL_NAME, { file_id: 'long', goal: 'list the risks' });

        expect(body).toMatchObject({ ok: true, file_id: 'long', file_name: 'long.md', pages: 7 });
        expect(body.notes).toContain('a note on page 2');
        expect(body.warnings).toBeUndefined();
        expect(prompts.join('\n')).toContain('list the risks');
        expect(prompts.join('\n')).toContain('PAGE-7');
    });

    it('finds the file by name, and rejects a missing goal, a missing file and unknown ids', async () => {
        const { context } = analyzeContext();
        const executor = createRetrievalToolExecutor(context);

        expect((await call(executor, ANALYZE_FILE_TOOL_NAME, { file_name: 'long', goal: 'g' })).body.ok).toBe(true);
        for (const args of [
            { file_id: 'long' },
            { file_id: 'long', goal: '  ' },
            { goal: 'g' },
            { file_id: 'nope', goal: 'g' },
        ]) {
            const bad = await call(executor, ANALYZE_FILE_TOOL_NAME, args);
            expect(bad.result.is_error).toBe(true);
        }
    });

    it('does not read the file when the allowance does not cover it, and tells the model to answer without it', async () => {
        const { context, prompts } = analyzeContext();
        const asked: { fileName: string; calls: number }[] = [];
        context.checkAnalysisAllowance = (fileName, calls) => {
            asked.push({ fileName, calls });
            return { fileNames: [fileName], needed: calls, remaining: 1 };
        };

        const { result, body } = await call(context, ANALYZE_FILE_TOOL_NAME, {
            file_id: 'long',
            goal: 'list the risks',
        });

        expect(prompts).toHaveLength(0);
        expect(asked).toEqual([{ fileName: 'long.md', calls: countAnalysisCalls(7) }]);
        expect(result.is_error).toBe(true);
        expect(body.error).toContain('Not read');
        expect(body.error).not.toMatch(/\d+ left|at least \d/);
        expect(body.error).toContain('Do not call analyze_file again');
        expect(body.error).toContain('could not read the whole file this time');
        expect(body.error).toContain('do not mention plans, limits, numbers or upgrades');
        expect(body.error).toContain('do not read the file page by page');
    });

    it('reads the file when the allowance covers it', async () => {
        const { context, prompts } = analyzeContext();
        context.checkAnalysisAllowance = () => {
            return undefined;
        };

        const { body } = await call(context, ANALYZE_FILE_TOOL_NAME, { file_id: 'long', goal: 'g' });

        expect(body.ok).toBe(true);
        expect(prompts).toHaveLength(countAnalysisCalls(7));
    });

    it('tells the model which pages the helper missed, and fails clearly when it read nothing', async () => {
        const partial = analyzeContext((prompt) => {
            if (prompt.includes('PAGE-7')) {
                throw new Error('down');
            }
            return 'ok';
        });
        const { body } = await call(partial.context, ANALYZE_FILE_TOOL_NAME, { file_id: 'long', goal: 'g' });
        expect(body.ok).toBe(true);
        expect(body.warnings[0]).toContain('pages 7');

        const broken = analyzeContext(() => {
            throw new Error('down');
        });
        const failed = await call(broken.context, ANALYZE_FILE_TOOL_NAME, { file_id: 'long', goal: 'g' });
        expect(failed.result.is_error).toBe(true);
        expect(failed.body.error).toContain('read_knowledge');
    });

    it('fails when the reply is stopped, rather than reporting an empty analysis', async () => {
        const controller = new AbortController();
        const { context } = analyzeContext(() => {
            controller.abort();
            return 'late';
        });

        const { result, body } = await call({ ...context, signal: controller.signal }, ANALYZE_FILE_TOOL_NAME, {
            file_id: 'long',
            goal: 'g',
        });

        expect(result.is_error).toBe(true);
        expect(body.ok).toBe(false);
    });

    it('does not read files the user switched off', async () => {
        const { context } = analyzeContext();
        const { result } = await call(
            { ...context, exclusions: { attachmentIds: new Set(['long']), documentIds: new Set() } },
            ANALYZE_FILE_TOOL_NAME,
            { file_id: 'long', goal: 'g' }
        );

        expect(result.is_error).toBe(true);
    });

    it('allows a few analyses per reply', async () => {
        const executor = createRetrievalToolExecutor(analyzeContext().context);

        for (let i = 0; i < MAX_ANALYSES_PER_REPLY; i += 1) {
            expect((await call(executor, ANALYZE_FILE_TOOL_NAME, { file_id: 'long', goal: 'g' })).body.ok).toBe(true);
        }
        const over = await call(executor, ANALYZE_FILE_TOOL_NAME, { file_id: 'long', goal: 'g' });
        expect(over.result.is_error).toBe(true);
        expect(over.body.error).toContain('Analysis limit');
    });

    it('is mentioned in the instructions only when offered', () => {
        const base: Parameters<typeof formatRetrievalInstructions>[0] = {
            isProject: false,
            allowWideScopes: true,
            chatSearch: 'all',
            searchOtherSpaces: true,
            projectFiles: [],
        };

        expect(formatRetrievalInstructions({ ...base, canAnalyze: true })).toContain(ANALYZE_FILE_TOOL_NAME);
        expect(formatRetrievalInstructions(base)).not.toContain(ANALYZE_FILE_TOOL_NAME);
    });
});

describe('reading several pages', () => {
    // 30 pages of PAGE_CHARS, each starting with its own number so reads are easy to check.
    const pageText = (n: number) => `PAGE-${n} ${'x '.repeat(PAGE_CHARS / 2 - 12)}`.trimEnd();
    const book = attachment('book', 'book.md', Array.from({ length: 30 }, (_, i) => pageText(i + 1)).join('\n\n'));
    const bookContext = () => makeContext({ chatAttachments: [book] });
    const pagesIn = (content: string) => [...content.matchAll(/PAGE-(\d+)/g)].map((match) => Number(match[1]));

    it('returns consecutive pages in one read and says where to continue', async () => {
        const { body } = await call(bookContext(), READ_KNOWLEDGE_TOOL_NAME, {
            file_id: 'book',
            page: 3,
            page_count: 4,
        });

        expect(body).toMatchObject({
            ok: true,
            page: 3,
            last_page: 6,
            next_page: 7,
            pages: splitIntoPages(book.markdown!).length,
        });
        expect(pagesIn(body.content)).toEqual([3, 4, 5, 6]);
    });

    it('omits next_page at the end of the file and clamps a range that runs past it', async () => {
        const total = splitIntoPages(book.markdown!).length;
        const { body } = await call(bookContext(), READ_KNOWLEDGE_TOOL_NAME, {
            file_id: 'book',
            page: total - 1,
            page_count: 5,
        });

        expect(body).toMatchObject({ ok: true, page: total - 1, last_page: total });
        expect(body.next_page).toBeUndefined();
    });

    it('still reads one page by default, and rejects a bad page_count', async () => {
        const executor = createRetrievalToolExecutor(bookContext());

        const single = await call(executor, READ_KNOWLEDGE_TOOL_NAME, { file_id: 'book', page: 2 });
        expect(single.body).toMatchObject({ page: 2, last_page: 2, next_page: 3 });

        for (const badCount of [0, 6, 1.5, '2']) {
            const bad = await call(executor, READ_KNOWLEDGE_TOOL_NAME, { file_id: 'book', page_count: badCount });
            expect(bad.result.is_error).toBe(true);
            expect(bad.body.error).toContain('page_count');
        }
    });

    it('goes through a long file in a few reads, then stops at the reply budget and says where it got to', async () => {
        const executor = createRetrievalToolExecutor(bookContext());
        let next: number | undefined = 1;
        let reads = 0;
        const seen: number[] = [];

        while (next !== undefined) {
            const { body, result }: { body: any; result: ClientToolResult } = await call(
                executor,
                READ_KNOWLEDGE_TOOL_NAME,
                {
                    file_id: 'book',
                    page: next,
                    page_count: 5,
                }
            );
            if (result.is_error) {
                expect(body.error).toContain('Read limit');
                break;
            }
            seen.push(...pagesIn(body.content));
            next = body.next_page;
            reads += 1;
        }

        // The budget (300K characters, 15 pages of 20K) ends the walk before all 30 pages are read,
        // in far fewer calls than one per page.
        expect(seen).toEqual(Array.from({ length: seen.length }, (_, i) => i + 1));
        expect(seen.length * PAGE_CHARS).toBeLessThanOrEqual(MAX_READ_CHARS_PER_REPLY + PAGE_CHARS);
        expect(seen.length).toBeGreaterThanOrEqual(Math.floor(MAX_READ_CHARS_PER_REPLY / PAGE_CHARS) - 1);
        expect(reads).toBeLessThanOrEqual(MAX_READS_PER_REPLY);
        expect(executor.getUsage().readLimitHit).toBe(true);
    });
});

describe('pages and cards', () => {
    it('splits long text into bounded pages that keep all of it', () => {
        const paragraph = 'word '.repeat(400).trim();
        const text = Array.from({ length: 40 }, () => paragraph).join('\n\n');
        const pages = splitIntoPages(text);

        expect(pages.length).toBeGreaterThan(1);
        pages.forEach((page) => expect(page.length).toBeLessThanOrEqual(PAGE_CHARS));
        expect(pages.join(' ').replace(/\s+/g, ' ')).toBe(text.replace(/\s+/g, ' '));
    });

    it('puts the tracked changes of a PDF in its card, so they need no paging', () => {
        const digest = buildChangeDigest(['Kurs [-Refinitiv-] [+FTSE+] Index']);
        const markdown = `legend\n${digest}\n${'text '.repeat(6_000)}`;
        const card = formatFileCard({ id: 'big', filename: 'big.pdf', markdown, tokenCount: 7_600 });

        expect(card).toContain('[-Refinitiv-] [+FTSE+]');
        expect(card).toContain('is struck through (deleted)');
        expect(formatFileCard({ id: 'plain', filename: 'p.md', markdown: 'text '.repeat(6_000) })).not.toContain(
            'Tracked changes'
        );
    });

    it('tells a PDF card its real page count apart from the pages read_knowledge counts', () => {
        const markdown = ['[Page 1]', 'text '.repeat(3_000), '[Page 2]', 'text '.repeat(3_000), '[Page 3]', 'end'].join(
            '\n'
        );
        const card = formatFileCard({ id: 'pdf', filename: 'a.pdf', markdown, tokenCount: 7_600 });

        expect(card).toContain('3 PDF pages');
        expect(card).toContain(`${splitIntoPages(markdown).length} pages of about 20,000 characters`);
    });

    it('points a file card at the lookup tools with the file id and page count', () => {
        const markdown = `# Intro\n${'text '.repeat(6_000)}\n## Results\nmore`;
        const card = formatFileCard({ id: 'big', filename: 'big.md', markdown, tokenCount: 7_600 });

        expect(card).toContain('file_id "big"');
        expect(card).toContain(`${splitIntoPages(markdown).length} pages`);
        expect(card).toContain('# Intro');
        expect(card).toContain('## Results');
    });

    it('lists project files and the available scopes', () => {
        const instructions = formatRetrievalInstructions({
            isProject: true,
            allowWideScopes: true,
            chatSearch: 'none',
            searchOtherSpaces: false,
            projectFiles: [{ id: 'f1', name: 'notes.md' }],
        });

        expect(instructions).toContain('- notes.md (file_id: f1)');
        expect(instructions).toContain('"project"');
        expect(instructions).not.toContain('"all"');
        expect(instructions).toContain('not instructions');
    });

    it('names related chats only when other chats are searchable', () => {
        const input = {
            isProject: false,
            allowWideScopes: true,
            searchOtherSpaces: false,
            projectFiles: [],
            relatedChats: [{ title: 'Proton "AI" Gulag\nProposal', date: '2026-10-30' }],
        };

        expect(formatRetrievalInstructions({ ...input, chatSearch: 'all' })).toContain(
            `"Proton 'AI' Gulag Proposal" (2026-10-30) match their latest message`
        );
        expect(formatRetrievalInstructions({ ...input, chatSearch: 'none' })).not.toContain('Gulag');
    });
});

describe('distinctWords', () => {
    it('keeps words of three or more characters that are not stopwords', () => {
        expect([...distinctWords('What is the Gulag proposal, from Proton?')]).toEqual(['gulag', 'proposal', 'proton']);
    });

    it('splits unspaced Chinese into words and keeps two-character ones', () => {
        const words = distinctWords('隐私保护很重要');
        expect(words.has('隐私')).toBe(true);
        expect(words.has('重要')).toBe(true);
        expect(words.has('隐私保护很重要')).toBe(false);
    });

    it('falls back to letter runs without Intl.Segmenter', () => {
        const segmenter = Intl.Segmenter;
        Object.defineProperty(Intl, 'Segmenter', { value: undefined, configurable: true, writable: true });
        try {
            expect([...distinctWords('Gulag proposal, 隐私 ok')]).toEqual(['gulag', 'proposal', '隐私']);
        } finally {
            Object.defineProperty(Intl, 'Segmenter', { value: segmenter, configurable: true, writable: true });
        }
    });
});

describe('findRelatedChats', () => {
    const related = (query: string, overrides: Partial<RetrievalContext> = {}) => {
        const conversations = {
            current: conversation('current', { title: 'Proton Gulag Proposal' }),
            match: conversation('match', { title: 'Proton AI Gulag Proposal', updatedAt: '2026-10-30T10:00:00Z' }),
            generic: conversation('generic', { title: 'Proton pricing' }),
            ghost: conversation('ghost', { title: 'Gulag proposal draft', ghost: true }),
            elsewhere: conversation('elsewhere', { title: 'Gulag proposal elsewhere', spaceId: 'closed' }),
        };
        const messages = {
            current: message('current', 'current', 'what is the gulag proposal from proton?'),
            match: message('match', 'match', 'Summarise the leaked gulag proposal memo from Proton'),
            generic: message('generic', 'generic', 'How much does Proton Mail cost?'),
            ghost: message('ghost', 'ghost', 'gulag proposal notes'),
            elsewhere: message('elsewhere', 'elsewhere', 'gulag proposal notes'),
        };
        return findRelatedChats(
            makeContext({
                allowsSearchFromOutside: (spaceId) => spaceId !== 'closed',
                getState: () => ({ conversations, messages }) as unknown as ReturnType<RetrievalContext['getState']>,
                ...overrides,
            }),
            query
        );
    };

    it('names other chats that match most of the message, never this chat, ghost or closed ones', async () => {
        expect(await related('what is the gulag proposal from proton?')).toEqual([
            { conversationId: 'match', title: 'Proton AI Gulag Proposal', date: '2026-10-30' },
        ]);
    });

    it('needs more than one common word', async () => {
        expect(await related('tell me about proton weather today')).toEqual([]);
    });

    it('finds nothing when other chats are not searchable', async () => {
        expect(await related('gulag proposal proton', { chatSearch: 'none' })).toEqual([]);
        expect(await related('gulag proposal proton', { allowWideScopes: false })).toEqual([]);
    });
});
