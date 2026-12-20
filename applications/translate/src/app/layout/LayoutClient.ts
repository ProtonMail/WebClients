import { wait } from '@proton/shared/lib/helpers/promise';

import { readImageSize } from '../lib/imageSize';
import type { LayoutErrorReason } from './errors';
import { LayoutError } from './errors';
import { MAX_SIDE, getMaxImageRequests } from './image/limits';
import type { FromWorker, PdfVersion, ToWorker } from './messages';
import type { GroupedLines, LayoutRequests, TextWriting } from './requests';

type Message<T extends FromWorker['type']> = Extract<FromWorker, { type: T }>;
export type FoundLines = Message<'lines'>;
export type LayoutProgress = Message<'progress'>;
export type ImageResult = Message<'image'>;
export type PdfResult = Message<'pdf'>;
type Events = Message<'lines' | 'progress' | 'preview' | 'pages' | 'page' | 'paragraph'>;

/** Requests to the model that run at the same time, and the least time between two starts. The server refuses bursts. */
const MAX_REQUESTS = 6;
const START_INTERVAL = 120;

/**
 * Requests of a PDF that belong to no page: its glossary and the sample that tells whether its language can be set as
 * text (one each), and its bookmarks that aren't headings. Assumed for bookmarks: at most 8 requests of
 * `MAX_REQUEST_LENGTH` (3,500 characters) each, 28,000 characters of titles.
 */
const DOCUMENT_REQUESTS = 10;

/**
 * Requests one file may make, by its number of pages (1 for an image). A page is allowed what the most demanding page
 * can need: a scanned page, translated as an image of `MAX_IMAGE_LINES` lines. That is also enough for a page of text of
 * about a million characters (in requests of 3,500). Every request is asked at most a fixed number of times (see
 * `lib/layoutRequests.ts` and `lib/retryRequest.ts`), so this bounds what one file costs. A legitimate file never comes
 * near it: it is a backstop, for a file or an answer that would keep the work asking.
 */
export const getRequestBudget = (pages: number) => Math.max(pages, 1) * getMaxImageRequests() + DOCUMENT_REQUESTS;

/**
 * How often the worker is asked whether it is still there, and how long it may take to answer. Work in the worker is
 * done in steps, and the answer comes between two. Assumed: no step of a legitimate file takes anywhere near a minute
 * (the longest are a pass of the text detector over 4 megapixels and saving a PDF of 100 pages, which take seconds).
 * A crafted file can make a step take far longer, or forever.
 */
const PING_INTERVAL = 5_000;
const MAX_SILENCE = 60_000;

export const canKeepLayout = () =>
    typeof Worker !== 'undefined' &&
    typeof WebAssembly !== 'undefined' &&
    typeof OffscreenCanvas !== 'undefined' &&
    // eslint-disable-next-line compat/compat
    new OffscreenCanvas(1, 1).getContext('2d') !== null;

const getError = (reason?: LayoutErrorReason) =>
    reason ? new LayoutError(reason) : new Error('Layout translation failed');

/**
 * How to decode an image so that it is no larger than the translation keeps it (`MAX_SIDE`): it is shrunk to that
 * anyway, and decoding it at full size would take up to 4 bytes per pixel more than needed. Only the long side is given,
 * and only for an image that can't be turned by its EXIF data: the other side follows, and a turned image would
 * otherwise be squeezed.
 */
export const getDecodeOptions = (bytes: Uint8Array<ArrayBuffer>): ImageBitmapOptions | undefined => {
    const size = readImageSize(bytes);
    if (!size || size.isTurned) {
        return undefined;
    }
    const { width, height } = size;
    const scale = MAX_SIDE / Math.max(width, height);
    if (scale >= 1) {
        return undefined;
    }
    return width >= height
        ? { resizeWidth: Math.max(1, Math.round(width * scale)), resizeQuality: 'high' }
        : { resizeHeight: Math.max(1, Math.round(height * scale)), resizeQuality: 'high' };
};

interface Run {
    resolve: (value: FromWorker) => void;
    reject: (error: unknown) => void;
    requests: number;
    budget: number;
    /** A request the API refused, such as one over the usage limit: the work ends with the error the API gave. */
    refusal?: unknown;
}

export class LayoutClient {
    private readonly worker = new Worker(new URL('./layout.worker.ts', import.meta.url));
    private readonly requests: LayoutRequests;
    private readonly onEvent: (event: Events) => void;
    private readonly queue: (() => void)[] = [];
    private readonly renders = new Map<number, (picture?: ImageBitmap) => void>();
    private running = 0;
    private lastRender = 0;
    private nextStart = 0;
    private current?: Run;
    private askedAt?: number;
    private lastCheck = performance.now();
    private readonly watchdog: ReturnType<typeof setInterval>;
    private isClosed = false;

    constructor(requests: LayoutRequests, onEvent: (event: Events) => void) {
        this.requests = requests;
        this.onEvent = onEvent;
        this.worker.onmessage = ({ data }: MessageEvent<FromWorker>) => this.receive(data);
        this.worker.onerror = () => this.stop(new LayoutError('unavailable'));
        this.watchdog = setInterval(() => this.check(), PING_INTERVAL);
    }

    async translateImage(file: Blob, target: string): Promise<ImageResult> {
        const options = getDecodeOptions(new Uint8Array(await file.arrayBuffer()));
        // eslint-disable-next-line compat/compat -- `canKeepLayout` is checked before
        const image = await (options ? createImageBitmap(file, options) : createImageBitmap(file));
        // Photos stay JPEG: as PNG they would be many times larger.
        const format = file.type === 'image/jpeg' ? 'image/jpeg' : 'image/png';
        return this.run('image', { type: 'image', image, target, format }, [image]);
    }

    async translatePdf(file: Blob, target: string, maxPages: number): Promise<PdfResult> {
        const data = new Uint8Array(await file.arrayBuffer());
        return this.run('pdf', { type: 'pdf', data, target, maxPages }, [data.buffer]);
    }

    async editPdf(changes: Record<string, string>): Promise<PdfResult> {
        return this.run('pdf', { type: 'edit', changes }, []);
    }

    async editImage(changes: Record<string, string>): Promise<ImageResult> {
        return this.run('image', { type: 'editImage', changes }, []);
    }

    async renderPage(page: number, version: PdfVersion, width: number) {
        if (this.isClosed) {
            return undefined;
        }
        const id = ++this.lastRender;
        return new Promise<ImageBitmap | undefined>((resolve) => {
            this.renders.set(id, resolve);
            this.send({ type: 'render', id, page, version, width });
        });
    }

    /** The client can't be used again. */
    close() {
        this.isClosed = true;
        clearInterval(this.watchdog);
        this.worker.terminate();
        this.queue.length = 0;
        this.renders.forEach((resolve) => resolve(undefined));
        this.renders.clear();
    }

    private check() {
        const now = performance.now();
        // Timers run late in a hidden tab, or after the page itself was busy: the answer may be waiting behind this
        // check. Silence is only judged between checks that came on time.
        const isOnTime = now - this.lastCheck < 2 * PING_INTERVAL;
        this.lastCheck = now;
        if (this.askedAt !== undefined && isOnTime) {
            if (now - this.askedAt > MAX_SILENCE) {
                this.stop(new LayoutError('notResponding'));
            }
            return;
        }
        this.askedAt = now;
        this.send({ type: 'ping' });
    }

    private stop(error: LayoutError) {
        const run = this.current;
        this.current = undefined;
        this.close();
        run?.reject(error);
    }

    private send(message: ToWorker, transfer: Transferable[] = []) {
        this.worker.postMessage(message, transfer);
    }

    private receive(data: FromWorker) {
        const run = this.current;
        switch (data.type) {
            case 'pong':
                this.askedAt = undefined;
                return;
            case 'request':
                if (!run) {
                    return;
                }
                if (++run.requests > run.budget) {
                    this.stop(new LayoutError('tooMuchText'));
                    return;
                }
                void this.answer(data, run);
                return;
            case 'rendered':
                this.renders.get(data.id)?.(data.picture);
                this.renders.delete(data.id);
                return;
            case 'failed':
            case 'image':
            case 'pdf':
                run?.resolve(data);
                return;
            case 'pages':
                if (run) {
                    run.budget = getRequestBudget(data.pages.length);
                }
                this.onEvent(data);
                return;
            default:
                this.onEvent(data);
        }
    }

    private async run<T extends 'image' | 'pdf'>(type: T, message: ToWorker, transfer: Transferable[]) {
        if (this.isClosed) {
            throw new LayoutError('unavailable');
        }
        let run: Run | undefined;
        const result = await new Promise<FromWorker>((resolve, reject) => {
            // An image is one page. A PDF tells its pages before most of its requests.
            run = { resolve, reject, requests: 0, budget: getRequestBudget(1) };
            this.current = run;
            this.send(message, transfer);
        });
        this.current = undefined;
        if (result.type === 'failed') {
            throw run?.refusal ?? getError(result.reason);
        }
        if (result.type !== type) {
            throw getError();
        }
        return result as Message<T>;
    }

    private call(
        request: Message<'request'>,
        onPart: (value: GroupedLines[] | Record<string, string>, extra?: TextWriting) => void
    ) {
        switch (request.name) {
            case 'readSheet':
                return this.requests.readSheet(...request.parameters);
            case 'translateLines':
                return this.requests.translateLines(...request.parameters, onPart);
            case 'translateTexts':
                return this.requests.translateTexts(...request.parameters, onPart);
            case 'findTerms':
                return this.requests.findTerms(...request.parameters);
            case 'shortenTexts':
                return this.requests.shortenTexts(...request.parameters);
        }
    }

    private async answer(request: Message<'request'>, run: Run) {
        const { id } = request;
        if (this.running >= MAX_REQUESTS) {
            await new Promise<void>((resolve) => this.queue.push(resolve));
        }
        if (this.isClosed || this.current !== run) {
            return;
        }
        this.running++;
        const now = performance.now();
        this.nextStart = Math.max(this.nextStart + START_INTERVAL, now);
        await wait(this.nextStart - now);
        try {
            const onPart = (value: GroupedLines[] | Record<string, string>, extra?: TextWriting) =>
                this.send({ type: 'part', id, value, extra });
            this.send({ type: 'answer', id, value: await this.call(request, onPart) });
        } catch (error) {
            run.refusal ??= error;
            this.send({ type: 'refusal', id, error: String(error) });
        } finally {
            this.running--;
            this.queue.shift()?.();
        }
    }
}
