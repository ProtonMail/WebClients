import type {
    AssistantCallOptions,
    GenerationResponseMessage,
    GenerationTarget,
    LumoApiClientConfig,
    Turn,
} from '@proton/lumo-api-client/core/types';
import { HTTP_ERROR_CODES } from '@proton/shared/lib/errors';
import type { Api } from '@proton/shared/lib/interfaces/Api';

import { runScamCheck } from './runScamCheck';
import { SCAM_CHECK_RESPONSE_FORMAT, buildScamCheckTurns } from './scamCheckPrompt';
import type { ScamCheckInput } from './scamCheckTypes';
import { ScamCheckReplyError, ScamCheckVerdict } from './scamCheckTypes';

// The transport is driven, not reimplemented: each test sets a `script` that the mocked callAssistant runs with
// the options runScamCheck passed, so the test streams chunks and ends the call the way the real client does.
type Script = (options: AssistantCallOptions) => Promise<void>;
let script: Script = async () => {};
const calls: { api: Api; turns: Turn[]; options: AssistantCallOptions }[] = [];
// The client is built when runScamCheck is imported, before this module's own declarations run.
const { clientConfigs } = vi.hoisted(() => {
    return { clientConfigs: [] as Partial<LumoApiClientConfig>[] };
});

vi.mock('@proton/lumo-api-client/core/client', () => {
    return {
        LumoApiClient: class {
            constructor(config: Partial<LumoApiClientConfig>) {
                clientConfigs.push(config);
            }

            async callAssistant(api: Api, turns: Turn[], options: AssistantCallOptions) {
                calls.push({ api, turns, options });
                await script(options);
                return { status: 'succeeded', turns, producedTurns: [], isComplete: true };
            }
        },
    };
});

const api = vi.fn() as unknown as Api;

const INPUT: ScamCheckInput = {
    senderAddress: 'billing@acme.example',
    senderName: 'Acme Billing',
    subject: 'Invoice 42',
    differingReplyTos: [],
    dmarcFailed: false,
    autoFlaggedPhishing: false,
    suspicious: false,
    senderInContacts: false,
    senderNameMatchesOtherContact: false,
    links: [],
    attachments: [],
    body: 'Your invoice is attached.',
    concealedTextRemoved: false,
};

const REPLY = JSON.stringify({
    verdict: ScamCheckVerdict.BE_CAREFUL,
    reasons: [
        { reason: 'The sender is new to you.', quote: 'billing@acme.example' },
        { reason: 'It asks you to pay.', quote: 'Your invoice is attached.' },
    ],
    injection_attempt: false,
});

const token = (content: string, target: GenerationTarget = 'message'): GenerationResponseMessage => {
    return { type: 'token_data', target, count: 0, content } as GenerationResponseMessage;
};

const streamReply = async (options: AssistantCallOptions, text: string) => {
    await options.chunkCallback?.({ type: 'ingesting', target: 'message' });
    await options.chunkCallback?.(token('A title', 'title'));
    for (const piece of [text.slice(0, 20), text.slice(20)]) {
        await options.chunkCallback?.(token(piece));
    }
    await options.chunkCallback?.({ type: 'done' });
    await options.finishCallback?.('succeeded');
};

describe('runScamCheck', () => {
    beforeEach(() => {
        calls.length = 0;
        script = async (options) => {
            await streamReply(options, REPLY);
        };
    });

    it('uses an encrypted client that accepts only encrypted replies', () => {
        expect(clientConfigs).toEqual([
            { enableSmoothing: false, enableU2LEncryption: true, requireEncryptedResponses: true },
        ]);
    });

    it('sends the scam check turns with a strict JSON schema, model auto and no reasoning', async () => {
        const { signal } = new AbortController();

        await runScamCheck(api, INPUT, signal);

        expect(calls).toHaveLength(1);
        expect(calls[0].turns).toEqual(buildScamCheckTurns(INPUT));
        expect(calls[0].options).toMatchObject({
            signal,
            enableReasoning: false,
            modelTier: 'auto',
            responseFormat: SCAM_CHECK_RESPONSE_FORMAT,
        });
    });

    it('sends requests through the given api with the automatic 429 retry turned off', async () => {
        await runScamCheck(api, INPUT, new AbortController().signal);

        await calls[0].api({ url: 'ai/v1/chat/completions', method: 'post' });

        expect(api).toHaveBeenCalledWith({
            url: 'ai/v1/chat/completions',
            method: 'post',
            ignoreHandler: [HTTP_ERROR_CODES.TOO_MANY_REQUESTS],
        });
    });

    it('resolves to the parsed reply streamed for the message', async () => {
        await expect(runScamCheck(api, INPUT, new AbortController().signal)).resolves.toEqual({
            verdict: ScamCheckVerdict.BE_CAREFUL,
            reasons: [
                { reason: 'The sender is new to you.', quote: 'billing@acme.example' },
                { reason: 'It asks you to pay.', quote: 'Your invoice is attached.' },
            ],
            injectionAttempt: false,
        });
    });

    it.each(['error', 'timeout', 'rejected', 'harmful', 'tool-error'])(
        'rejects with a reply error when the stream ends on a %s chunk, though the client resolves',
        async (type) => {
            script = async (options) => {
                await options.chunkCallback?.(token(REPLY));
                await options.chunkCallback?.({ type } as GenerationResponseMessage);
                await options.chunkCallback?.({ type: 'done' });
                await options.finishCallback?.('succeeded');
            };

            await expect(runScamCheck(api, INPUT, new AbortController().signal)).rejects.toThrow(ScamCheckReplyError);
        }
    );

    it('rejects with an AbortError when aborted, though the client ends the call quietly', async () => {
        const controller = new AbortController();
        script = async (options) => {
            await options.chunkCallback?.(token(REPLY.slice(0, 10)));
            controller.abort();
            await options.finishCallback?.('succeeded');
        };

        await expect(runScamCheck(api, INPUT, controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
    });

    it('rejects with the API error, so its status can be read', async () => {
        const busy = Object.assign(new Error('Too many requests'), { status: 429 });
        script = async () => {
            throw busy;
        };

        await expect(runScamCheck(api, INPUT, new AbortController().signal)).rejects.toBe(busy);
    });
});
