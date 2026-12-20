import type { Document, Font } from './document';
import type { PlacedText } from './fitting';
import { chooseSettings, fillUp, getShare, placeText, runThrough } from './fitting';
import type { CutFont, Fonts } from './fonts';
import type { Rect } from './geometry';
import { contains, rect, width } from './geometry';
import type { Hyphenate } from './hyphenation';
import { getDots } from './leaders';
import { moveLink } from './links';
import type { Originals } from './originals';
import type { Para, Sheet, Style } from './paragraphs';
import { describe, fontsOf, leaderStyle, opsOf, para, whole } from './paragraphs';
import type { Pdfium } from './pdfium';
import { getRuns, hasChanged } from './runs';
import type { Face, Run } from './typeset';
import { DENSITIES, Writer, atoms, measureRows, toMeasure } from './typeset';

export interface PdfTools {
    pdfium: Pdfium;
    fonts: Fonts;
    cutFont: CutFont;
    /** Returns nothing for languages whose words are never divided. */
    loadHyphenate: (language: string) => Promise<Hyphenate | undefined>;
}

/**
 * A font for each text: the one it had, if that has enough letters for all that is set in it. Otherwise another one of the
 * document that looks similar, as headings often use few letters of the same family. The bundled fonts come last.
 */
const chooseFaces = (fonts: Fonts, originals: Originals, changed: Para[]) => {
    const texts = new Map<Font, { style: Style; all: string[] }>();
    for (const paragraph of changed) {
        const own = fontsOf(paragraph);
        for (const [text, style] of getRuns(paragraph)) {
            const font = own.get(style);
            if (font) {
                const had = texts.get(font) ?? { style, all: [] };
                had.all.push(text);
                texts.set(font, had);
            }
        }
    }
    const faces = new Map<Font, Face>();
    texts.forEach(({ style, all }, font) => faces.set(font, originals.choose(font, all, fonts.get(style))));
    // Text that stays has all of its letters.
    return (font: Font | undefined, style: Style): Face =>
        (font && (faces.get(font) ?? originals.get(font, fonts.get(style)))) ?? fonts.get(style);
};

const hasDividedWords = ({ segs }: Para) => segs.slice(0, -1).some(({ text }) => /\p{L}-$/u.test(text.trim()));

/** Labels and headings keep their words whole. */
const canDivideWords = ({ segs, source, base }: Para) =>
    segs.length > 1 ? !base.bold || source.length > 120 : source.length > 60;

interface Means {
    originals: Originals;
    hyphenate?: Hyphenate;
}

const placeTranslations = async (fonts: Fonts, sheets: Sheet[], { originals, hyphenate }: Means) => {
    const getAllRuns = (sheet: Sheet) => [
        ...sheet.paras.filter(hasChanged).flatMap(getRuns),
        ...sheet.segs.flatMap((segment) => {
            const own = para([segment]);
            describe(own);
            const { leader } = segment;
            return [...getRuns(own), ...(leader ? [[leader.char, leaderStyle(leader)] satisfies Run] : [])];
        }),
    ];
    await fonts.prepare(
        sheets
            .filter(({ paras }) => paras.some(hasChanged))
            .flatMap(getAllRuns)
            .map(([, style]) => style)
    );
    // Rather the original than empty boxes. Parts of one text stay together. Only translations are set in our fonts,
    // and only theirs were prepared: a text left as it is keeps the original's letters.
    const all = sheets.flatMap(({ paras }) => paras);
    const unknown = all.filter(
        (paragraph) => hasChanged(paragraph) && !getRuns(paragraph).every(([text, style]) => fonts.canShow(text, style))
    );
    const ids = new Set(unknown.flatMap(({ flow }) => flow?.id ?? []));
    for (const paragraph of all) {
        if (unknown.includes(paragraph) || (paragraph.flow && ids.has(paragraph.flow.id))) {
            paragraph.target = paragraph.source;
        }
    }

    const changed = sheets.flatMap(({ paras }) => paras).filter(hasChanged);
    const getFace = chooseFaces(fonts, originals, changed);
    const toAtoms = (paragraph: Para, divide?: Hyphenate) => {
        const own = fontsOf(paragraph);
        return atoms(getRuns(paragraph), (style) => getFace(own.get(style), style), divide);
    };
    const place = (paragraph: Para) => {
        const divided = hyphenate && canDivideWords(paragraph) ? [toAtoms(paragraph, hyphenate)] : [];
        // Where the original divides words, or has straight edges, it looks best if the translation does too.
        const isAlwaysDivided =
            divided.length > 0 && (paragraph.isJustified || hasDividedWords(paragraph) || paragraph.flow);
        return placeText(paragraph, isAlwaysDivided ? divided : [toAtoms(paragraph), ...divided]);
    };
    const placedOf = new Map(changed.map((paragraph) => [paragraph, place(paragraph)]));
    const flows = new Map<number, PlacedText[]>();
    for (const paragraph of changed) {
        if (paragraph.flow) {
            const parts = flows.get(paragraph.flow.id) ?? [];
            parts[paragraph.flow.index] = placedOf.get(paragraph)!;
            flows.set(paragraph.flow.id, parts);
        }
    }
    const runs = [...flows.values()].flatMap((parts) => {
        const placed = parts.filter(Boolean);
        return placed.length > 1 ? [placed] : [];
    });
    runs.forEach(runThrough);
    return { placedOf, runs, getFace, toAtoms };
};

/** Translations that would have to be smaller than their originals, with the part of them there is room for. */
export const findLongTexts = async ({ fonts }: PdfTools, sheet: Sheet, means: Means): Promise<Map<Para, number>> => {
    const { placedOf } = await placeTranslations(fonts, [sheet], means);
    return new Map(
        [...placedOf].flatMap(([paragraph, placed]) => {
            const share = paragraph.flow ? 1 : getShare(placed);
            return share < 1 ? [[paragraph, share]] : [];
        })
    );
};

export const setTranslations = async ({ fonts, cutFont }: PdfTools, doc: Document, sheets: Sheet[], means: Means) => {
    const { placedOf, runs, getFace, toAtoms } = await placeTranslations(fonts, sheets, means);
    const settings = chooseSettings([...placedOf.values()]);
    runs.forEach((parts) => fillUp(parts.map((placed) => [placed, settings.get(placed)!])));

    const writer = new Writer(doc);
    for (const { page, paras, segs, lines } of sheets) {
        const toSet = paras.filter(hasChanged);
        if (!toSet.length) {
            continue;
        }
        const own = new Set(toSet.flatMap((paragraph) => paragraph.segs));
        const gone = new Set([...own].flatMap((segment) => [...opsOf(segment)]));
        // Text that stays but is shown by the same command as text that goes is set again, in the new font.
        let rest = segs.filter((segment) => !own.has(segment));
        for (let again = rest; again.length;) {
            again = rest.filter((segment) => [...opsOf(segment)].some((op) => gone.has(op)));
            rest = rest.filter((segment) => !again.includes(segment));
            for (const segment of again) {
                opsOf(segment).forEach((op) => gone.add(op));
                const kept = para([segment]);
                describe(kept);
                const { x0, y0, x1, y1 } = segment.rect;
                kept.room = rect(x0, y0, x1 + segment.size, y1);
                const placed = { paragraph: kept, texts: [toAtoms(kept)], room: kept.room, align: kept.align };
                placedOf.set(kept, placed);
                settings.set(placed, { text: placed.texts[0], size: kept.size, tightness: 1, density: DENSITIES[0] });
                toSet.push(kept);
            }
        }
        for (const line of lines) {
            if (toSet.some((paragraph) => contains(whole(paragraph), line.rect, 2))) {
                gone.add(line.op);
            }
        }
        const used = {};
        const commands = toSet.map((paragraph) => {
            const placed = placedOf.get(paragraph)!;
            const { room, align } = placed;
            const { text, size, tightness, density } = settings.get(placed)!;
            const { leader } = paragraph.segs[paragraph.segs.length - 1];
            let dots = '';
            if (leader) {
                const { count, end } = measureRows(text, toMeasure(width(room), paragraph.insets, size, density));
                // With fewer rows than before, the last one, beside the page number, is empty.
                const titleEnd =
                    count < paragraph.segs.length ? room.x0 - size : room.x0 + end * size * density.letters;
                const place = getDots(leader, titleEnd);
                const style = leaderStyle(leader);
                const face = getFace(leader.glyph.font, style);
                dots = place ? writer.leader(leader, style, face, place, page.height - leader.y, used) : '';
            }
            const set = writer.paragraph(
                text,
                { x0: room.x0, x1: room.x1, y: paragraph.segs[0].y },
                { size, pitch: paragraph.pitch * tightness, density, pageHeight: page.height },
                { ...paragraph, align },
                used
            );
            return set + dots;
        });
        doc.rewrite(page, gone, new TextEncoder().encode(commands.join('')), { Font: used });

        // Links go where their words are now. Words that weren't set again are where they were.
        const places = new Map<number, Rect[]>();
        for (const { link, place } of writer.linked) {
            places.set(link, [...(places.get(link) ?? []), place]);
        }
        writer.linked = [];
        for (const { link, box: place } of rest.flatMap((segment) => segment.spans)) {
            if (place && places.has(link)) {
                places.get(link)!.push(place);
            }
        }
        places.forEach((words, link) => moveLink(page.links[link], words, page));
    }
    writer.finish(cutFont);
};
