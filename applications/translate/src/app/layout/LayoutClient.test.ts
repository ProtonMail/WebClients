import { LayoutClient, getDecodeOptions, getRequestBudget } from './LayoutClient';
import { LayoutError } from './errors';
import type { FromWorker, ToWorker } from './messages';
import type { LayoutRequests } from './requests';

class FakeWorker {
    static last: FakeWorker;
    isStuck = false;
    received: ToWorker[] = [];
    terminated = false;
    onmessage?: (event: { data: FromWorker }) => void;
    onerror?: () => void;

    constructor() {
        FakeWorker.last = this;
    }

    postMessage(message: ToWorker) {
        this.received.push(message);
        if (message.type === 'ping' && !this.isStuck) {
            queueMicrotask(() => this.send({ type: 'pong' }));
        }
    }

    send(data: FromWorker) {
        this.onmessage?.({ data });
    }

    terminate() {
        this.terminated = true;
    }
}

const createRequests = (): LayoutRequests => ({
    readSheet: vi.fn(async () => []),
    translateLines: vi.fn(),
    translateTexts: vi.fn(async (texts: Record<string, string>) => ({ language: 'en', texts })),
    findTerms: vi.fn(),
    shortenTexts: vi.fn(),
});

const pdf = new Blob(['%PDF-1.7'], { type: 'application/pdf' });

describe('LayoutClient', () => {
    beforeEach(() => {
        vi.stubGlobal('Worker', FakeWorker);
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance'] });
    });
    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it('stops a worker that no longer answers, with an error the page explains', async () => {
        const client = new LayoutClient(createRequests(), vi.fn());
        const result = client.translatePdf(pdf, 'de', 10);
        const failed = expect(result).rejects.toEqual(new LayoutError('notResponding'));
        await vi.advanceTimersByTimeAsync(10_000);
        FakeWorker.last.isStuck = true;
        await vi.advanceTimersByTimeAsync(70_000);
        await failed;
        expect(FakeWorker.last.terminated).toBe(true);
    });

    it('lets a worker work as long as it answers between steps', async () => {
        const client = new LayoutClient(createRequests(), vi.fn());
        const result = client.translatePdf(pdf, 'de', 10);
        await vi.advanceTimersByTimeAsync(10 * 60_000);
        expect(FakeWorker.last.terminated).toBe(false);
        FakeWorker.last.send({
            type: 'pdf',
            blob: pdf,
            language: 'en',
            texts: [],
            hasChanged: false,
            asPictures: false,
        });
        await expect(result).resolves.toMatchObject({ type: 'pdf' });
        client.close();
    });

    it('does not count a hidden tab, whose timers run late, as silence', async () => {
        vi.useRealTimers();
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
        let clock = 0;
        vi.spyOn(performance, 'now').mockImplementation(() => clock);
        const client = new LayoutClient(createRequests(), vi.fn());
        void client.translatePdf(pdf, 'de', 10).catch(() => undefined);
        FakeWorker.last.isStuck = true;
        clock = 5_000;
        await vi.advanceTimersByTimeAsync(5_000);
        // The next check comes two minutes late, as in a hidden tab. The worker has been free for long.
        FakeWorker.last.isStuck = false;
        clock = 125_000;
        await vi.advanceTimersByTimeAsync(5_000);
        clock = 130_000;
        await vi.advanceTimersByTimeAsync(5_000);
        expect(FakeWorker.last.terminated).toBe(false);
        client.close();
    });

    it('stops a file that makes more requests than it may, before they reach the model', async () => {
        const requests = createRequests();
        const client = new LayoutClient(requests, vi.fn());
        const result = client.translatePdf(pdf, 'de', 10);
        const failed = expect(result).rejects.toEqual(new LayoutError('tooMuchText'));
        await vi.advanceTimersByTimeAsync(0);
        const budget = getRequestBudget(1);
        for (let id = 1; id <= budget + 1; id++) {
            FakeWorker.last.send({ type: 'request', id, name: 'readSheet', parameters: ['', [id]] });
        }
        await failed;
        expect(FakeWorker.last.terminated).toBe(true);
        await vi.runOnlyPendingTimersAsync();
        expect(vi.mocked(requests.readSheet).mock.calls.length).toBeLessThanOrEqual(budget);
    });

    it('allows a PDF the requests of all its pages', async () => {
        const client = new LayoutClient(createRequests(), vi.fn());
        const result = client.translatePdf(pdf, 'de', 10);
        await vi.advanceTimersByTimeAsync(0);
        FakeWorker.last.send({
            type: 'pages',
            pages: [
                [595, 842],
                [595, 842],
                [595, 842],
            ],
        });
        for (let id = 1; id <= getRequestBudget(2); id++) {
            FakeWorker.last.send({ type: 'request', id, name: 'readSheet', parameters: ['', [id]] });
        }
        expect(FakeWorker.last.terminated).toBe(false);
        FakeWorker.last.send({
            type: 'pdf',
            blob: pdf,
            language: 'en',
            texts: [],
            hasChanged: false,
            asPictures: false,
        });
        await expect(result).resolves.toMatchObject({ type: 'pdf' });
        client.close();
    });
});

describe('getDecodeOptions', () => {
    const png = (width: number, height: number) => {
        const view = new DataView(new ArrayBuffer(24));
        [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].forEach((byte, index) => view.setUint8(index, byte));
        [...'IHDR'].forEach((character, index) => view.setUint8(12 + index, character.charCodeAt(0)));
        view.setUint32(16, width);
        view.setUint32(20, height);
        return new Uint8Array(view.buffer);
    };

    it('decodes a large image no larger than it is worked on', () => {
        expect(getDecodeOptions(png(16384, 8192))).toEqual({ resizeWidth: 4096, resizeQuality: 'high' });
        expect(getDecodeOptions(png(1000, 9000))).toEqual({ resizeHeight: 4096, resizeQuality: 'high' });
    });

    it('decodes a small image, or one it cannot read, as it is', () => {
        expect(getDecodeOptions(png(4096, 3000))).toBeUndefined();
        expect(getDecodeOptions(new Uint8Array(10))).toBeUndefined();
    });
});
