// @vitest-environment node
import { MessageChannel } from 'node:worker_threads';

import { serveFileRanges } from './ranges';

const open = (read = vi.fn(async (_start: number, length: number) => new Blob([new Uint8Array(length)]))) => {
    const { port1, port2 } = new MessageChannel();
    const fail = vi.fn();
    const close = serveFileRanges(port1 as unknown as MessagePort, 1024 * 1024, read, fail);
    return {
        read,
        fail,
        port: port2,
        close: () => {
            close();
            port2.close();
        },
    };
};

describe('the preview file port', () => {
    it('returns only the requested range at the end of the open file', async () => {
        const { port, read, close } = open();
        try {
            const response = new Promise<Blob>((resolve) => port.once('message', resolve));
            port.postMessage({ offset: 1024 * 1024 - 10, length: 10 });
            expect((await response).size).toBe(10);
            expect(read).toHaveBeenCalledWith(1024 * 1024 - 10, 10);
        } finally {
            close();
        }
    });

    it.each([
        { offset: -1, length: 1 },
        { offset: 0.5, length: 1 },
        { offset: 0, length: 0 },
        { offset: 1024 * 1024, length: 1 },
        { offset: 0, length: 256 * 1024 + 1 },
        { offset: Number.MAX_SAFE_INTEGER, length: 2 },
        { offset: 0, length: 1, url: '/another-file' },
    ])('closes the port before reading an invalid range', async (request) => {
        const { port, fail, read, close } = open();
        try {
            port.postMessage(request);
            await vi.waitFor(() => expect(fail).toHaveBeenCalledOnce());
            expect(read).not.toHaveBeenCalled();
        } finally {
            close();
        }
    });

    it('rejects overlapping requests and discards any outstanding response', async () => {
        let finish!: (data: Blob) => void;
        const read = vi.fn(
            (_start: number, _length: number) =>
                new Promise<Blob>((resolve) => {
                    finish = resolve;
                })
        );
        const { port, fail, close } = open(read);
        try {
            const reply = vi.fn();
            port.on('message', reply);
            port.postMessage({ offset: 0, length: 1 });
            port.postMessage({ offset: 1, length: 1 });
            await vi.waitFor(() => expect(fail).toHaveBeenCalledOnce());
            finish(new Blob(['a']));
            expect(read).toHaveBeenCalledTimes(1);
            expect(reply).not.toHaveBeenCalled();
        } finally {
            close();
        }
    });
});
