/** The page sends the requests to the model, because it has the API session: see `LayoutClient`. */
import { LayoutError } from './errors';
import { createCanvas } from './image/canvas';
import type { ImageEditing } from './image/translateImage';
import type { FromWorker, PdfVersion, RequestCall, ToWorker } from './messages';
import type { Viewer } from './pdf/document';
import type { PdfEditing } from './pdf/translatePdf';
import type { LayoutRequests } from './requests';

declare const self: DedicatedWorkerGlobalScope;
const send = (message: FromWorker, transfer: Transferable[] = []) => self.postMessage(message, transfer);

/** A copy that can be handed to the page. The canvas itself stays usable. */
const toPicture = (canvas: OffscreenCanvas) => {
    const { canvas: copy, context } = createCanvas(canvas.width, canvas.height);
    context.drawImage(canvas, 0, 0);
    return copy.transferToImageBitmap();
};

const load = async (url: URL) => {
    const response = await fetch(url);
    if (!response.ok) {
        throw new LayoutError('unavailable');
    }
    return new Uint8Array(await response.arrayBuffer());
};

/**
 * The PDF code and its libraries, loaded for the first PDF: images do without them. Everything large is loaded on
 * demand, never at the top, because messages that arrive before `onmessage` is set are lost.
 */
const loadPdfCode = async () => {
    const [{ translatePdf }, { Viewer: PdfViewer }, { Fonts, loadFontCutter }, { loadHyphenate }, { loadPdfium }] =
        await Promise.all([
            import('./pdf/translatePdf'),
            import('./pdf/document'),
            import('./pdf/fonts'),
            import('./pdf/hyphenation'),
            import('./pdf/pdfium'),
        ]);
    const [pdfium, cutFont] = await Promise.all([
        load(new URL('@embedpdf/pdfium/pdfium.wasm', import.meta.url)).then(({ buffer }) => loadPdfium(buffer)),
        load(new URL('harfbuzzjs/dist/harfbuzz-subset.wasm', import.meta.url)).then(loadFontCutter),
    ]);
    return {
        translatePdf,
        open: (data: Uint8Array<ArrayBuffer>) => new PdfViewer(pdfium, data),
        tools: {
            pdfium,
            cutFont,
            fonts: new Fonts(load),
            // Whole words are no reason to stop.
            loadHyphenate: (language: string) => loadHyphenate(language, load).catch(() => undefined),
        },
    };
};

interface Waiting {
    resolve: (value: any) => void;
    reject: (error: Error) => void;
    onPart?: (value: any, extra?: any) => void;
}
let lastRequest = 0;
const waiting = new Map<number, Waiting>();

const ask = <T>(call: RequestCall, onPart?: (value: any, extra?: any) => void) =>
    new Promise<T>((resolve, reject) => {
        const id = ++lastRequest;
        waiting.set(id, { resolve, reject, onPart });
        send({ type: 'request', id, ...call });
    });
const requests: LayoutRequests = {
    readSheet: (sheet, ids) => ask({ name: 'readSheet', parameters: [sheet, ids] }),
    translateLines: (image, lines, onBlocks) => ask({ name: 'translateLines', parameters: [image, lines] }, onBlocks),
    translateTexts: (texts, kind, context, onTexts) =>
        ask({ name: 'translateTexts', parameters: [texts, kind, context] }, onTexts),
    findTerms: (phrases, excerpt) => ask({ name: 'findTerms', parameters: [phrases, excerpt] }),
    shortenTexts: (texts) => ask({ name: 'shortenTexts', parameters: [texts] }),
};

const viewers: Partial<Record<PdfVersion, Viewer>> = {};
let editing: { pdf: PdfEditing; open: (data: Uint8Array<ArrayBuffer>) => Viewer } | undefined;
let imageEditing: { image: ImageEditing; format: 'image/jpeg' | 'image/png' } | undefined;

const handle = async (message: ToWorker) => {
    switch (message.type) {
        case 'image': {
            const { translateImage } = await import('./image/translateImage');
            const translated = await translateImage(message.image, message.target, requests, {
                onLines: (quads, { width, height }) => send({ type: 'lines', quads, width, height }),
                onProgress: (stage, done, total) => send({ type: 'progress', stage, done, total }),
                onPreview: (preview, openLines) => {
                    const picture = preview.transferToImageBitmap();
                    send({ type: 'preview', picture, openLines }, [picture]);
                },
            });
            const { canvas, language, texts, hasChanged } = translated;
            imageEditing = translated.editing && { image: translated.editing, format: message.format };
            const blob = await canvas.convertToBlob({ type: message.format, quality: 0.92 });
            send({ type: 'image', blob, language, texts, hasChanged, parts: imageEditing?.image.parts() });
            return;
        }
        case 'editImage': {
            if (!imageEditing) {
                send({ type: 'failed' });
                return;
            }
            const edited = imageEditing.image.rebuild(message.changes);
            const blob = await edited.canvas.convertToBlob({ type: imageEditing.format, quality: 0.92 });
            send({
                type: 'image',
                blob,
                language: edited.language,
                texts: edited.texts,
                hasChanged: edited.hasChanged,
                parts: imageEditing.image.parts(),
            });
            return;
        }
        case 'pdf': {
            const { translatePdf, open, tools } = await loadPdfCode();
            const translated = await translatePdf(tools, message.data, message.target, message.maxPages, requests, {
                onPages: (pages) => {
                    viewers.original = open(message.data);
                    send({ type: 'pages', pages });
                },
                onProgress: (done, total) => send({ type: 'progress', stage: 'translating', done, total }),
                onPage: (page, canvas, isFinished = true) => {
                    const picture = toPicture(canvas);
                    send({ type: 'page', page, picture, isFinished }, [picture]);
                },
                onParagraph: (page, place, share) => send({ type: 'paragraph', page, place, share }),
            });
            const { bytes, language, texts, hasChanged, asPictures } = translated;
            viewers.translated = open(bytes);
            editing = translated.editing && { pdf: translated.editing, open };
            const blob = new Blob([bytes], { type: 'application/pdf' });
            send({ type: 'pdf', blob, language, texts, hasChanged, asPictures, parts: editing?.pdf.parts() });
            return;
        }
        case 'edit': {
            if (!editing) {
                send({ type: 'failed' });
                return;
            }
            const edited = await editing.pdf.rebuild(message.changes);
            viewers.translated?.close();
            viewers.translated = editing.open(edited.bytes);
            const blob = new Blob([edited.bytes], { type: 'application/pdf' });
            send({
                type: 'pdf',
                blob,
                language: edited.language,
                texts: edited.texts,
                hasChanged: edited.hasChanged,
                asPictures: edited.asPictures,
                parts: editing.pdf.parts(),
            });
            return;
        }
        case 'render': {
            const { id, page, version, width } = message;
            const viewer = viewers[version];
            if (!viewer) {
                send({ type: 'rendered', id });
                return;
            }
            let picture: ImageBitmap | undefined;
            try {
                // The scale is capped in `render`: the page may be of any size.
                const rendered = viewer.render(page, width / viewer.size(page)[0]);
                const { canvas, context } = createCanvas(rendered.width, rendered.height);
                context.putImageData(new ImageData(rendered.pixels, rendered.width, rendered.height), 0, 0);
                picture = canvas.transferToImageBitmap();
            } catch {
                // A page that can't be drawn stays empty. It is no reason to stop the translation.
            } finally {
                viewer.release(page);
            }
            send({ type: 'rendered', id, picture }, picture ? [picture] : []);
            return;
        }
        case 'part':
            waiting.get(message.id)?.onPart?.(message.value, message.extra);
            return;
        case 'answer':
            waiting.get(message.id)?.resolve(message.value);
            waiting.delete(message.id);
            return;
        case 'refusal':
            waiting.get(message.id)?.reject(new Error(message.error));
            waiting.delete(message.id);
            return;
    }
};

self.onmessage = ({ data }: MessageEvent<ToWorker>) => {
    if (data.type === 'ping') {
        send({ type: 'pong' });
        return;
    }
    handle(data).catch((error: unknown) => {
        send({ type: 'failed', reason: error instanceof LayoutError ? error.reason : undefined });
    });
};
