// @vitest-environment node
import { MessageChannel } from 'node:worker_threads';

import { serveFileRanges } from './ranges';

const open = (read = vi.fn(async (_start: number, length: number) => new Blob([new Uint8Array(length)]))) => {
    const { port1, port2 } = new MessageChannel();
    const fail = vi.fn();
    const report = vi.fn();
    const close = serveFileRanges(port1 as unknown as MessagePort, 1024 * 1024, read, fail, report);
    return {
        read,
        fail,
        report,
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

    it('reports a subtitle diagnostic once and continues serving reads', async () => {
        const { port, fail, report, close } = open();
        try {
            const response = new Promise<Blob>((resolve) => port.once('message', resolve));
            port.postMessage({ subtitleFailure: 'subtitle_discovery' });
            port.postMessage({ subtitleFailure: 'subtitle_discovery' });
            port.postMessage({ offset: 0, length: 10 });
            expect((await response).size).toBe(10);
            expect(report).toHaveBeenCalledExactlyOnceWith('subtitle_discovery');
            expect(fail).not.toHaveBeenCalled();
        } finally {
            close();
        }
    });

    it.each([
        { profile: { video: 'avc', audio: 'aac', converted: false, title: 'private.mov' } },
        { profile: { video: 'private.mov', audio: 'aac', converted: false } },
        { sample: { bufferMs: -1, private: 'file.mov' } },
        {
            profile: {
                video: 'avc',
                audio: 'aac',
                converted: false,
                details: { format: 'mp4', audioTracks: 2, name: 'private.mov' },
            },
        },
        { event: 'waiting', detail: 'private.mov' },
        { subtitleFailure: 'subtitle_scan', detail: 'private-file.mkv' },
        { error: 'private-file.mov', phase: 'playback' },
        { error: 'driver', phase: 'seek', message: 'private-file.mov' },
        { error: 'driver', phase: 'private-file.mov' },
    ])('rejects untrusted error messages without forwarding any fields', async (data) => {
        const { port, fail, read, close } = open();
        try {
            port.postMessage(data);
            await vi.waitFor(() => expect(fail).toHaveBeenCalledWith('protocol', 'range'));
            expect(read).not.toHaveBeenCalled();
        } finally {
            close();
        }
    });

    it('classifies a failed SDK read without forwarding its exception', async () => {
        const { port, fail, close } = open(vi.fn().mockRejectedValue(new Error('private-file.mov')));
        try {
            port.postMessage({ offset: 0, length: 1 });
            await vi.waitFor(() => expect(fail).toHaveBeenCalledWith('range_read', 'range'));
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
