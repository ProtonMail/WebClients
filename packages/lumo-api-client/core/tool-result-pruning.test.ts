import { describe, expect, it, vi } from 'vitest';

import type { ClientToolExecutor } from './client-tools';
import { createToolResultReader, pruneToolResults } from './tool-result-pruning';
import { Role, type Turn } from './types';

function parsePage(page: string) {
    const newline = page.indexOf('\n');
    return { ...JSON.parse(page.slice(0, newline)), content: page.slice(newline + 1) };
}

const executor: ClientToolExecutor = { canExecute: (name) => name === 'read', execute: async () => [] };
const pair = (id: string, content: string, name = 'read'): Turn[] => [
    { role: Role.ToolCall, content: JSON.stringify({ id, name, arguments: {} }) },
    { role: Role.ToolResult, content },
];

describe('tool result pruning', () => {
    it('matches batched results to their calls in order and retrieves the correct originals', async () => {
        const pairs = [
            pair('first', 'a'.repeat(81_000)),
            pair('second', 'b'.repeat(82_000)),
            pair('recent1', 'one'),
            pair('recent2', 'two'),
            pair('recent3', 'three'),
            pair('recent4', 'four'),
        ];
        const turns = [...pairs.map(([call]) => call), ...pairs.map(([, result]) => result)];
        const { turns: output, hidden } = pruneToolResults(turns, executor);
        expect(JSON.parse(output[6].content!)).toMatchObject({ result_id: 'history:first', hidden: true });
        expect(JSON.parse(output[7].content!)).toMatchObject({ result_id: 'history:second', hidden: true });
        expect(output.slice(0, 6)).toEqual(turns.slice(0, 6));
        expect(output.slice(8)).toEqual(turns.slice(8));
        expect([...hidden]).toEqual([
            ['history:first', 'a'.repeat(81_000)],
            ['history:second', 'b'.repeat(82_000)],
        ]);
        const [page] = await createToolResultReader(() => hidden).execute([
            { id: 'retrieve', name: 'tool_results__read', arguments: JSON.stringify({ result_id: 'history:second' }) },
        ]);
        expect(parsePage(page.content)).toEqual({
            result_id: 'history:second',
            offset: 0,
            content: 'b'.repeat(16_000),
            next_offset: 16_000,
            total_bytes: 82_000,
        });
        expect(turns[6].content).toBe('a'.repeat(81_000));
    });

    it('keeps batch positions for malformed, non-client and image calls', () => {
        const pairs = [
            pair('server', 'server', 'server'),
            pair('malformed', 'invalid'),
            pair('image', 'image'),
            pair('old', 'x'.repeat(81_000)),
            ...Array.from({ length: 4 }, (_, index) => pair(`recent${index}`, `recent${index}`)),
        ];
        pairs[1][0].content = '{';
        pairs[2][1].images = [{ image_id: 'image', data: 'data', encrypted: false }];
        const turns = [...pairs.map(([call]) => call), ...pairs.map(([, result]) => result)];
        const { turns: output, hidden } = pruneToolResults(turns, executor);
        expect([...hidden]).toEqual([['history:old', 'x'.repeat(81_000)]]);
        expect(JSON.parse(output[11].content!)).toMatchObject({ result_id: 'history:old', hidden: true });
        expect(output.slice(8, 11)).toEqual(turns.slice(8, 11));
        expect(output.slice(12)).toEqual(turns.slice(12));
    });

    it.each([Role.Assistant, Role.User])('does not pair calls and results across a %s message', (role) => {
        const [call, result] = pair('unmatched', 'x'.repeat(81_000));
        const turns = [
            call,
            { role, content: 'boundary' },
            result,
            ...Array.from({ length: 5 }, (_, i) => pair(`${i}`, 'recent')).flat(),
        ];
        expect(pruneToolResults(turns, executor).turns).toEqual(turns);
    });

    it('preserves batches with missing results instead of guessing their identities', () => {
        const [first] = pair('first', 'unused');
        const [second, result] = pair('second', 'x'.repeat(81_000));
        const turns = [
            first,
            second,
            result,
            { role: Role.User, content: 'next' },
            ...Array.from({ length: 5 }, (_, i) => pair(`${i}`, 'recent')).flat(),
        ];
        expect(pruneToolResults(turns, executor).turns).toEqual(turns);
    });

    it('hides older large results only when the tool output budget is exceeded', () => {
        const turns = [
            ...pair('old', 'x'.repeat(80_000)),
            ...pair('recent1', 'one'),
            ...pair('recent2', 'two'),
            ...pair('recent3', 'three'),
            ...pair('recent4', 'four'),
        ];
        const { turns: output, hidden } = pruneToolResults(turns, executor);
        expect(JSON.parse(output[1].content!)).toMatchObject({
            result_id: 'history:old',
            hidden: true,
            total_chars: 80_000,
        });
        expect(hidden.get('history:old')).toBe('x'.repeat(80_000));
        expect(output.slice(2)).toEqual(turns.slice(2));
        expect(turns[1].content).toBe('x'.repeat(80_000));
    });

    it('preserves the latest batch, duplicate ids, image results and non-client results', () => {
        const turns = [
            ...pair('duplicate', 'a'.repeat(81_000)),
            ...pair('duplicate', 'b'.repeat(81_000)),
            ...pair('server', 'c'.repeat(81_000), 'server'),
            ...pair('image', 'd'.repeat(81_000)),
            ...pair('protected', 'e'.repeat(81_000)),
            ...pair('1', 'one'),
            ...pair('2', 'two'),
            ...pair('3', 'three'),
            ...pair('4', 'four'),
        ];
        turns[7].toolImages = [{ image_id: 'image', path: 'image', mime_type: 'image/png', data: 'data' }];
        const output = pruneToolResults(turns, executor, 8);
        expect(output.turns).toEqual(turns);
        expect(output.hidden.size).toBe(0);
    });

    it('preserves a result carrying inline images', () => {
        const turns = [
            ...pair('image', 'x'.repeat(81_000)),
            ...pair('1', 'one'),
            ...pair('2', 'two'),
            ...pair('3', 'three'),
            ...pair('4', 'four'),
        ];
        turns[1].images = [{ image_id: 'image', data: 'data', encrypted: false }];
        expect(pruneToolResults(turns, executor).turns).toEqual(turns);
    });

    it('preserves structured errors', () => {
        const error = JSON.stringify({ ok: false, error: 'x'.repeat(81_000) });
        const turns = [
            ...pair('error', error),
            ...pair('1', 'one'),
            ...pair('2', 'two'),
            ...pair('3', 'three'),
            ...pair('4', 'four'),
        ];
        expect(pruneToolResults(turns, executor).turns[1].content).toBe(error);
    });

    it('preserves MCP errors while pruning older successful results', () => {
        const error = JSON.stringify({
            isError: true,
            content: [{ type: 'text', text: 'Operation failed. '.repeat(400) }],
        });
        const successfulResult = 'x'.repeat(20_000);
        const turns = [
            ...pair('error', error),
            ...Array.from({ length: 5 }, (_, index) => pair(`success${index}`, successfulResult)).flat(),
        ];
        const { turns: output, hidden } = pruneToolResults(turns, executor);
        expect(output[1].content).toBe(error);
        expect(hidden.has('history:error')).toBe(false);
        expect(hidden.get('history:success0')).toBe(successfulResult);
        expect(output.slice(4)).toEqual(turns.slice(4));
    });

    it('keeps results unchanged below the budget', () => {
        const turns = Array.from({ length: 6 }, (_, index) => pair(String(index), 'x'.repeat(5_000))).flat();
        expect(pruneToolResults(turns, executor).turns).toEqual(turns);
    });

    it('keeps reread pages until the next user message while pruning other output', () => {
        const oldPage = 'old page '.repeat(10_000);
        const ordinary = 'ordinary output '.repeat(6_000);
        const pages = Array.from({ length: 6 }, (_, index) =>
            pair(`page${index}`, `page ${index} `.repeat(2_000), 'tool_results__read')
        ).flat();
        const turns: Turn[] = [
            { role: Role.User, content: 'Earlier question' },
            ...pair('old-page', oldPage, 'tool_results__read'),
            { role: Role.User, content: 'Compare the saved output' },
            ...pair('ordinary', ordinary),
            ...pages,
        ];
        const { turns: output, hidden } = pruneToolResults(turns, executor, turns.length - 4);
        expect(hidden.get('history:old-page')).toBe(oldPage);
        expect(hidden.get('history:ordinary')).toBe(ordinary);
        expect(output.slice(6)).toEqual(pages);

        const nextTurn = pruneToolResults([...turns, { role: Role.User, content: 'Next question' }], executor);
        expect(nextTurn.hidden.get('history:page0')).toBe(pages[1].content);
        expect(nextTurn.turns.slice(10, -1)).toEqual(pages.slice(4));
    });
});

describe('hidden tool result reader', () => {
    it('advertises retrieval only when a result is hidden', async () => {
        const hidden = new Map<string, string>();
        const reader = createToolResultReader(() => hidden);
        expect(await reader.getClientTools?.()).toEqual([]);
        hidden.set('id', 'original');
        expect((await reader.getClientTools?.())?.map((tool) => tool.function.name)).toEqual(['tool_results__read']);
    });

    it('returns a bounded original page and a usable next offset', async () => {
        const reader = createToolResultReader(() => new Map([['id', 'a'.repeat(16_000) + 'end']]));
        const [first, second] = await reader.execute([
            { id: '1', name: 'tool_results__read', arguments: JSON.stringify({ result_id: 'id' }) },
            { id: '2', name: 'tool_results__read', arguments: JSON.stringify({ result_id: 'id', offset: 16_000 }) },
        ]);
        expect(parsePage(first.content)).toEqual({
            result_id: 'id',
            offset: 0,
            content: 'a'.repeat(16_000),
            total_bytes: 16_003,
            next_offset: 16_000,
        });
        expect(parsePage(second.content)).toEqual({
            result_id: 'id',
            offset: 16_000,
            content: 'end',
            total_bytes: 16_003,
            next_offset: null,
        });
    });

    it('rejects invalid and unavailable results', async () => {
        const reader = createToolResultReader(() => new Map());
        const results = await reader.execute([
            { id: '1', name: 'tool_results__read', arguments: '{}' },
            { id: '2', name: 'tool_results__read', arguments: '{"result_id":"missing"}' },
            { id: '3', name: 'tool_results__read', arguments: '{"result_id":"id","offset":-1}' },
        ]);
        expect(results.map((result) => JSON.parse(result.content).error)).toEqual([
            'Invalid result_id, offset or limit.',
            'Saved result is unavailable.',
            'Invalid result_id, offset or limit.',
        ]);
    });
});

it('uses UTF-8 byte offsets and counts only content toward the limit', async () => {
    const reader = createToolResultReader(() => new Map([['history:id', 'a🦀éz']]));
    const [page, rest, invalid, tooSmall] = await reader.execute([
        { id: '1', name: 'tool_results__read', arguments: JSON.stringify({ result_id: 'history:id', limit: 6 }) },
        { id: '2', name: 'tool_results__read', arguments: JSON.stringify({ result_id: 'history:id', offset: 5 }) },
        { id: '3', name: 'tool_results__read', arguments: JSON.stringify({ result_id: 'history:id', offset: 2 }) },
        {
            id: '4',
            name: 'tool_results__read',
            arguments: JSON.stringify({ result_id: 'history:id', offset: 1, limit: 1 }),
        },
    ]);
    expect(parsePage(page.content)).toEqual({
        result_id: 'history:id',
        offset: 0,
        next_offset: 5,
        total_bytes: 8,
        content: 'a🦀',
    });
    expect(parsePage(rest.content)).toEqual({
        result_id: 'history:id',
        offset: 5,
        next_offset: null,
        total_bytes: 8,
        content: 'éz',
    });
    expect(JSON.parse(invalid.content).error).toContain('UTF-8 character boundary');
    expect(JSON.parse(tooSmall.content).error).toContain('too small');
});

it('routes structured native references directly and preserves native cache errors', async () => {
    const execute = vi.fn().mockResolvedValue([{ content: 'native original page' }]);
    const native = { canExecute: (name: string) => name === 'tool_results__read', execute };
    const reference = { provider: 'desktop' as const, resultId: 'native-id', totalBytes: 120_000 };
    const reader = createToolResultReader(
        () => new Map([['history:call', { content: 'legacy preview', reference }]]),
        native
    );
    expect((await reader.getClientTools?.())?.[0].function.name).toBe('tool_results__read');
    const [result] = await reader.execute([
        {
            id: 'read',
            name: 'tool_results__read',
            arguments: JSON.stringify({ result_id: 'history:call', offset: 100, limit: 50 }),
        },
    ]);
    expect(result.content).toBe('native original page');
    expect(execute.mock.calls[0][0]).toEqual([
        {
            id: 'read',
            name: 'tool_results__read',
            arguments: JSON.stringify({ result_id: 'native-id', offset: 100, limit: 50 }),
        },
    ]);
    execute.mockResolvedValue([{ content: 'expired', is_error: true }]);
    expect(
        await reader.execute([
            { id: 'read', name: 'tool_results__read', arguments: '{"result_id":"unavailable-native-id"}' },
        ])
    ).toEqual([{ content: 'expired', is_error: true }]);
    const [unknown] = await reader.execute([
        { id: 'read', name: 'tool_results__read', arguments: '{"result_id":"history:missing"}' },
    ]);
    expect(JSON.parse(unknown.content).error).toBe('Unknown hidden result.');
    expect(execute).toHaveBeenCalledTimes(2);
});

it('keeps native originals out of history and routes pruned previews by trusted metadata', () => {
    const turns = [
        ...pair('old', 'preview'.repeat(14_000)),
        ...Array.from({ length: 4 }, (_, i) => pair(String(i), 'recent')).flat(),
    ];
    const reference = { provider: 'desktop' as const, resultId: 'native-id', totalBytes: 200_000 };
    turns[1].resultReference = reference;
    const { hidden, turns: output } = pruneToolResults(turns, executor);
    expect(hidden.get('history:old')).toEqual({ content: 'preview'.repeat(14_000), reference });
    expect(JSON.parse(output[1].content!).result_id).toBe('history:old');
    expect(turns[1].content).toBe('preview'.repeat(14_000));
});

it('returns the saved native preview on web and supports legacy native ids separately', async () => {
    const reference = { provider: 'desktop' as const, resultId: 'native-id', totalBytes: 100_000 };
    const saved = new Map([['history:call', { content: 'preview', reference }]]);
    const web = createToolResultReader(() => saved);
    const call = { id: 'read', name: 'tool_results__read', arguments: '{"result_id":"history:call"}' };
    const [page] = await web.execute([call]);
    expect(parsePage(page.content)).toEqual({
        result_id: 'preview:history:call',
        offset: 0,
        next_offset: null,
        total_bytes: 7,
        content: 'preview',
        preview_only: true,
        message:
            'Native original unavailable. This is the saved preview. Continue with this result_id and next_offset.',
    });
    const execute = vi.fn(async () => [{ content: 'native original' }]);
    const legacy = createToolResultReader(() => new Map([['history:call', 'preview with native-id']]), {
        canExecute: () => true,
        execute,
    });
    const [preview] = await legacy.execute([call]);
    expect(parsePage(preview.content).content).toBe('preview with native-id');
    expect(execute).not.toHaveBeenCalled();
    const [original] = await legacy.execute([{ ...call, arguments: '{"result_id":"native-id"}' }]);
    expect(original.content).toBe('native original');
    expect(execute).toHaveBeenCalledTimes(1);
});

it('falls back to a separately addressable preview after a native cache miss', async () => {
    const execute = vi.fn(async () => [{ is_error: true, content: 'expired' }]);
    const reference = { provider: 'desktop' as const, resultId: 'native-id', totalBytes: 100_000 };
    const hidden = new Map([['history:call', { content: 'preview text', reference }]]);
    const reader = createToolResultReader(() => hidden, { canExecute: () => true, execute });
    const [fallback] = await reader.execute([
        { id: '1', name: 'tool_results__read', arguments: '{"result_id":"history:call","offset":50000,"limit":7}' },
    ]);
    expect(parsePage(fallback.content)).toMatchObject({
        result_id: 'preview:history:call',
        offset: 0,
        next_offset: 7,
        preview_only: true,
        content: 'preview',
    });
    const resumedReader = createToolResultReader(() => hidden, { canExecute: () => true, execute });
    const [rest] = await resumedReader.execute([
        { id: '2', name: 'tool_results__read', arguments: '{"result_id":"preview:history:call","offset":7}' },
    ]);
    expect(parsePage(rest.content)).toMatchObject({
        result_id: 'preview:history:call',
        offset: 7,
        next_offset: null,
        preview_only: true,
        content: ' text',
    });
    expect(execute).toHaveBeenCalledTimes(1);
});

it('retains the saved preview when native page ids are followed after reload and cache expiry', async () => {
    const execute = vi
        .fn()
        .mockResolvedValueOnce([
            {
                content:
                    JSON.stringify({ result_id: 'native-id', offset: 0, next_offset: 5, total_bytes: 100_000 }) +
                    '\nfirst',
            },
        ])
        .mockResolvedValue([{ is_error: true, content: 'expired' }]);
    const reference = { provider: 'desktop' as const, resultId: 'native-id', totalBytes: 100_000 };
    const hidden = new Map([['history:call', { content: 'saved preview', reference }]]);
    const native = { canExecute: () => true, execute };
    const reader = createToolResultReader(() => hidden, native);
    const [first] = await reader.execute([
        { id: '1', name: 'tool_results__read', arguments: '{"result_id":"history:call","limit":5}' },
    ]);
    const firstPage = parsePage(first.content);
    expect(firstPage).toEqual({
        result_id: 'native-id',
        offset: 0,
        next_offset: 5,
        total_bytes: 100_000,
        content: 'first',
    });

    const resumedReader = createToolResultReader(() => hidden, native);
    const [fallback] = await resumedReader.execute([
        {
            id: '2',
            name: 'tool_results__read',
            arguments: JSON.stringify({ result_id: firstPage.result_id, offset: firstPage.next_offset, limit: 5 }),
        },
    ]);
    const previewPage = parsePage(fallback.content);
    expect(previewPage).toEqual({
        result_id: 'preview:history:call',
        offset: 0,
        next_offset: 5,
        total_bytes: 13,
        preview_only: true,
        message:
            'Native original unavailable. This is the saved preview. Continue with this result_id and next_offset.',
        content: 'saved',
    });
    const [rest] = await resumedReader.execute([
        {
            id: '3',
            name: 'tool_results__read',
            arguments: JSON.stringify({ result_id: previewPage.result_id, offset: previewPage.next_offset }),
        },
    ]);
    expect(parsePage(rest.content)).toMatchObject({
        result_id: 'preview:history:call',
        offset: 5,
        next_offset: null,
        total_bytes: 13,
        preview_only: true,
        content: ' preview',
    });
    expect(execute.mock.calls).toEqual([
        [[{ id: '1', name: 'tool_results__read', arguments: '{"result_id":"native-id","offset":0,"limit":5}' }]],
        [[{ id: '2', name: 'tool_results__read', arguments: '{"result_id":"native-id","offset":5,"limit":5}' }]],
    ]);
});
