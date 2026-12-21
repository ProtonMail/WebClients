import { LayoutError } from '../errors';
import { getDrawnLanguage } from '../languages';
import type { GroupedLines, LayoutRequests } from '../requests';
import type { Block } from './blocks';
import { agree, createBlock, cutOut, getBlockFace, getRoom, makeVisible, measure, settle, straighten } from './blocks';
import { createCanvas } from './canvas';
import { findText } from './detector';
import { chooseSizes, drawBlock } from './draw';
import { getFace, isRightToLeft } from './face';
import { MAX_IMAGE_LINES, MAX_LINES, MAX_SIDE, SHEET_SIZES, TRANSLATE_ROUNDS } from './limits';
import type { Turn } from './orientation';
import { chooseTurn, getOtherTurn, isSideways, turnCanvas, turnQuadBack, turnRectBack } from './orientation';
import type { Rgb } from './pixels';
import { erase, getMedianColor, parseColor } from './pixels';
import type { Line, Quad } from './quads';
import {
    NUMBER,
    areApart,
    areListed,
    getAngle,
    getBounds,
    getClusters,
    getHeight,
    getLocalBounds,
    joinRows,
    mapQuad,
    median,
} from './quads';
import { BULLET, fitsBox, hasDenseScript, isTranslationOf, keepOwnWords, normalize, stripEmphasis } from './text';

const JPEG_QUALITY = 0.88;

const SHEET_WIDTH = 1500;
const ROW = 44;
const ROW_GAP = 12;
const TAG_WIDTH = 56;
const TAG_COLOR = '#ff00c8';
/**
 * How long lines that came without a translation wait for others before they are sent, in milliseconds: a few
 * requests while the answer arrives, rather than one for each line.
 */
const ON_THEIR_OWN_WAIT = 1000;

export interface TranslatedImage {
    canvas: OffscreenCanvas;
    language: string;
    texts: string[];
    hasChanged: boolean;
    editing?: ImageEditing;
}

export interface ImagePart {
    id: string;
    source: string;
    target: string;
    /** The box its lines lie in, as shares of the image's width and height: to pick it on the image */
    rect: { x0: number; y0: number; x1: number; y1: number };
}

export interface ImageEditing {
    parts: () => ImagePart[];
    rebuild: (changes: Record<string, string>) => Omit<TranslatedImage, 'editing'>;
}

export type ImageStage = 'reading' | 'translating';

export interface ImageProgress {
    onLines: (quads: Quad[], size: { width: number; height: number }) => void;
    onProgress: (stage: ImageStage, done: number, total: number) => void;
    onPreview: (canvas: OffscreenCanvas, openLines: Quad[]) => void;
}

const toBase64 = async (canvas: OffscreenCanvas) => {
    const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: JPEG_QUALITY });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let binary = '';
    for (let i = 0; i < bytes.length; i += 0x8000) {
        binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    }
    return btoa(binary);
};

const copy = (
    image: CanvasImageSource & { width: number; height: number },
    scale: number,
    area = { x: 0, y: 0, width: image.width, height: image.height }
) => {
    const { canvas, context: ctx } = createCanvas(
        Math.max(1, Math.round(area.width * scale)),
        Math.max(1, Math.round(area.height * scale))
    );
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image, area.x, area.y, area.width, area.height, 0, 0, canvas.width, canvas.height);
    return canvas;
};

/**
 * The lines cut out and set side by side, each after a tag with its number. The model matches text and place far more
 * reliably this way than from coordinates.
 */
const drawSheet = (image: OffscreenCanvas, lines: [number, Line][]) => {
    const pieces: { id: number; piece: OffscreenCanvas; x: number; row: number; width: number }[] = [];
    const textStart = TAG_WIDTH + 6;
    let [x, row] = [0, 0];
    for (const [id, line] of lines) {
        const { canvas: piece } = cutOut(image, line.quad, ROW);
        const width = Math.min(piece.width, SHEET_WIDTH - textStart);
        if (x + textStart + width > SHEET_WIDTH) {
            x = 0;
            row++;
        }
        pieces.push({ id, piece, x, row, width });
        x += textStart + width + 24;
    }
    const { canvas: sheet, context: ctx } = createCanvas(SHEET_WIDTH, (row + 1) * (ROW + ROW_GAP) - ROW_GAP);
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, sheet.width, sheet.height);
    getFace({ bold: true, serif: false, italic: false }, 'en').apply(ctx, 26);
    ctx.textAlign = 'center';
    for (const { id, piece, x: left, row: index, width } of pieces) {
        const top = index * (ROW + ROW_GAP);
        ctx.fillStyle = TAG_COLOR;
        ctx.fillRect(left, top, TAG_WIDTH, ROW);
        ctx.fillStyle = '#fff';
        ctx.fillText(String(id), left + TAG_WIDTH / 2, top + 31);
        const height = (ROW * width) / piece.width;
        ctx.drawImage(piece, left + textStart, top, width, height);
    }
    return toBase64(sheet);
};

interface ReadLines {
    lines: Line[];
    later: Promise<Line[]>;
}

/**
 * Reading stays apart from translating: asked for both at once, the model sometimes gives the translation as the
 * original text.
 *
 * A line that has to be read again holds up the others only when it is part of a paragraph, which is translated
 * as a whole. One that is alone, apart from the lines around it, is left to come later.
 */
const readLines = async (
    image: OffscreenCanvas,
    quads: Quad[],
    requests: LayoutRequests,
    onRead: (count: number) => void
): Promise<ReadLines> => {
    const lines = quads.map((quad): Line => ({ text: '', quad, size: 0, hasBullet: false }));
    const clusters = getClusters(lines);
    const alone = new Set(clusters.filter((cluster) => cluster.length === 1).flat());
    const todo = new Map(clusters.flat().entries());
    const face = getFace({ bold: false, serif: false, italic: false }, 'en');
    const inOrder = [...todo.values()];

    const readSheet = async (part: [number, Line][], isLast: boolean) => {
        const ids = part.map(([id]) => id);
        const own = new Map(part);
        const read = new Map<number, string>();
        for (const { id, text } of await requests.readSheet(await drawSheet(image, part), ids)) {
            if (own.has(id)) {
                read.set(id, stripEmphasis(text.replace(/\s+/g, ' ').trim()));
            }
        }
        const isOdd = (id: number) => !fitsBox(own.get(id)!, read.get(id)!, (text) => face.getLength(text));
        const odd = new Set([...read.keys()].filter(isOdd));
        if (!isLast && odd.size + part.length - read.size > 1) {
            // The numbers have probably slipped: read the whole sheet again, in smaller ones.
            return;
        }
        for (const [id, text] of read) {
            if (odd.has(id) && !isLast) {
                continue;
            }
            const line = own.get(id)!;
            line.hasBullet = BULLET.test(text);
            line.text = odd.has(id) ? '' : text.replace(BULLET, '');
            todo.delete(id);
        }
        onRead(quads.length - todo.size);
    };

    const readRound = async (size: number) => {
        const left = [...todo];
        const sheets = Array.from({ length: Math.ceil(left.length / size) }, (_, i) =>
            left.slice(i * size, (i + 1) * size)
        );
        if (!sheets.length) {
            return;
        }
        await Promise.all(sheets.map((sheet) => readSheet(sheet, size === SHEET_SIZES[SHEET_SIZES.length - 1])));
    };
    const readAgain = async () => {
        for (const size of SHEET_SIZES.slice(1)) {
            await readRound(size);
        }
    };
    const getRead = () => inOrder.filter((line) => line.text);

    await readRound(SHEET_SIZES[0]);
    const unread = [...todo.values()];
    if (unread.some((line) => !alone.has(line))) {
        await readAgain();
        return { lines: getRead(), later: Promise.resolve([]) };
    }
    const read = getRead();
    return { lines: read, later: readAgain().then(() => unread.filter((line) => line.text)) };
};

const getSourceText = (block: Block) => block.lines.map((line) => line.text).join(' ');

/**
 * The model sometimes gives each line of a paragraph as a text of its own. Lines below each other that fill a common
 * column, with sentences running on from one to the next, become one text again.
 */
const joinParagraphs = (blocks: Block[], onTheirOwn: Set<Block>): Block[] => {
    const angle = median(blocks.flatMap((block) => block.lines.map((line) => getAngle(line.quad))));
    // Lines translated on their own were kept apart on purpose, as items of a list or texts apart from each other.
    const single = blocks
        .flatMap((block) =>
            block.lines.length === 1 && block.translation && !block.lines[0].hasBullet && !onTheirOwn.has(block)
                ? [{ block, box: getLocalBounds(block.lines[0], angle), text: block.lines[0].text }]
                : []
        )
        .sort((a, b) => a.box.y0 - b.box.y0);
    const runs: (typeof single)[] = [];
    for (const line of single) {
        const { x0, y0, y1 } = line.box;
        const run = runs.find((lines) => {
            const above = lines[lines.length - 1];
            const lineHeight = Math.min(y1 - y0, above.box.y1 - above.box.y0);
            return (
                Math.abs(above.box.x0 - x0) < lineHeight * 0.4 &&
                y0 - above.box.y1 < lineHeight * 0.9 &&
                y0 > above.box.y0 + lineHeight * 0.5 &&
                Math.max(y1 - y0, above.box.y1 - above.box.y0) < lineHeight * 1.3 &&
                above.block.bold === line.block.bold
            );
        });
        if (run) {
            run.push(line);
        } else {
            runs.push([line]);
        }
    }

    const joined = new Map<Block, Block | undefined>();
    for (const run of runs) {
        const column = Math.max(...run.map(({ box }) => box.x1 - box.x0));
        const isFull = run.slice(0, -1).every(({ box }) => box.x1 - box.x0 > column * 0.75);
        const runningOn = run.slice(1).filter(({ text }) => /^\p{Ll}/u.test(text)).length;
        if (run.length >= 3 && isFull && runningOn >= (run.length - 1) * 0.4) {
            joined.set(run[0].block, {
                ...run[0].block,
                translation: run.map(({ block }) => block.translation).join(' '),
                lines: run.flatMap(({ block }) => block.lines),
            });
            run.slice(1).forEach(({ block }) => joined.set(block, undefined));
        }
    }
    return blocks.flatMap((block) => (joined.has(block) ? (joined.get(block) ?? []) : block));
};

const translateLines = async (
    image: OffscreenCanvas,
    all: Line[],
    later: Promise<Line[]>,
    requests: LayoutRequests,
    onBlocks: (blocks: Block[]) => void
) => {
    const onTheirOwn = new Set<Block>();
    const waiting: Block[] = [];
    const sent: Promise<void>[] = [];
    let timer: ReturnType<typeof setTimeout> | undefined;
    const send = () => {
        clearTimeout(timer);
        timer = undefined;
        const batch = waiting.splice(0);
        if (!batch.length) {
            return;
        }
        batch.forEach((block) => onTheirOwn.add(block));
        const texts = Object.fromEntries(batch.map((block, i) => [i, getSourceText(block)]));
        const request = requests.translateTexts(texts, 'labels').then((translated) => {
            batch.forEach((block, i) => {
                block.translation = translated.texts[i] ?? texts[i];
            });
            // Drawn again with them.
            onBlocks([]);
        });
        // Its failure is thrown where all of them are waited for.
        request.catch(() => undefined);
        sent.push(request);
    };
    const sendOnTheirOwn = (blocks: Block[]) => {
        waiting.push(...blocks.filter((block) => !block.translation));
        if (waiting.length && !timer) {
            timer = setTimeout(send, ON_THEIR_OWN_WAIT);
        }
    };

    const laterBlocks = later.then((lines) => {
        const blocks = lines
            .filter((line) => !NUMBER.test(line.text))
            .map((line) => createBlock({ lines: [line], translation: '' }));
        if (blocks.length) {
            onBlocks(blocks);
            sendOnTheirOwn(blocks);
        }
        return blocks;
    });
    laterBlocks.catch(() => undefined);

    const parts: Line[][] = [[]];
    for (const cluster of getClusters(all.filter((line) => !NUMBER.test(line.text)))) {
        const last = parts[parts.length - 1];
        if (last.length && last.length + cluster.length > MAX_LINES) {
            parts.push([...cluster]);
        } else {
            last.push(...cluster);
        }
    }

    const translatePart = async (lines: Line[]) => {
        let area = { x: 0, y: 0, width: image.width, height: image.height };
        if (parts.length > 1) {
            const { x0, y0, x1, y1 } = getBounds(lines.flatMap((line) => line.quad));
            const [x, y] = [Math.max(0, Math.floor(x0 - 60)), Math.max(0, Math.floor(y0 - 60))];
            area = { x, y, width: Math.min(image.width, x1 + 60) - x, height: Math.min(image.height, y1 + 60) - y };
        }
        const scale = Math.min(1, 1600 / Math.max(area.width, area.height));
        const picture = await toBase64(copy(image, scale, area));
        const todo = new Map(lines.entries());
        const blocks: Block[] = [];
        let language = '';
        const add = (block: Block) => blocks.push(block);
        const addGroup = (group: GroupedLines) => {
            const ids = [...new Set(group.lines)].filter((id) => todo.has(id));
            const translation = stripEmphasis(group.translation.trim());
            if (!ids.length || !translation) {
                return;
            }
            const own = joinRows(ids.map((id) => todo.get(id)!));
            ids.forEach((id) => todo.delete(id));
            const { bold, serif, italic, align } = group;
            const look = { bold, serif, italic, said: parseColor(group.color) };
            const source = own.map((line) => line.text).join(' ');
            const isList =
                own.slice(1).some((line) => line.hasBullet) ||
                (own.length > 1 && (areListed(own, all) || (translation.includes(' / ') && !source.includes(' / '))));
            if (isList || areApart(own)) {
                // Each is drawn in its own place, and translated on its own below.
                own.forEach((line, i) =>
                    add(createBlock({ lines: [line], translation: '', ...look, align: i ? 'right' : 'left' }))
                );
                return;
            }
            const text = isTranslationOf(translation, group.startsWith, source)
                ? keepOwnWords(translation, source)
                : '';
            own[0].hasBullet ||= BULLET.test(text);
            add(createBlock({ lines: own, translation: text.replace(BULLET, ''), ...look, align }));
        };
        const addGroups = (groups: GroupedLines[]) => {
            const before = blocks.length;
            // Groups that came in while the answer was arriving are skipped: their lines are no longer to do.
            groups.forEach(addGroup);
            if (blocks.length > before) {
                onBlocks(blocks.slice(before));
                sendOnTheirOwn(blocks.slice(before));
            }
        };

        for (let round = 0; round < TRANSLATE_ROUNDS && todo.size; round++) {
            const answer = await requests.translateLines(
                picture,
                [...todo].map(([id, { text, quad }]) => {
                    const { x0, y0, x1, y1 } = getBounds(quad);
                    const toPicture = (value: number) => Math.round(value * scale);
                    return {
                        id,
                        text,
                        x: toPicture(x0 - area.x),
                        y: toPicture(y0 - area.y),
                        width: toPicture(x1 - x0),
                        height: toPicture(y1 - y0),
                    };
                }),
                addGroups
            );
            language ||= answer.language;
            addGroups(answer.blocks);
        }
        return { blocks: joinParagraphs(blocks, onTheirOwn), language };
    };

    const answers = await Promise.all(parts.flatMap((part) => (part.length ? [translatePart(part)] : [])));
    const blocks = [...answers.flatMap((answer) => answer.blocks), ...(await laterBlocks)];
    send();
    await Promise.all(sent);

    // The same translation for two different texts, among those the model gave: one of them is the neighbour's.
    const getSource = (block: Block) => normalize(block.lines.map((line) => line.text).join(' '));
    const given = blocks.filter((block) => !onTheirOwn.has(block));
    const sources = new Map<string, Set<string>>();
    for (const block of given) {
        const key = normalize(block.translation);
        sources.set(key, (sources.get(key) ?? new Set()).add(getSource(block)));
    }
    const missing = blocks.filter(
        (block) => !block.translation || (!onTheirOwn.has(block) && sources.get(normalize(block.translation))!.size > 1)
    );
    if (missing.length) {
        const texts = Object.fromEntries(
            missing.map((block, i) => [i, block.lines.map((line) => line.text).join(' ')])
        );
        const translated = await requests.translateTexts(texts, 'labels');
        missing.forEach((block, i) => {
            block.translation = translated.texts[i] ?? texts[i];
        });
    }
    return { blocks, language: answers.find((answer) => answer.language)?.language ?? '' };
};

/** A block that stays as it is. Others must not grow over it. */
const keep = (line: Line) => createBlock({ lines: [line], translation: line.text });

export const getImageParts = (
    all: Block[],
    isTranslated: Set<Block>,
    { width, height }: { width: number; height: number }
): ImagePart[] =>
    all.flatMap((block, index) => {
        if (!isTranslated.has(block) || !block.translation || !/\p{L}/u.test(getSourceText(block))) {
            return [];
        }
        const points = block.lines.flatMap((line) => line.quad);
        const xs = points.map(([x]) => x);
        const ys = points.map(([, y]) => y);
        const rect = {
            x0: Math.min(...xs) / width,
            y0: Math.min(...ys) / height,
            x1: Math.max(...xs) / width,
            y1: Math.max(...ys) / height,
        };
        return [{ id: String(index), source: getSourceText(block), target: block.translation, rect }];
    });

export const changeBlocks = (all: Block[], isTranslated: Set<Block>, changes: Record<string, string>) => {
    for (const [id, text] of Object.entries(changes)) {
        const block = all[Number(id)];
        if (block && isTranslated.has(block) && text.trim()) {
            block.translation = text;
        }
    }
};

const redraw = (image: OffscreenCanvas, all: Block[], language: string, target: string, enlarged: number) => {
    const canvas = copy(image, 1);
    // Measuring changes the blocks, and a preview must not leave traces in them.
    const blocks = all.map((block) => ({
        ...block,
        translation: block.translation || getSourceText(block),
        lines: block.lines.map((line) => ({ ...line })),
    }));
    const drawn = getDrawnLanguage(
        target,
        all.flatMap((block) => block.translation || [])
    );
    // Unchanged text keeps its original lettering, and so does lettering the model gave back in the original script.
    const isDense = ['ja', 'ko', 'zh-Hans', 'zh-Hant'].includes(drawn);
    const changed = blocks.filter(
        (block) =>
            normalize(block.translation) !== normalize(getSourceText(block)) &&
            (isDense || !hasDenseScript(block.translation))
    );
    if (!changed.length) {
        return { canvas, hasChanged: false };
    }

    for (const block of blocks) {
        const face = getBlockFace(block, language);
        block.lines.forEach((line) => settle(image, line, face, block));
        measure(block);
    }
    straighten(blocks);
    if (isRightToLeft(drawn)) {
        // Single lines stay where they are, beside their icon or bullet.
        for (const block of changed) {
            if (block.lines.length > 1 && block.align === 'left') {
                block.align = 'right';
            }
        }
    }

    const ctx = canvas.getContext('2d')!;
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const changedLines = changed.flatMap((block) =>
        block.lines.map((line) => ({ cover: line.cover!, said: block.said }))
    );
    const isChanged = new Set(changed);
    const kept = blocks
        .filter((block) => !isChanged.has(block))
        .flatMap((block) => block.lines.map(({ quad }) => quad));
    const erased = erase(pixels, changedLines, kept, enlarged);
    let at = 0;
    for (const block of changed) {
        const own = erased.slice(at, (at += block.lines.length));
        block.color = getMedianColor(own.flatMap(({ color }): Rgb => color));
        block.room = own.every(({ isPlain }) => isPlain) ? getRoom(block, blocks, pixels) : { left: 0, right: 0 };
    }
    agree(changed);
    changed.forEach((block) => makeVisible(block, pixels));
    chooseSizes(changed, drawn);
    ctx.putImageData(pixels, 0, 0);
    changed.forEach((block) => drawBlock(ctx, block, drawn));
    return { canvas, hasChanged: true };
};

const translateUpright = async (
    upright: OffscreenCanvas,
    found: Quad[],
    target: string,
    requests: LayoutRequests,
    { onLines, onProgress, onPreview }: Partial<ImageProgress>
): Promise<TranslatedImage> => {
    let image = upright;
    let quads = found;
    let enlarged = 1;
    if (quads.length && median(quads.map(getHeight)) < 16 && image.width * image.height < 5e6) {
        // Small print: the result is drawn at twice the size, to be readable.
        enlarged = 2;
        image = copy(image, enlarged);
        quads = quads.map((quad) => mapQuad(quad, ([x, y]) => [x * 2, y * 2]));
    }
    if (quads.length > MAX_IMAGE_LINES) {
        throw new LayoutError('tooMuchText');
    }
    onLines?.(quads, image);

    const read = await readLines(image, quads, requests, (count) => onProgress?.('reading', count, quads.length));
    const lines = [...read.lines];
    let { later } = read;
    if (!lines.some((line) => /\p{L}/u.test(line.text))) {
        // Perhaps in the lines that are read again.
        lines.push(...(await later));
        later = Promise.resolve([]);
        if (!lines.some((line) => /\p{L}/u.test(line.text))) {
            return { canvas: image, language: '', texts: [], hasChanged: false };
        }
    }

    const getOpenLines = (blocks: Block[]) => {
        // Lines that were joined share their outer corners with the new one.
        const corners = new Set(blocks.flatMap((block) => block.lines.flatMap((line) => line.quad)));
        return lines.filter((line) => !line.quad.some((corner) => corners.has(corner)));
    };
    const addKept = (blocks: Block[]) => [...blocks, ...getOpenLines(blocks).map(keep)];

    // Each preview is followed by a pause of twice the time it took, so that they don't hold up the rest.
    const arrived: Block[] = [];
    const countToTranslate = (all: Line[]) => all.filter((line) => !NUMBER.test(line.text)).length;
    let total = countToTranslate(lines);
    later = later.then((late) => {
        lines.push(...late);
        total += countToTranslate(late);
        return late;
    });
    let timer: ReturnType<typeof setTimeout> | undefined;
    let pause = 0;
    const handleBlocks = (blocks: Block[]) => {
        arrived.push(...blocks);
        onProgress?.(
            'translating',
            Math.min(
                arrived.reduce((sum, block) => sum + block.lines.length, 0),
                total
            ),
            total
        );
        if (onPreview) {
            timer ??= setTimeout(() => {
                timer = undefined;
                const start = performance.now();
                const openLines = getOpenLines(arrived).filter((line) => !NUMBER.test(line.text));
                onPreview(
                    redraw(image, addKept(arrived), '', target, enlarged).canvas,
                    openLines.map(({ quad }) => quad)
                );
                pause = Math.max(250, (performance.now() - start) * 2);
            }, pause);
        }
    };
    onProgress?.('translating', 0, total);
    let translated: Awaited<ReturnType<typeof translateLines>>;
    try {
        translated = await translateLines(image, [...lines], later, requests, handleBlocks);
    } finally {
        clearTimeout(timer);
    }

    const { language } = translated;
    const all = addKept(translated.blocks);
    const places = new Map(all.map((block) => [block.lines[0].quad[0], block]));
    const getTexts = () =>
        getClusters(lines)
            .flat()
            .flatMap((line) => places.get(line.quad[0])?.translation ?? []);
    const isTranslated = new Set(translated.blocks);
    const editing: ImageEditing | undefined = getImageParts(all, isTranslated, image).length
        ? {
              parts: () => getImageParts(all, isTranslated, image),
              rebuild: (changes) => {
                  changeBlocks(all, isTranslated, changes);
                  return { ...redraw(image, all, language, target, enlarged), language, texts: getTexts() };
              },
          }
        : undefined;
    return { ...redraw(image, all, language, target, enlarged), language, texts: getTexts(), editing };
};

const turnProgressBack = (progress: Partial<ImageProgress>, turn: Turn): Partial<ImageProgress> => ({
    onProgress: progress.onProgress,
    onLines:
        progress.onLines &&
        ((quads, size) =>
            progress.onLines?.(
                quads.map((quad) => turnQuadBack(quad, turn, size)),
                { width: size.height, height: size.width }
            )),
    onPreview:
        progress.onPreview &&
        ((canvas, openLines) =>
            progress.onPreview?.(
                turnCanvas(canvas, getOtherTurn(turn)),
                openLines.map((quad) => turnQuadBack(quad, turn, canvas))
            )),
});

const turnBack = (translated: TranslatedImage, turn: Turn): TranslatedImage => {
    const back = getOtherTurn(turn);
    const { editing } = translated;

    return {
        ...translated,
        canvas: turnCanvas(translated.canvas, back),
        editing: editing && {
            parts: () => editing.parts().map((part) => ({ ...part, rect: turnRectBack(part.rect, turn) })),
            rebuild: (changes) => {
                const rebuilt = editing.rebuild(changes);

                return { ...rebuilt, canvas: turnCanvas(rebuilt.canvas, back) };
            },
        },
    };
};

/**
 * A small text detector finds where the lines are; the model reads, groups and translates them. The model can't do the
 * detector's job: the positions it gives are off by up to several lines, differently each time.
 *
 * Neither reads lines that run up or down, so an image lying on its side is translated turned upright, then turned back.
 */
export const translateImage = async (
    source: CanvasImageSource & { width: number; height: number },
    target: string,
    requests: LayoutRequests,
    progress: Partial<ImageProgress> = {}
): Promise<TranslatedImage> => {
    const image = copy(source, Math.min(1, MAX_SIDE / Math.max(source.width, source.height)));
    const { across, upright } = await findText(image);

    if (!isSideways(across, upright)) {
        return translateUpright(image, across, target, requests, progress);
    }

    const ctx = image.getContext('2d', { willReadFrequently: true });
    const pixels = ctx?.getImageData(0, 0, image.width, image.height);

    const translateTurned = async (turn: Turn) => {
        const turned = turnCanvas(image, turn);
        const found = await findText(turned);

        return turnBack(
            await translateUpright(turned, found.across, target, requests, turnProgressBack(progress, turn)),
            turn
        );
    };

    const first: Turn = pixels ? chooseTurn(pixels, upright) : 1;
    const translated = await translateTurned(first);

    // Nothing read: perhaps the image lies the other way
    return translated.texts.length ? translated : translateTurned(getOtherTurn(first));
};
