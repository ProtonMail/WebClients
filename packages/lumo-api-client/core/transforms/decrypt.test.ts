import { describe, expect, it } from 'vitest';

import { encryptString } from '../encryption';
import { RequestEncryptionParams, generateRequestKey } from '../encryptionParams';
import type { GenerationResponseMessage } from '../types';
import { UnencryptedResponseError, makeDecryptionTransformStream } from './decrypt';

const run = async (
    messages: GenerationResponseMessage[],
    encryption: RequestEncryptionParams | null,
    requireEncrypted: boolean
) => {
    const output: unknown[] = [];
    const source = new ReadableStream<GenerationResponseMessage>({
        start(controller) {
            messages.forEach((message) => controller.enqueue(message));
            controller.close();
        },
    });
    const reader = source.pipeThrough(makeDecryptionTransformStream(encryption, { requireEncrypted })).getReader();
    for (;;) {
        const { done, value } = await reader.read();
        if (done) {
            return output;
        }
        output.push(value);
    }
};

const setUp = async () => {
    const encryption = new RequestEncryptionParams(await generateRequestKey(), 'request-1');
    const encrypt = (text: string) =>
        encryptString(text, encryption.requestKey, `lumo.response.${encryption.requestId}.chunk`);
    return { encryption, encrypt };
};

const token = (content: string, encrypted: boolean): GenerationResponseMessage =>
    ({ type: 'token_data', target: 'message', count: 0, content, encrypted }) as GenerationResponseMessage;

describe('makeDecryptionTransformStream', () => {
    it('decrypts encrypted text chunks in strict mode', async () => {
        const { encryption, encrypt } = await setUp();
        const output = await run([token(await encrypt('Bonjour'), true)], encryption, true);
        expect(output).toEqual([expect.objectContaining({ content: 'Bonjour', encrypted: false })]);
    });

    it('ends the stream when a text chunk arrives unencrypted in strict mode', async () => {
        const { encryption, encrypt } = await setUp();
        const messages = [token(await encrypt('Bonjour'), true), token('injected', false)];
        await expect(run(messages, encryption, true)).rejects.toBeInstanceOf(UnencryptedResponseError);
    });

    it('ends the stream when a text chunk fails to decrypt in strict mode', async () => {
        const { encryption } = await setUp();
        const other = await setUp();
        const forged = await other.encrypt('forged');
        await expect(run([token(forged, true)], encryption, true)).rejects.toBeInstanceOf(UnencryptedResponseError);
    });

    it('keeps the lenient behaviour by default', async () => {
        const { encryption } = await setUp();
        const other = await setUp();
        const output = await run([token(await other.encrypt('x'), true), token('plain', false)], encryption, false);
        expect(output).toEqual([expect.objectContaining({ content: 'plain' })]);
    });

    it('lets plaintext through when encryption is off, even in strict mode', async () => {
        const output = await run([token('plain', false)], null, true);
        expect(output).toEqual([expect.objectContaining({ content: 'plain' })]);
    });
});
