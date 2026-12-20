/**
 * Unlike a page of Word, a slide doesn't make room for a longer text: it stays in the box it is in. A box whose text
 * no longer fits gets a smaller font scale, as PowerPoint gives boxes that shrink text on overflow (`a:normAutofit`):
 * how many lines each paragraph takes is estimated from the box's width and the paragraph's font size, before and after.
 * Boxes that grow with their text, table cells, whose rows grow, and charts are left as they are.
 */
import { strFromU8 } from 'fflate';

import { LayoutError } from '../errors';
import type { Files, OfficeFormat, OfficePackage, WrittenParagraph, XmlTools } from '../office/file';
import { readOffice } from '../office/file';
import { DRAWING, DRAWING_TEXT, getAncestors, getPlainText } from '../office/paragraphs';

const PRESENTATION = 'ppt/presentation.xml';
const DRAWING_PRESENTATION = 'http://schemas.openxmlformats.org/presentationml/2006/main';
const SLIDE = /^ppt\/slides\/slide(\d+)\.xml$/;
const MASTER = /^ppt\/slideMasters\/slideMaster\d+\.xml$/;
/** What a slide brings with it, in the order it is read: charts, SmartArt, then the speaker's notes */
const BELONGING = [/\/chart$/, /\/diagramData$/, /\/diagramDrawing$/, /\/notesSlide$/];
const LANGUAGE_HOLDERS = ['rPr', 'endParaRPr', 'defRPr'];
/** Text grows a little in most translations, without needing more room. */
const MIN_GROWTH = 1.05;
/** The smallest scale a text gets, of what it was: smaller is hard to read. */
const MIN_SCALE = 0.5;
/** The elements after the choice of autofit in `a:bodyPr`, before which it goes */
const AFTER_AUTOFIT = new Set(['scene3d', 'sp3d', 'flatTx', 'extLst']);
const AUTOFIT = new Set(['noAutofit', 'normAutofit', 'spAutoFit']);
const EMU_PER_POINT = 12700;
/** The inner margins of a box that doesn't say, in EMU */
const INSETS = { lIns: 91440, rIns: 91440, tIns: 45720, bIns: 45720 };
/** The font size of text that doesn't say, in points */
const DEFAULT_SIZE = 18;
/** The width of an average letter, for its font size: about right for the fonts of slides, the same before and after */
const LETTER_WIDTH = 0.5;
const LINE_HEIGHT = 1.2;
const SCALE_STEP = 0.025;
const NOTES = /^ppt\/notesSlides\//;

interface Relation {
    id: string;
    type: string;
    /** The part it leads to, from the root of the package */
    target: string;
}

/** `../charts/chart1.xml` from `ppt/slides/` is `ppt/charts/chart1.xml`. */
const resolveTarget = (folder: string, target: string) => {
    const steps: string[] = [];
    for (const step of (target.startsWith('/') ? target.slice(1) : folder + target).split('/')) {
        if (step === '..') {
            steps.pop();
        } else if (step && step !== '.') {
            steps.push(step);
        }
    }
    return steps.join('/');
};

/**
 * The `<Relationship …>` tags of a relationships part, found in one pass. A regex such as
 * `/<Relationship\b[^>]*>/g` scans to the end of the text again for each tag that never closes, which a crafted
 * file can repeat tens of thousands of times.
 */
export const findRelationshipTags = (text: string): string[] => {
    const tags: string[] = [];
    const opening = '<Relationship';
    let from = 0;
    for (;;) {
        const start = text.indexOf(opening, from);
        if (start < 0) {
            return tags;
        }
        const end = text.indexOf('>', start);
        if (end < 0) {
            // No tag after this one can close either.
            return tags;
        }
        // `<Relationships>`, the root, is not one of them.
        if (!/\w/.test(text[start + opening.length] ?? '')) {
            tags.push(text.slice(start, end + 1));
        }
        from = end + 1;
    }
};

/** An attribute's value in either quotes, its entities read: `Id='rId1'` is `rId1` as `Id="rId1"` is. */
const ENTITIES: Record<string, string> = { lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' };
const getQuoted = (tag: string, name: string) => {
    const value = new RegExp(`\\s${name}\\s*=\\s*(["'])(.*?)\\1`).exec(tag)?.[2] ?? '';
    return value.replace(/&(lt|gt|quot|apos|amp);/g, (_, entity: string) => ENTITIES[entity]);
};

/** Throws a `LayoutError` (`damaged`) when two relationships share an id. */
export const getRelations = (files: Files, part: string): Relation[] => {
    const folder = part.slice(0, part.lastIndexOf('/') + 1);
    const relations = files[`${folder}_rels/${part.slice(folder.length)}.rels`];
    if (!relations) {
        return [];
    }
    const all = findRelationshipTags(strFromU8(relations)).map((tag) => ({
        id: getQuoted(tag, 'Id'),
        type: getQuoted(tag, 'Type'),
        target: getQuoted(tag, 'Target'),
        isExternal: getQuoted(tag, 'TargetMode') === 'External',
    }));
    // Readers keep either the first or the last of two relationships with one id: the preview could show another part
    // than the one translated.
    const ids = new Set(all.map(({ id }) => id));
    if (ids.size !== all.length) {
        throw new LayoutError('damaged');
    }
    return all
        .filter(({ isExternal }) => !isExternal)
        .map(({ id, type, target }) => ({ id, type, target: resolveTarget(folder, target) }));
};

/**
 * The slides the presentation lists, in its order, each once. Never the other slide parts of the package: PowerPoint
 * doesn't show them, so their text would be translated without being seen.
 */
export const getSlides = (files: Files) => {
    const relations = new Map(getRelations(files, PRESENTATION).map(({ id, target }) => [id, target]));
    const presentation = files[PRESENTATION] ? strFromU8(files[PRESENTATION]) : '';
    const ordered = [...presentation.matchAll(/<p:sldId\b[^>]*?\br:id=(["'])(.*?)\1/g)].flatMap(([, , id]) => {
        const target = relations.get(id);
        return target && SLIDE.test(target) ? [target] : [];
    });
    return [...new Set(ordered)];
};

const getElements = (node: Node) =>
    Array.from(node.childNodes).filter((child): child is Element => child.nodeType === 1);

/** The scale of a box's text as the file had it, and its line spacing reduction, in thousandths of a percent */
interface Fit {
    scale: number;
    spacing: number;
    /** The box's choice of autofit as the file had it, to go back to when the text fits again */
    original?: Element;
    isShrunk: boolean;
}

/** A shape's text body that may shrink: not a table cell's, nor a chart's */
const getShrinkingBody = (paragraph: Element) => {
    const body = paragraph.parentNode as Element | null;
    if (!body || body.localName !== 'txBody' || (body.parentNode as Element | null)?.localName === 'tc') {
        return undefined;
    }
    const properties = getElements(body).find(({ localName }) => localName === 'bodyPr');
    const autofit = properties && getElements(properties).find(({ localName }) => AUTOFIT.has(localName));
    // Grows with its text
    if (!properties || autofit?.localName === 'spAutoFit') {
        return undefined;
    }
    return { properties, autofit };
};

/** Lines closer together as the text gets smaller, as PowerPoint does, in thousandths of a percent */
const getSpacingReduction = (share: number) => {
    if (share < 0.7) {
        return 20000;
    }
    return share < 0.85 ? 10000 : 0;
};

const getChild = (element: Element | undefined, name: string) =>
    element && getElements(element).find(({ localName }) => localName === name);
const getNumber = (element: Element | undefined, name: string) => {
    const value = element?.getAttribute(name);
    return value ? Number(value) : undefined;
};

interface Inherited {
    shapes: Element[];
    style?: Element;
}

const findPlaceholder = (document: Document, type: string, idx: string | null, byIndex: boolean) =>
    Array.from(document.getElementsByTagNameNS(DRAWING_PRESENTATION, 'sp')).find((shape) => {
        const placeholder = getChild(getChild(getChild(shape, 'nvSpPr'), 'nvPr'), 'ph');
        if (!placeholder) {
            return false;
        }
        if (byIndex && idx !== null) {
            return placeholder.getAttribute('idx') === idx;
        }
        return (placeholder.getAttribute('type') ?? 'body') === type;
    });

const TITLES = new Set(['title', 'ctrTitle']);

const getInherited = (pack: OfficePackage, part: string, shape: Element, cache: Map<string, Document>): Inherited => {
    const read = (name: string) => {
        if (!cache.has(name)) {
            cache.set(name, pack.parse(name));
        }
        return cache.get(name)!;
    };
    const layout = getRelations(pack.files, part).find(({ type }) => type.endsWith('/slideLayout'))?.target;
    const master = layout && getRelations(pack.files, layout).find(({ type }) => type.endsWith('/slideMaster'))?.target;
    const placeholder = getChild(getChild(getChild(shape, 'nvSpPr'), 'nvPr'), 'ph');
    const masterDocument = master && pack.files[master] ? read(master) : undefined;
    const styles = getChild(masterDocument?.documentElement, 'txStyles');
    if (!placeholder) {
        return { shapes: [], style: getChild(styles, 'otherStyle') };
    }
    const type = placeholder.getAttribute('type') ?? 'body';
    const idx = placeholder.getAttribute('idx');
    const shapes: Element[] = [];
    const inLayout = layout && pack.files[layout] ? findPlaceholder(read(layout), type, idx, true) : undefined;
    if (inLayout) {
        shapes.push(inLayout);
    }
    const masterType = TITLES.has(type) ? 'title' : 'body';
    const inMaster = masterDocument && findPlaceholder(masterDocument, masterType, null, false);
    if (inMaster) {
        shapes.push(inMaster);
    }
    return { shapes, style: getChild(styles, TITLES.has(type) ? 'titleStyle' : 'bodyStyle') };
};

/** The size of a paragraph's text in points, as it says or as it inherits for its level */
const getFontSize = (paragraph: Element, lists: (Element | undefined)[]) => {
    for (const run of getElements(paragraph)) {
        const properties = run.localName === 'endParaRPr' ? run : getChild(run, 'rPr');
        const size = getNumber(properties, 'sz');
        if (size) {
            return size / 100;
        }
    }
    const level = (getNumber(getChild(paragraph, 'pPr'), 'lvl') ?? 0) + 1;
    for (const list of [getChild(paragraph, 'pPr'), ...lists.map((each) => getChild(each, `lvl${level}pPr`))]) {
        const size = getNumber(getChild(list, 'defRPr'), 'sz');
        if (size) {
            return size / 100;
        }
    }
    return DEFAULT_SIZE;
};

interface Box {
    /** The room for text inside the box, in points */
    width: number;
    height: number;
    wraps: boolean;
}

/** Unknown for shapes placed by their group. */
const getBox = (shape: Element, inherited: Element[]): Box | undefined => {
    const shapes = [shape, ...inherited];
    const size = shapes.map((each) => getChild(getChild(getChild(each, 'spPr'), 'xfrm'), 'ext')).find(Boolean);
    const width = getNumber(size, 'cx');
    const height = getNumber(size, 'cy');
    if (!width || !height || (shape.parentNode as Element | null)?.localName === 'grpSp') {
        return undefined;
    }
    const bodies = shapes.map((each) => getChild(getChild(each, 'txBody'), 'bodyPr'));
    const inset = (name: keyof typeof INSETS) =>
        bodies.map((body) => getNumber(body, name)).find((value) => value !== undefined) ?? INSETS[name];
    const wrap = bodies.map((body) => body?.getAttribute('wrap')).find(Boolean);
    return {
        width: (width - inset('lIns') - inset('rIns')) / EMU_PER_POINT,
        height: (height - inset('tIns') - inset('bIns')) / EMU_PER_POINT,
        wraps: wrap !== 'none',
    };
};

interface Measured {
    /** Letters before and after translation */
    before: number;
    after: number;
    /** Font size in points */
    size: number;
    breaks: number;
}

const measure = (paragraphs: Measured[], box: Box, which: 'before' | 'after', scale: number, spacing: number) => {
    let height = 0;
    let width = 0;
    for (const paragraph of paragraphs) {
        const size = paragraph.size * scale;
        const length = paragraph[which] * LETTER_WIDTH * size;
        const lines = (box.wraps ? Math.max(1, Math.ceil(length / box.width)) : 1) + paragraph.breaks;
        height += lines * size * LINE_HEIGHT * (1 - spacing);
        width = Math.max(width, box.wraps ? Math.min(length, box.width) : length);
    }
    return { height, width };
};

const clampAttribute = (value: string | null | undefined, min: number, max: number, fallback: number) => {
    const number = Number(value ?? fallback);
    return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback;
};

/** The scale at which the translation takes no more room than the box has, or than the original took */
const findScale = (paragraphs: Measured[], box: Box, fit: Fit) => {
    const base = fit.scale / 100000;
    const baseSpacing = fit.spacing / 100000;
    const original = measure(paragraphs, box, 'before', base, baseSpacing);
    const room = { height: Math.max(box.height, original.height), width: Math.max(box.width, original.width) };
    // Counted in whole steps: a scale read from the file can be so large that taking a step off doesn't change it.
    for (let step = 0, scale = base; scale > MIN_SCALE; step++, scale = base - step * SCALE_STEP) {
        const spacing = Math.min(baseSpacing + getSpacingReduction(scale / base) / 100000, 0.2);
        const needed = measure(paragraphs, box, 'after', scale, scale === base ? baseSpacing : spacing);
        if (needed.height <= room.height + 0.5 && needed.width <= room.width + 0.5) {
            return scale / base;
        }
    }
    return MIN_SCALE / base;
};

const getText = (paragraph: Element) =>
    Array.from(paragraph.getElementsByTagNameNS(DRAWING, 't'))
        .map(({ textContent }) => textContent ?? '')
        .join('');

/** Shrinks the text of boxes whose translation doesn't fit, from the scale they had: the same each time it is saved */
const fitText = (
    pack: OfficePackage,
    written: WrittenParagraph[],
    fits: Map<Element, Fit>,
    cache: Map<string, Document>
) => {
    const bodies = new Map<Element, { part: string; translations: Map<Element, WrittenParagraph> }>();
    for (const each of written) {
        const body = each.paragraph.element.parentNode as Element | null;
        if (body && !NOTES.test(each.part)) {
            const found = bodies.get(body) ?? { part: each.part, translations: new Map() };
            found.translations.set(each.paragraph.element, each);
            bodies.set(body, found);
        }
    }
    for (const [body, { part, translations }] of bodies) {
        const shrinking = getShrinkingBody(getElements(body).find(({ localName }) => localName === 'p')!);
        if (!shrinking) {
            continue;
        }
        const { properties, autofit } = shrinking;
        const fit = fits.get(properties) ?? {
            // In thousandths of a percent, within what the format allows: the file's values are not trusted.
            scale: clampAttribute(autofit?.getAttribute('fontScale'), 1000, 100000, 100000),
            spacing: clampAttribute(autofit?.getAttribute('lnSpcReduction'), 0, 20000, 0),
            original: autofit?.cloneNode(true) as Element | undefined,
            isShrunk: false,
        };
        fits.set(properties, fit);

        const shape = body.parentNode as Element;
        const inherited = getInherited(pack, part, shape, cache);
        const lists = [
            getChild(body, 'lstStyle'),
            ...inherited.shapes.map((each) => getChild(getChild(each, 'txBody'), 'lstStyle')),
            inherited.style,
        ];
        const paragraphs = getElements(body)
            .filter(({ localName }) => localName === 'p')
            .map((element): Measured => {
                const translation = translations.get(element);
                const text = getText(element);
                return {
                    before: translation ? translation.paragraph.plain.length : text.length,
                    after: translation
                        ? getPlainText(translation.paragraph, translation.translation).length
                        : text.length,
                    size: getFontSize(element, lists),
                    breaks: element.getElementsByTagNameNS(DRAWING, 'br').length,
                };
            });
        const box = getBox(shape, inherited.shapes);
        let share: number;
        if (box) {
            share = findScale(paragraphs, box, fit);
        } else {
            // Where the box is unknown: the same area for more letters, each letter smaller in both directions
            const growth =
                paragraphs.reduce((sum, { after }) => sum + after, 0) /
                Math.max(
                    1,
                    paragraphs.reduce((sum, { before }) => sum + before, 0)
                );
            share = growth < MIN_GROWTH ? 1 : Math.max(MIN_SCALE, 1 / Math.sqrt(growth));
        }
        let replacement: Element | undefined;
        if (share < 1) {
            replacement = properties.ownerDocument.createElementNS(DRAWING, 'a:normAutofit');
            replacement.setAttribute('fontScale', String(Math.round((fit.scale * share) / 500) * 500));
            const spacing = fit.spacing + getSpacingReduction(share);
            if (spacing) {
                replacement.setAttribute('lnSpcReduction', String(Math.min(spacing, 20000)));
            }
        } else if (fit.isShrunk) {
            // A draft shrank it, and the whole translation fits: as the file had it
            replacement = fit.original?.cloneNode(true) as Element | undefined;
        } else {
            continue;
        }
        if (autofit) {
            properties.removeChild(autofit);
        }
        if (replacement) {
            properties.insertBefore(
                replacement,
                getElements(properties).find(({ localName }) => AFTER_AUTOFIT.has(localName)) ?? null
            );
        }
        fit.isShrunk = share < 1;
        pack.touch(part);
    }
};

const SHAPES = new Set(['sp', 'graphicFrame', 'grpSp', 'cxnSp', 'pic']);
/** Text of under 2 points (`sz` is in hundredths of a point): too small to read. */
const MIN_READABLE_SIZE = 200;

const getCoordinate = (element: Element | undefined, name: string) => {
    const text = element?.getAttribute(name);
    const value = text ? Number(text) : NaN;
    return Number.isFinite(value) ? value : undefined;
};

/**
 * Shapes PowerPoint doesn't show, whose text is not sent: hidden (`hidden="1"`), of no width or height, or, on a
 * slide, wholly outside it. Shapes in groups are placed in the group's coordinates, so only the first two apply there.
 */
const getHiddenParagraphs = (files: Files) => {
    const size = files[PRESENTATION]
        ? /<p:sldSz\b[^>]*?\bcx=["'](\d+)["'][^>]*?\bcy=["'](\d+)["']/.exec(strFromU8(files[PRESENTATION]))
        : null;
    const slide = size ? { width: Number(size[1]), height: Number(size[2]) } : undefined;
    const isHiddenShape = (shape: Element, isOnSlide: boolean) => {
        const nonVisual = getElements(shape).find(({ localName }) => localName.startsWith('nv'));
        const properties = nonVisual && getElements(nonVisual).find(({ localName }) => localName === 'cNvPr');
        if (['1', 'true'].includes(properties?.getAttribute('hidden') ?? '')) {
            return true;
        }
        const shapeProperties = getElements(shape).find(
            ({ localName }) => localName === 'spPr' || localName === 'xfrm'
        );
        const transform =
            shapeProperties?.localName === 'xfrm'
                ? shapeProperties
                : shapeProperties && getElements(shapeProperties).find(({ localName }) => localName === 'xfrm');
        const extent = transform && getElements(transform).find(({ localName }) => localName === 'ext');
        const offset = transform && getElements(transform).find(({ localName }) => localName === 'off');
        const [width, height] = [getCoordinate(extent, 'cx'), getCoordinate(extent, 'cy')];
        if (width === 0 || height === 0) {
            return true;
        }
        const [x, y] = [getCoordinate(offset, 'x'), getCoordinate(offset, 'y')];
        if (!isOnSlide || !slide || x === undefined || y === undefined || width === undefined || height === undefined) {
            return false;
        }
        return x >= slide.width || y >= slide.height || x + width <= 0 || y + height <= 0;
    };
    return (paragraph: Element) => {
        const shapes = getAncestors(paragraph).filter(({ localName }) => SHAPES.has(localName));
        const root = paragraph.ownerDocument.documentElement;
        const isSlide = root?.localName === 'sld';
        // The outermost shape is placed on the slide; those inside a group are placed in the group.
        return shapes.some((shape, index) => isHiddenShape(shape, isSlide && index === shapes.length - 1));
    };
};

const isTinyRun = (run: Element) => {
    const properties = getElements(run).find(({ localName }) => localName === 'rPr');
    const size = getCoordinate(properties, 'sz');
    return size !== undefined && size < MIN_READABLE_SIZE;
};

/** A new format for each file: it remembers the scales the file's boxes had. */
const createSlidesFormat = (): OfficeFormat => {
    const fits = new Map<Element, Fit>();
    const cache = new Map<string, Document>();
    return {
        dialect: DRAWING_TEXT,
        getReadOptions: (files) => ({ isHidden: isTinyRun, isHiddenParagraph: getHiddenParagraphs(files) }),
        findParts: (files) =>
            getSlides(files).flatMap((slide) => {
                const relations = getRelations(files, slide);
                const belonging = BELONGING.flatMap((type) =>
                    relations.filter((relation) => type.test(relation.type)).map(({ target }) => target)
                );
                return [slide, ...belonging];
            }),
        setLanguage: ({ files, documents, parse, store, touch }, { tag }) => {
            const mark = (document: Document) => {
                for (const name of LANGUAGE_HOLDERS) {
                    for (const element of Array.from(document.getElementsByTagNameNS(DRAWING, name))) {
                        element.setAttribute('lang', tag);
                    }
                }
            };
            for (const [name, document] of documents) {
                mark(document);
                touch(name);
            }
            // The defaults of new text, in the presentation and its masters
            for (const name of [PRESENTATION, ...Object.keys(files).filter((each) => MASTER.test(each))]) {
                if (files[name]) {
                    const document = parse(name);
                    mark(document);
                    store(name, document);
                }
            }
        },
        adjust: (pack, written) => fitText(pack, written, fits, cache),
    };
};

/** Throws a `LayoutError` that explains why, for files that aren't PowerPoint files of today. */
export const readSlides = (data: Uint8Array<ArrayBuffer>, xml: XmlTools) => readOffice(data, xml, createSlidesFormat());
