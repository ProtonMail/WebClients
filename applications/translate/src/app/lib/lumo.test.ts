import type { Api } from '@proton/shared/lib/interfaces/Api';

import { FailedAnswerError, IncompleteAnswerError, complete } from './lumo';

// What the fake stream sends, and whether it ends with the server's terminal marker.
const stream = vi.hoisted(() => ({ chunks: [] as object[], isComplete: true }));

// The client sends the request through the `api` it is given, as the real one does, then streams `stream`.
vi.mock('@proton/lumo-api-client/core/client', () => ({
    LumoApiClient: class {
        callAssistant = async (
            api: (options: object) => Promise<unknown>,
            _turns: unknown,
            { chunkCallback }: { chunkCallback?: (message: object) => Promise<void> }
        ) => {
            await api({ url: 'ai/v1/chat/completions' });
            for (const chunk of stream.chunks) {
                await chunkCallback?.(chunk);
            }
            await chunkCallback?.({ type: 'done' });
            return { status: 'succeeded', turns: [], producedTurns: [], isComplete: stream.isComplete };
        };
    },
}));

describe('MODEL_TIER', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
        vi.resetModules();
    });

    const loadOn = async (host: string) => {
        vi.resetModules();
        vi.stubGlobal('location', { ...self.location, host });
        return (await import('./lumo')).MODEL_TIER;
    };

    it('asks for Lumo Preview by the name the API in use gives it', async () => {
        // translate.proton.me's API serves it as lumo-max; lumo.proton.me's, behind development servers, as lumo-preview
        expect(await loadOn('translate.proton.me')).toBe('lumo-max');
        expect(await loadOn('localhost:8095')).toBe('lumo-preview');
    });
});

const turn = { role: 'user', content: 'Hello' } as Parameters<typeof complete>[1];
const token = (content: string) => ({ type: 'token_data', target: 'message', content });

describe('complete', () => {
    beforeEach(() => {
        stream.chunks = [];
        stream.isComplete = true;
    });

    it('returns the answer once the stream is complete', async () => {
        stream.chunks = [token('Bon'), token('jour')];
        await expect(complete(vi.fn() as Api, turn)).resolves.toBe('Bonjour');
    });

    it('never returns an answer whose stream was cut short', async () => {
        stream.chunks = [token('Bon')];
        stream.isComplete = false;
        await expect(complete(vi.fn() as Api, turn)).rejects.toBeInstanceOf(IncompleteAnswerError);
    });

    it.each(['error', 'timeout', 'rejected', 'harmful'])('fails on a "%s" from the server', async (type) => {
        stream.chunks = [token('Bon'), { type }];
        await expect(complete(vi.fn() as Api, turn)).rejects.toBeInstanceOf(FailedAnswerError);
    });

    it('doesn\'t let the API retry on "too many requests"', async () => {
        const api = vi.fn();

        await complete(api as Api, turn);

        // They reach the app as an error at once, which shows the limit or the error instead of a spinner.
        expect(api).toHaveBeenCalledWith({ url: 'ai/v1/chat/completions', ignoreHandler: [429] });
    });
});
