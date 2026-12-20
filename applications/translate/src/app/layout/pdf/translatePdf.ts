import { findRecurringPhrases } from '../../lib/terms';
import { LayoutError } from '../errors';
import { createCanvas } from '../image/canvas';
import { translateImage } from '../image/translateImage';
import { canBeSetAsText, getPdfLanguageTag, hasUnknownScript, isSetAsPictures } from '../languages';
import type { LayoutRequests, TextContext, TextWriting } from '../requests';
import type { Page } from './document';
import { Document, Viewer, getRenderScale } from './document';
import type { Flow } from './flows';
import { findFlows, setFlow } from './flows';
import type { Rect } from './geometry';
import { readBookmarks } from './links';
import type { Para, Sheet } from './paragraphs';
import { TAG, scanned, sheet, whole } from './paragraphs';
import { getPlainText, hasChanged } from './runs';
import type { PdfTools } from './setTranslations';
import { findLongTexts, setTranslations } from './setTranslations';
import { isComplete } from './shortening';

const MAX_REQUEST_LENGTH = 3500;
const EXCERPT_LENGTH = 4000;
const CONTEXT_LENGTH = 300;
/** Labels and headings have no words to spare. */
const MIN_LONG_LENGTH = 80;
/** More can't be saved without losing something. */
const MIN_SHARE = 0.8;
/** Resolution scanned pages are read at. A PDF has 72 units per inch. */
const SCAN_SCALE = 200 / 72;
const PREVIEW_SCALE = 2;
/** The page keeps all previews until the PDF is finished. Many sharp ones would take too much memory. */
const LONG_PREVIEW_SCALE = 1.25;
const LONG = 30;
/**
 * Pixels of all the previews the page keeps until the PDF is finished, at most. It is what the longest document the plans
 * allow (100 pages, `maxPdfPages` in `lib/tiers.ts`) takes in A4 (595 × 842 points) at {@link LONG_PREVIEW_SCALE}:
 * 78 megapixels, 313 MB as RGBA. A4 documents keep their scale; pages of a larger format are drawn smaller instead.
 */
const MAX_PREVIEW_PIXELS = 100 * 595 * 842 * LONG_PREVIEW_SCALE ** 2;

/** The scale of the previews of pages of these sizes, in points, so that all of them stay within the budget. */
export const getPreviewScale = (sizes: [number, number][]) => {
    const area = sizes.reduce((sum, [width, height]) => sum + width * height, 0);
    const usual = sizes.length > LONG ? LONG_PREVIEW_SCALE : PREVIEW_SCALE;
    return area > 0 && Number.isFinite(area) ? Math.min(usual, Math.sqrt(MAX_PREVIEW_PIXELS / area)) : usual;
};

const shrink = (canvas: OffscreenCanvas, maxPixels: number) => {
    const scale = Math.sqrt(maxPixels / (canvas.width * canvas.height));
    if (!(scale < 1)) {
        return canvas;
    }
    const { canvas: small, context } = createCanvas(
        Math.max(1, Math.round(canvas.width * scale)),
        Math.max(1, Math.round(canvas.height * scale))
    );
    context.imageSmoothingQuality = 'high';
    context.drawImage(canvas, 0, 0, small.width, small.height);
    return small;
};
const MAX_SCANS_AT_ONCE = 3;
/**
 * A scan drawn larger than this, in pixels, is translated alone. An A4 page at 200 dpi is 3.9 megapixels; the largest
 * page drawn (`MAX_RENDER_PIXELS`, 16.8 megapixels) took 300 to 400 MiB while it was read and drawn on, so three at
 * once took about 1 GiB.
 */
const MAX_PIXELS_TO_SHARE = 4_000_000;
/** A translation written as long as its original is nearly done: translations are often longer. */
const MAX_SHARE = 0.95;
/** The mark on a paragraph grows in steps of this much at least. */
const SHARE_STEP = 0.05;
/** What a scanned page counts as in the progress: its text isn't known before. */
const SCAN_LENGTH = 2000;

export type { PdfTools };

export interface TranslatedPdf {
    bytes: Uint8Array<ArrayBuffer>;
    language: string;
    texts: string[][];
    hasChanged: boolean;
    /** The language made every page a picture, whose text can't be selected. */
    asPictures: boolean;
    /** What the reader can change in it afterwards. Nothing when no page has text set as text. */
    editing?: PdfEditing;
}

/** A part of a translated PDF that the reader can change: a paragraph, or a sentence that runs on over several */
export interface PdfPart {
    /** The page and the place of its first paragraph on it, as `page:index` */
    id: string;
    /** With the tags of its styles */
    source: string;
    target: string;
    /** Where its text is, on each page it is on, in the units of the page's size: to pick it on the page */
    places: { page: number; rect: Rect }[];
}

export interface PdfEditing {
    parts: () => PdfPart[];
    /**
     * The PDF made again from the original, with the parts changed that are given by id, and all the others as they
     * were. Nothing is asked for: the translations are placed again, in the fonts and room of the document.
     */
    rebuild: (changes: Record<string, string>) => Promise<TranslatedPdf>;
}

export interface PdfProgress {
    /** Width and height of each page. */
    onPages: (pages: [number, number][]) => void;
    /** How much of the text is translated, in characters. */
    onProgress: (done: number, total: number) => void;
    /** A translated page as a picture. While `isFinished` is false, more of it is still to come. */
    onPage: (page: number, picture: OffscreenCanvas, isFinished?: boolean) => void;
    /**
     * The paragraph of a page that is being translated now, and how much of its translation is written, from 0 to 1.
     * Nothing once the whole page is.
     */
    onParagraph: (page: number, place?: Rect, share?: number) => void;
}

const toCanvas = ({ pixels, width: w, height: h }: ReturnType<Document['render']>) => {
    const { canvas, context } = createCanvas(w, h);
    context.putImageData(new ImageData(pixels, w, h), 0, 0);
    return canvas;
};

interface OpenPdf {
    doc: Document;
    /** Pages whose text can be replaced. */
    sheets: Sheet[];
    /** Pages that are translated as pictures. */
    scans: Page[];
}

const readPdf = async (
    { pdfium, fonts }: PdfTools,
    data: Uint8Array<ArrayBuffer>,
    { asPictures = false, maxPages = Infinity, only }: { asPictures?: boolean; maxPages?: number; only?: Set<number> }
): Promise<OpenPdf> => {
    const doc = await Document.open(pdfium, data);
    if (doc.length > maxPages) {
        doc.close();
        throw new LayoutError('tooManyPages');
    }
    const sans = { kind: 'sans', bold: false, italic: false } as const;
    await fonts.prepare([sans]);
    const { known } = fonts.get(sans);
    const sheets: Sheet[] = [];
    const scans: Page[] = [];
    for (let number = 0; number < doc.length; number++) {
        if (only && !only.has(number)) {
            continue;
        }
        const page = doc.page(number);
        // When a text command can't be traced, the old text can't be taken out: treat the page as a picture.
        if (asPictures || scanned(page) || !page.traced) {
            scans.push(page);
        } else {
            sheets.push(sheet(page, (code) => known.has(code)));
            doc.release(number);
        }
    }
    return { doc, sheets, scans };
};

const toKey = (text: string) => getPlainText(text).toLowerCase();

/** Bookmarks are mostly the headings, which are translated already: the same words are used. The others are asked for. */
const translateBookmarks = async (doc: Document, sheets: Sheet[], requests: LayoutRequests) => {
    const bookmarks = readBookmarks(doc.file.catalog);
    if (!bookmarks.length) {
        return;
    }
    const known = new Map(
        sheets.flatMap(({ paras }) => paras).map(({ source, target }) => [toKey(source), getPlainText(target)])
    );
    const missing: Record<string, string> = {};
    bookmarks.forEach(({ title, set }, index) => {
        // The number can be a piece of its own on the page.
        const [, number, words] = /^([\d.]*\d\.?\s+)?(.*)$/s.exec(title.trim())!;
        const translation = known.get(toKey(title)) ?? known.get(toKey(words));
        if (translation === undefined) {
            missing[index] = title;
        } else {
            set(known.has(toKey(title)) ? translation : `${number ?? ''}${translation}`);
        }
    });
    const parts: Record<string, string>[] = [];
    let length = Infinity;
    for (const [index, title] of Object.entries(missing).filter(([, text]) => /\p{L}{2}/u.test(text))) {
        if (length + title.length > MAX_REQUEST_LENGTH) {
            parts.push({});
            length = 0;
        }
        parts[parts.length - 1][index] = title;
        length += title.length;
    }
    const answers = await Promise.all(parts.map((part) => requests.translateTexts(part, 'bookmarks')));
    answers.forEach(({ texts }) =>
        Object.entries(texts).forEach(([index, text]) => bookmarks[Number(index)]?.set(getPlainText(text)))
    );
};

/** Enough text to see what a language is written in. */
const SAMPLE_PARAGRAPHS = 3;
const SAMPLE_LENGTH = 600;

/**
 * Whether translations into a language the user named can be set as text. A few paragraphs are translated ahead to
 * see what the language is written in: its name alone doesn't tell.
 */
const canSetAsText = async (sheets: Sheet[], requests: LayoutRequests) => {
    const sample: Record<string, string> = {};
    let length = 0;
    for (const { source } of sheets.flatMap(({ paras }) => paras)) {
        const count = Object.keys(sample).length;
        if (count === SAMPLE_PARAGRAPHS || (count && length + source.length > SAMPLE_LENGTH)) {
            break;
        }
        if (/\p{L}{2}/u.test(getPlainText(source))) {
            sample[count] = source.slice(0, SAMPLE_LENGTH);
            length += source.length;
        }
    }
    if (!Object.keys(sample).length) {
        // Nothing to judge by: what the fonts can't show keeps its original text.
        return true;
    }
    const { texts } = await requests.translateTexts(sample, 'document');
    return canBeSetAsText(Object.values(texts).map(getPlainText).join(' '));
};

const readFor = async (
    tools: PdfTools,
    data: Uint8Array<ArrayBuffer>,
    target: string,
    maxPages: number,
    requests: LayoutRequests
): Promise<OpenPdf & { asPictures: boolean }> => {
    const asPictures = isSetAsPictures(target);
    const read = await readPdf(tools, data, { asPictures, maxPages });
    if (asPictures || !hasUnknownScript(target) || !read.sheets.length) {
        return { ...read, asPictures };
    }
    let isText: boolean;
    try {
        isText = await canSetAsText(read.sheets, requests);
    } catch (error) {
        read.doc.close();
        throw error;
    }
    if (isText) {
        return { ...read, asPictures: false };
    }
    read.doc.close();
    return { ...(await readPdf(tools, data, { asPictures: true, maxPages })), asPictures: true };
};

interface Translated {
    target: string;
    language: string;
    texts: string[][];
    sheets: Sheet[];
    flows: Map<Para, Flow>;
    flowTexts: Map<Flow, string>;
    scanPictures: Map<number, { jpeg: Uint8Array<ArrayBuffer>; width: number; height: number }>;
    bookmarkTitles: string[];
    hyphenate: Awaited<ReturnType<PdfTools['loadHyphenate']>>;
}

const createEditing = (tools: PdfTools, data: Uint8Array<ArrayBuffer>, translated: Translated): PdfEditing => {
    const { target, language, sheets, flows, flowTexts, scanPictures, bookmarkTitles, hyphenate } = translated;
    // A sentence that runs on is one part, under its first paragraph: its halves make no sense on their own.
    const starts = sheets.flatMap((own) =>
        own.paras.flatMap((paragraph, index) => {
            const flow = flows.get(paragraph);
            return !flow || flow.parts[0].paragraph === paragraph
                ? [{ id: `${own.page.number}:${index}`, sheet: own, paragraph, flow }]
                : [];
        })
    );
    const byId = new Map(starts.map((start) => [start.id, start]));
    const getTarget = ({ paragraph, flow }: (typeof starts)[number]) =>
        flow ? (flowTexts.get(flow) ?? flow.parts.map((part) => part.paragraph.target).join(' ')) : paragraph.target;
    return {
        parts: () =>
            starts
                .filter(({ paragraph, flow }) => /\p{L}/u.test(getPlainText(flow?.source ?? paragraph.source)))
                .map((start) => ({
                    id: start.id,
                    source: start.flow?.source ?? start.paragraph.source,
                    target: getTarget(start),
                    places: (start.flow?.parts ?? [{ sheet: start.sheet, paragraph: start.paragraph }]).map(
                        ({ sheet: own, paragraph }) => ({ page: own.page.number, rect: whole(paragraph) })
                    ),
                })),
        rebuild: async (changes) => {
            for (const [id, text] of Object.entries(changes)) {
                const start = byId.get(id);
                if (!start || !text.trim()) {
                    continue;
                }
                if (start.flow) {
                    setFlow(start.flow, text);
                    flowTexts.set(start.flow, text);
                } else {
                    start.paragraph.target = text;
                }
            }
            // From the original, as the previews are made: the translations are set again where the old text was.
            const read = await readPdf(tools, data, {});
            try {
                const sheetOf = new Map(sheets.map((own) => [own.page.number, own]));
                read.sheets.forEach(({ page, paras }) =>
                    paras.forEach((paragraph, index) => {
                        const kept = sheetOf.get(page.number)?.paras[index];
                        if (kept) {
                            Object.assign(paragraph, { target: kept.target, flow: kept.flow });
                        }
                    })
                );
                await setTranslations(tools, read.doc, read.sheets, { originals: read.doc.originals, hyphenate });
                for (const page of read.scans) {
                    const picture = scanPictures.get(page.number);
                    if (picture) {
                        read.doc.replaceWithPicture(page, picture.jpeg, picture.width, picture.height);
                    }
                }
                readBookmarks(read.doc.file.catalog).forEach(({ title, set }, index) => {
                    const translatedTitle = bookmarkTitles[index];
                    if (translatedTitle !== undefined && translatedTitle !== title) {
                        set(translatedTitle);
                    }
                });
                const texts = translated.texts.map((own, number) =>
                    sheetOf.has(number)
                        ? sheetOf.get(number)!.paras.map(({ target: text }) => text.replace(TAG, ''))
                        : own
                );
                return {
                    bytes: await read.doc.save(getPdfLanguageTag(target)),
                    language,
                    texts,
                    hasChanged: true,
                    asPictures: false,
                };
            } finally {
                read.doc.close();
            }
        },
    };
};

/** Only text leaves the device, and pictures of scanned pages. */
export const translatePdf = async (
    tools: PdfTools,
    data: Uint8Array<ArrayBuffer>,
    target: string,
    maxPages: number,
    requests: LayoutRequests,
    { onPages, onProgress, onPage, onParagraph }: Partial<PdfProgress> = {}
): Promise<TranslatedPdf> => {
    const { doc, sheets, scans, asPictures } = await readFor(tools, data, target, maxPages, requests);
    const hyphenate = sheets.length ? await tools.loadHyphenate(target) : undefined;
    try {
        const sizes = Array.from({ length: doc.length }, (_, number) => doc.size(number));
        onPages?.(sizes);
        const previewScale = getPreviewScale(sizes);
        /** A scanned page is shown no larger than the others are. */
        const toPreview = (number: number, canvas: OffscreenCanvas) =>
            shrink(canvas, sizes[number][0] * sizes[number][1] * previewScale ** 2);
        let language = '';
        const texts: string[][] = Array.from({ length: doc.length }, () => []);

        const flows = new Map<Para, Flow>();
        for (const flow of findFlows(sheets)) {
            flow.parts.forEach(({ paragraph }) => flows.set(paragraph, flow));
        }
        /** The whole translation of each sentence that runs on, before it is divided between its paragraphs */
        const flowTexts = new Map<Flow, string>();
        /** The translated pictures of scanned pages, to put back when the PDF is made again */
        const scanPictures = new Map<number, { jpeg: Uint8Array<ArrayBuffer>; width: number; height: number }>();
        const isFirst = (paragraph: Para) => (flows.get(paragraph)?.parts[0].paragraph ?? paragraph) === paragraph;

        const translatedParas = new Set<Para>();
        let finishedScans = 0;
        const getLength = (paras: Iterable<Para>) =>
            Array.from(paras).reduce((sum, { source }) => sum + source.length, 0);
        const total = getLength(sheets.flatMap(({ paras }) => paras)) + scans.length * SCAN_LENGTH;
        const tellProgress = () =>
            onProgress?.(getLength(translatedParas) + finishedScans * SCAN_LENGTH, Math.max(total, 1));

        // What has arrived is set in a copy of the document to show it. All pages that are waiting go together.
        const waiting = new Map<number, { sheet: Sheet; isFinished: boolean }>();
        let isShowing = false;
        let isOver = false;
        const showWaiting = async () => {
            while (waiting.size && !isOver) {
                const start = performance.now();
                const ready = new Map(waiting);
                waiting.clear();
                // Pages that share a sentence are set together: where it is divided depends on both.
                const needed = [...ready.values()].flatMap(({ sheet: own }) => [
                    own,
                    ...own.paras.flatMap((paragraph) => flows.get(paragraph)?.parts.map((part) => part.sheet) ?? []),
                ]);
                const sheetOf = new Map(needed.map((own) => [own.page.number, own]));
                const preview = await readPdf(tools, data, { only: new Set(sheetOf.keys()) });
                preview.sheets.forEach(({ page, paras }) =>
                    paras.forEach((paragraph, index) => {
                        const { target: translation, flow } = sheetOf.get(page.number)!.paras[index];
                        Object.assign(paragraph, { target: translation, flow });
                    })
                );
                await setTranslations(tools, preview.doc, preview.sheets, { originals: doc.originals, hyphenate });
                const viewer = new Viewer(tools.pdfium, await preview.doc.save(getPdfLanguageTag(target)));
                preview.doc.close();
                // Meanwhile, the document itself can be finished.
                for (const [number, { isFinished }] of isOver ? [] : ready) {
                    onPage?.(number, toCanvas(viewer.render(number, previewScale)), isFinished);
                    viewer.release(number);
                }
                viewer.close();
                // A pause of twice the time it took, so that previews don't hold up the rest
                const pause = Math.max(150, (performance.now() - start) * 2);
                await new Promise((resolve) => setTimeout(resolve, pause));
            }
        };
        const show = (own: Sheet, isFinished: boolean) => {
            waiting.set(own.page.number, { sheet: own, isFinished });
            if (onPage && !isShowing) {
                isShowing = true;
                showWaiting()
                    // A preview that fails is no reason to stop: the document itself is set below.
                    .catch(() => undefined)
                    .finally(() => {
                        isShowing = false;
                    });
            }
        };

        // A PDF of more than one request first gets its glossary, so that all pages say its terms the same way.
        let terms: Record<string, string> | undefined;
        const findTerms = async () => {
            const originals = sheets.flatMap(({ paras }) => paras.map(({ source }) => getPlainText(source)));
            if (originals.reduce((sum, text) => sum + text.length, 0) <= MAX_REQUEST_LENGTH) {
                return;
            }
            try {
                const glossary = await requests.findTerms(
                    findRecurringPhrases(originals),
                    originals.join('\n').slice(0, EXCERPT_LENGTH)
                );
                terms = glossary.terms;
                language ||= glossary.language;
            } catch {
                // Translated without one
            }
        };

        const getContext = (own: Sheet): TextContext => {
            const index = sheets.indexOf(own);
            const toText = (sheet?: Sheet) => sheet?.paras.map(({ source }) => getPlainText(source)).join('\n') ?? '';
            return {
                terms,
                before: toText(sheets[index - 1]).slice(-CONTEXT_LENGTH),
                after: toText(sheets[index + 1]).slice(0, CONTEXT_LENGTH),
            };
        };

        const shorten = async (own: Sheet) => {
            const long = [...(await findLongTexts(tools, own, { originals: doc.originals, hyphenate }))].filter(
                ([{ target: translation }]) => getPlainText(translation).length >= MIN_LONG_LENGTH
            );
            if (!long.length) {
                return;
            }
            onParagraph?.(own.page.number, whole(long[0][0]));
            const shorter = await requests.shortenTexts(
                Object.fromEntries(
                    long.map(([{ source, target: translation }, share], index) => [
                        index,
                        {
                            original: source,
                            translation,
                            wordsToSave: Math.ceil(
                                getPlainText(translation).split(' ').length * (1 - Math.max(share, MIN_SHARE))
                            ),
                        },
                    ])
                )
            );
            long.forEach(([paragraph, share], index) => {
                const text = shorter[index];
                if (text && isComplete(text, paragraph.target, share)) {
                    paragraph.target = text;
                }
            });
        };

        const requestsOf = new Map<Sheet, Promise<unknown>>();
        const translateSheet = async (own: Sheet) => {
            const { paras, page } = own;
            let told: { paragraph?: Para; share: number } = { share: 0 };
            const tellParagraph = (writing?: TextWriting) => {
                const next = paras.find((paragraph) => !translatedParas.has(paragraph));
                if (!next) {
                    return;
                }
                // How much of its translation is there, as far as the length of its original tells
                const { source } = flows.get(next) ?? next;
                const isWritten = writing !== undefined && paras[Number(writing.id)] === next;
                const share = isWritten ? Math.min(MAX_SHARE, writing.written / Math.max(1, source.length)) : 0;
                if (next !== told.paragraph || share >= told.share + SHARE_STEP) {
                    told = { paragraph: next, share };
                    onParagraph?.(page.number, whole(next), share);
                }
            };
            tellParagraph();
            const parts: Record<string, string>[] = [];
            let length = Infinity;
            paras.forEach((paragraph, index) => {
                if (!isFirst(paragraph)) {
                    return;
                }
                const { source } = flows.get(paragraph) ?? paragraph;
                if (length + source.length > MAX_REQUEST_LENGTH) {
                    parts.push({});
                    length = 0;
                }
                parts[parts.length - 1][index] = source;
                length += source.length;
            });
            const ownRequests = Promise.all(
                parts.map(async (part) => {
                    const setTargets = (all: Record<string, string>) => {
                        for (const [index, text] of Object.entries(all)) {
                            const paragraph = paras[Number(index)];
                            const flow = flows.get(paragraph);
                            if (flow && text.trim()) {
                                setFlow(flow, text);
                                flowTexts.set(flow, text);
                                flow.parts.forEach((part) => translatedParas.add(part.paragraph));
                            } else if (paragraph && text.trim()) {
                                paragraph.target = text;
                                translatedParas.add(paragraph);
                            }
                        }
                        tellProgress();
                    };
                    const answer = await requests.translateTexts(
                        part,
                        'document',
                        getContext(own),
                        (arrived, writing) => {
                            if (Object.keys(arrived).length) {
                                setTargets(arrived);
                                tellParagraph(writing);
                                show(own, false);
                            } else {
                                tellParagraph(writing);
                            }
                        }
                    );
                    language ||= answer.language;
                    setTargets(answer.texts);
                })
            );
            requestsOf.set(own, ownRequests);
            await ownRequests;
            // The rest of a sentence comes with the page it starts on.
            const earlier = paras.filter((paragraph) => !isFirst(paragraph));
            await Promise.all(earlier.map((paragraph) => requestsOf.get(flows.get(paragraph)!.parts[0].sheet)));
            // Better a shorter text than smaller letters. Without one, the page is complete too.
            await shorten(own).catch(() => undefined);
            texts[page.number] = paras.map((paragraph) => paragraph.target.replace(TAG, ''));
            onParagraph?.(page.number);
            show(own, true);
        };

        let hasNewScan = false;
        const translateScan = async (page: Page) => {
            const picture = toCanvas(doc.render(page.number, SCAN_SCALE, false));
            doc.release(page.number);
            const translated = await translateImage(picture, target, requests, {
                onPreview: (canvas) => onPage?.(page.number, toPreview(page.number, canvas), false),
            });
            language ||= translated.language;
            texts[page.number] = translated.texts;
            const { canvas } = translated;
            if (translated.hasChanged) {
                hasNewScan = true;
                const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.9 });
                const jpeg = new Uint8Array(await blob.arrayBuffer());
                scanPictures.set(page.number, { jpeg, width: canvas.width, height: canvas.height });
                doc.replaceWithPicture(page, jpeg, canvas.width, canvas.height);
            }
            finishedScans++;
            tellProgress();
            onPage?.(page.number, toPreview(page.number, canvas));
        };
        const translateScans = async () => {
            const left = [...scans];
            const next = async (): Promise<void> => {
                const page = left.shift();
                if (page) {
                    await translateScan(page);
                    await next();
                }
            };
            // Each is a large picture: only a few at a time, and one at a time when they are larger than a page.
            const isLarge = scans.some(({ width, height }) => {
                const scale = getRenderScale(width, height, SCAN_SCALE);
                return width * height * scale * scale > MAX_PIXELS_TO_SHARE;
            });
            await Promise.all(Array.from({ length: isLarge ? 1 : MAX_SCANS_AT_ONCE }, next));
        };

        try {
            await findTerms();
            await Promise.all([...sheets.map(translateSheet), translateScans()]);
            // The last pages are shown in the meantime.
            await translateBookmarks(doc, sheets, requests);
        } finally {
            isOver = true;
        }
        await setTranslations(tools, doc, sheets, { originals: doc.originals, hyphenate });
        const isNew = hasNewScan || sheets.some(({ paras }) => paras.some(hasChanged));
        const bookmarkTitles = readBookmarks(doc.file.catalog).map(({ title }) => title);
        return {
            bytes: isNew ? await doc.save(getPdfLanguageTag(target)) : data,
            language,
            texts,
            hasChanged: isNew,
            asPictures,
            editing: sheets.length
                ? createEditing(tools, data, {
                      target,
                      language,
                      texts,
                      sheets,
                      flows,
                      flowTexts,
                      scanPictures,
                      bookmarkTitles,
                      hyphenate,
                  })
                : undefined,
        };
    } finally {
        doc.close();
    }
};
