/**
 * What pptx-svg draws differently from PowerPoint, mended around it: in the file it is given to draw, and in the SVG
 * it draws. The file that is translated and downloaded stays as it is.
 *
 * - A layout or slide can hide the shapes of its master or layout (`showMasterSp="0"`), such as a title bar that the
 *   slides of a chart layout don't have. pptx-svg draws them anyway, over the slide: they are taken out of its SVG.
 * - A flipped shape keeps its text readable in PowerPoint: not mirrored, and upside down when flipped vertically.
 *   pptx-svg mirrors it with the shape.
 * - A box without text that grows with its text, such as a thin bar under a title, keeps the size the file gives it.
 *   pptx-svg grows it to hold an empty line.
 * - Pictures in EMF, such as charts pasted from Excel, are drawn by `emf.ts` and given to pptx-svg as SVG, which it
 *   shows as any picture. Those it can't draw stay EMF, for pptx-svg's own converter.
 * - A run names a font for each kind of letter: Latin, East Asian, complex scripts, and symbols such as those of
 *   Wingdings. PowerPoint writes each letter in the font of its kind; pptx-svg puts the East Asian or the symbol font
 *   first for the whole run, so that Latin letters come out in Times New Roman, or as Wingdings symbols. Each run's
 *   fonts are put in the order its letters need.
 */
import { strFromU8, strToU8, zipSync } from 'fflate';

import type { Files } from '../office/file';
import { unpackOffice } from '../office/zip';
import { emfToSvg } from './emf';
import { getRelations, getSlides } from './slides';

const PARTS = /^ppt\/(slides|slideLayouts|slideMasters)\/[^/]+\.xml$/;
const EMF = /^ppt\/media\/([^/]+)\.emf$/i;
const RELATIONS = /\.rels$/;
const CONTENT_TYPES = '[Content_Types].xml';
const SHAPE_KINDS = ['sp', 'pic', 'cxnSp', 'graphicFrame'];

/**
 * The shapes of the given kinds, each from its opening tag to its first closing tag, found in one pass. A lazy regex
 * such as `/<p:sp\b[^>]*>[\s\S]*?<\/p:sp>/g` scans to the end of the text again for each shape that never closes,
 * which a crafted part can repeat tens of thousands of times.
 */
const findShapes = (xml: string, kinds: string[]) => {
    const shapes: { start: number; end: number; text: string }[] = [];
    const closed = new Set<string>();
    const opening = /<p:(\w+)/g;
    for (let match = opening.exec(xml); match; match = opening.exec(xml)) {
        const kind = match[1];
        if (!kinds.includes(kind) || closed.has(kind)) {
            continue;
        }
        const end = xml.indexOf(`</p:${kind}>`, match.index);
        if (end < 0) {
            // No later shape of this kind can close either.
            closed.add(kind);
            continue;
        }
        const after = end + `</p:${kind}>`.length;
        shapes.push({ start: match.index, end: after, text: xml.slice(match.index, after) });
        opening.lastIndex = after;
    }
    return shapes;
};
/** The groups pptx-svg draws a shape of a layout or master in, with what it says about it */
const INHERITED_SHAPE = /<g\b[^>]*\bdata-ooxml-shape-idx="-\d+"[^>]*>/g;
const MIRRORED = /translate\(([-\d.e]+)[ ,]+([-\d.e]+)\) scale\((-?1)[ ,]+(-?1)\) translate\([-\d.e]+[ ,]+[-\d.e]+\)/;
const RUN = /<tspan\b([^>]*\bdata-ooxml-run-font="[^"]*"[^>]*)>([^<]*)/g;
/** The codes symbol fonts are written with in PowerPoint */
const SYMBOL_CODES = /[\uF000-\uF0FF]/;
const EAST_ASIAN = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
const COMPLEX = /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Thai}\p{Script=Devanagari}]/u;
/** What the frame doesn't need: what pptx-svg keeps to read a slide back for editing */
const EDITING_DATA = /\sdata-ooxml-[\w-]+="[^"]*"/g;

const getAttribute = (tag: string, name: string) => new RegExp(`\\b${name}="([^"]*)"`).exec(tag)?.[1];

const orderFonts = (attributes: string, text: string) => {
    const families = getAttribute(attributes, 'font-family');
    if (!families) {
        return attributes;
    }
    const [latin, eastAsian, complex, symbol] = ['run-font', 'ea-font', 'cs-font', 'sym-font'].map(
        (name) => getAttribute(attributes, `data-ooxml-${name}`) ?? ''
    );
    let first = latin;
    if (symbol && SYMBOL_CODES.test(text)) {
        first = symbol;
    } else if (eastAsian && EAST_ASIAN.test(text)) {
        first = eastAsian;
    } else if (complex && COMPLEX.test(text)) {
        first = complex;
    }
    // The fonts of letters the run doesn't have are left out: a browser would take them for the whole run.
    const unused = new Set([symbol, eastAsian, complex].filter((name) => name && name !== first));
    const listed = families.split(',').map((name) => name.trim());
    const ordered = [...new Set([first, ...listed].filter((name) => name && !unused.has(name)))];
    // A function, not a string: the names come from the file, and `$&` or `$'` in a string would copy markup in.
    const replacement = `font-family="${ordered.join(', ')}"`;
    return attributes.replace(`font-family="${families}"`, () => replacement);
};

const getKey = (id: string | undefined, x: string | undefined, y: string | undefined) => `${id}|${x ?? ''}|${y ?? ''}`;

/** The shapes of a layout or master that are its own, not places for the slide's text and pictures */
const getOwnShapes = (xml: string) =>
    findShapes(xml, SHAPE_KINDS).flatMap(({ text: shape }) => {
        if (/<p:ph\b/.test(shape)) {
            return [];
        }
        const id = /<p:cNvPr\b[^>]*\bid="(\d+)"/.exec(shape)?.[1];
        const offset = /<a:off x="(-?\d+)" y="(-?\d+)"/.exec(shape);
        return [getKey(id, offset?.[1], offset?.[2])];
    });

const hidesInherited = (xml: string) =>
    /^<p:(sld|sldLayout)\b[^>]*\bshowMasterSp="(0|false)"/m.test(xml.replace(/^<\?xml[^>]*\?>\s*/, ''));

const keepEmptyBoxes = (xml: string) => {
    let kept = '';
    let from = 0;
    for (const { start, end, text } of findShapes(xml, ['sp'])) {
        if (text.includes('<a:spAutoFit/>') && !/<a:t>[^<\S]*[^<\s]/.test(text)) {
            kept += xml.slice(from, start) + text.replace('<a:spAutoFit/>', '');
            from = end;
        }
    }
    return from ? kept + xml.slice(from) : xml;
};

const drawEmfPictures = (files: Files) => {
    const renamed = new Map<string, string>();
    for (const name of Object.keys(files)) {
        const base = EMF.exec(name)?.[1];
        const svg = base && emfToSvg(files[name]);
        if (base && svg) {
            let svgName = `${base}-emf.svg`;
            for (let count = 2; files[`ppt/media/${svgName}`]; count++) {
                svgName = `${base}-emf-${count}.svg`;
            }
            files[`ppt/media/${svgName}`] = strToU8(svg);
            renamed.set(name.slice('ppt/media/'.length), svgName);
        }
    }
    if (!renamed.size) {
        return;
    }
    for (const name of Object.keys(files)) {
        if (RELATIONS.test(name)) {
            const xml = strFromU8(files[name]);
            const changed = xml.replace(/(\bTarget="[^"]*?media\/)([^"/]+)"/g, (all, folder: string, file: string) => {
                const svgName = renamed.get(file);
                return svgName ? `${folder}${svgName}"` : all;
            });
            if (changed !== xml) {
                files[name] = strToU8(changed);
            }
        }
    }
    const types = files[CONTENT_TYPES] && strFromU8(files[CONTENT_TYPES]);
    if (types && !/<Default\b[^>]*\bExtension="svg"/i.test(types)) {
        files[CONTENT_TYPES] = strToU8(
            types.replace('</Types>', '<Default Extension="svg" ContentType="image/svg+xml"/></Types>')
        );
    }
};

export const prepareSlides = (data: Uint8Array<ArrayBuffer>) => {
    // With the same limits as the translation reads the file with: entry count, part sizes, and output checked
    // while it is inflated.
    const files = unpackOffice(data);
    const read = (name: string | undefined) => (name && files[name] ? strFromU8(files[name]) : '');
    const hidden = getSlides(files).map((slide) => {
        const layout = getRelations(files, slide).find(({ type }) => type.endsWith('/slideLayout'))?.target;
        const master = layout && getRelations(files, layout).find(({ type }) => type.endsWith('/slideMaster'))?.target;
        const keys = new Set<string>();
        const hidesAll = hidesInherited(read(slide));
        if (hidesAll || hidesInherited(read(layout))) {
            getOwnShapes(read(master)).forEach((key) => keys.add(key));
        }
        if (hidesAll) {
            getOwnShapes(read(layout)).forEach((key) => keys.add(key));
        }
        return keys;
    });
    for (const name of Object.keys(files)) {
        if (PARTS.test(name)) {
            const xml = strFromU8(files[name]);
            const kept = keepEmptyBoxes(xml);
            if (kept !== xml) {
                files[name] = strToU8(kept);
            }
        }
    }
    drawEmfPictures(files);
    return { data: zipSync(files, { level: 0 }), hidden };
};

const findGroupEnd = (svg: string, from: number) => {
    const tags = /<g\b[^>]*?(\/?)>|<\/g>/g;
    tags.lastIndex = from;
    let depth = 1;
    for (let tag = tags.exec(svg); tag; tag = tags.exec(svg)) {
        if (tag[0] === '</g>') {
            depth--;
            if (!depth) {
                return tags.lastIndex;
            }
        } else if (!tag[1]) {
            depth++;
        }
    }
    return svg.length;
};

export const mendSlide = (svg: string, hidden: Set<string>) => {
    let kept = '';
    let next = 0;
    for (const { 0: tag, index } of svg.matchAll(INHERITED_SHAPE)) {
        const key = getKey(
            getAttribute(tag, 'data-ooxml-nv-id'),
            getAttribute(tag, 'data-ooxml-x'),
            getAttribute(tag, 'data-ooxml-y')
        );
        if (index >= next && hidden.has(key)) {
            kept += svg.slice(next, index);
            next = findGroupEnd(svg, index + tag.length);
        }
    }
    kept += svg.slice(next);
    const readable = kept.replace(/(<text\b[^>]*?) transform="([^"]*)"/g, (all, start: string, transform: string) => {
        const mended = transform
            .replace(MIRRORED, (mirror, x: string, y: string, _x: string, flipsVertically: string) =>
                flipsVertically === '-1' ? `rotate(180 ${x} ${y})` : ''
            )
            .trim();
        return mended ? `${start} transform="${mended}"` : start;
    });
    const lettered = readable.replace(
        RUN,
        (all, attributes: string, text: string) => `<tspan${orderFonts(attributes, text)}>${text}`
    );
    return lettered.replace(EDITING_DATA, '');
};
