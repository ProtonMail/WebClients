/**
 * `<x1>…</x1>` marks text with another style than most of the paragraph, `<x2/>` something that isn't text, such as a
 * picture, a footnote mark, a tab or a field.
 */

export const WORD = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
export const DRAWING = 'http://schemas.openxmlformats.org/drawingml/2006/main';

const CODE_FONT = /courier|consolas|menlo|monaco|mono|code/i;

export interface Dialect {
    namespace: string;
    /** Hold runs, and are kept around the translated runs that were in them. */
    containers: ReadonlySet<string>;
    /** Marks of a place in the paragraph. They move to its start or its end. */
    atStart: ReadonlySet<string>;
    atEnd: ReadonlySet<string>;
    /** What the application writes again when it needs it */
    dropped: ReadonlySet<string>;
    spaces: ReadonlySet<string>;
    textOf: Readonly<Record<string, (part: Element) => string>>;
    getFont: (properties: string) => string | undefined;
    /** Where Word last began a page. Word lays out pages again by itself, but previews break pages there. */
    pageBreak?: string;
    addText: (run: Element, text: string) => void;
    setRunRightToLeft?: (run: Element) => void;
    setRightToLeft: (paragraph: Element, properties: Element | undefined) => void;
}

/** The order Word wants in the properties of a paragraph and of a run. It refuses files with another one. */
const PARAGRAPH_ORDER =
    'pStyle keepNext keepLines pageBreakBefore framePr widowControl numPr suppressLineNumbers pBdr shd tabs suppressAutoHyphens kinsoku wordWrap overflowPunct topLinePunct autoSpaceDE autoSpaceDN bidi adjustRightInd snapToGrid spacing ind contextualSpacing mirrorIndents suppressOverlap jc textDirection textAlignment textboxTightWrap outlineLvl divId cnfStyle rPr sectPr pPrChange'.split(
        ' '
    );
export const RUN_ORDER =
    'rStyle rFonts b bCs i iCs caps smallCaps strike dstrike outline shadow emboss imprint noProof snapToGrid vanish webHidden color spacing w kern position sz szCs highlight u effect bdr shd fitText vertAlign rtl cs em lang eastAsianLayout specVanish oMath rPrChange'.split(
        ' '
    );

const getElements = (node: Node) =>
    Array.from(node.childNodes).filter((child): child is Element => child.nodeType === 1);
const findChild = (node: Node, name: string) => getElements(node).find(({ localName }) => localName === name);

/** Adds a property where Word expects it, unless it is there. */
export const addInOrder = (parent: Element, name: string, order: string[]) => {
    const had = findChild(parent, name);
    if (had) {
        return had;
    }
    const added = parent.ownerDocument.createElementNS(WORD, `w:${name}`);
    const after = order.indexOf(name);
    const next = getElements(parent).find(({ localName }) => order.indexOf(localName) > after);
    parent.insertBefore(added, next ?? null);
    return added;
};

/**
 * Controls other than tab, line feed and carriage return, lone surrogates, and the two non-characters U+FFFE/FFFF.
 * With `u`, a surrogate pair is one code point: only lone halves match the range.
 */
const XML_ILLEGAL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uD800-\uDFFF\uFFFE\uFFFF]/gu;

export const WORD_TEXT: Dialect = {
    namespace: WORD,
    containers: new Set(['hyperlink', 'ins', 'smartTag', 'fldSimple', 'customXml', 'dir', 'bdo', 'moveTo']),
    atStart: new Set(['bookmarkStart', 'commentRangeStart', 'moveFromRangeStart', 'moveToRangeStart', 'permStart']),
    atEnd: new Set(['bookmarkEnd', 'commentRangeEnd', 'moveFromRangeEnd', 'moveToRangeEnd', 'permEnd']),
    dropped: new Set(['proofErr', 'lastRenderedPageBreak', 'softHyphen']),
    spaces: new Set(['tab', 'ptab', 'br', 'cr']),
    textOf: {
        t: (part) => part.textContent ?? '',
        noBreakHyphen: () => '\u2011',
    },
    getFont: (properties) => /w:ascii="([^"]*)"/.exec(properties)?.[1],
    pageBreak: 'lastRenderedPageBreak',
    addText: (run, text) => {
        const document = run.ownerDocument;
        text.split(/(\n|\t)/).forEach((part) => {
            if (part === '\n' || part === '\t') {
                run.appendChild(document.createElementNS(WORD, part === '\n' ? 'w:br' : 'w:tab'));
            } else if (part) {
                const node = document.createElementNS(WORD, 'w:t');
                node.setAttribute('xml:space', 'preserve');
                node.appendChild(document.createTextNode(part));
                run.appendChild(node);
            }
        });
    },
    setRunRightToLeft: (run) => {
        addInOrder(addInOrder(run, 'rPr', ['rPr']), 'rtl', RUN_ORDER);
    },
    setRightToLeft: (paragraph, properties) => {
        const document = paragraph.ownerDocument;
        addInOrder(
            properties ?? paragraph.insertBefore(document.createElementNS(WORD, 'w:pPr'), paragraph.firstChild),
            'bidi',
            PARAGRAPH_ORDER
        );
    },
};

/**
 * The paragraphs of slides, notes, charts and SmartArt: `a:p`. Line breaks and fields lie between the runs, the
 * properties of a paragraph's end come last, and the direction is an attribute of the paragraph.
 */
export const DRAWING_TEXT: Dialect = {
    namespace: DRAWING,
    containers: new Set(),
    atStart: new Set(),
    atEnd: new Set(['endParaRPr']),
    dropped: new Set(),
    spaces: new Set(['br']),
    textOf: { t: (part) => part.textContent ?? '' },
    getFont: (properties) => /typeface="([^"]*)"/.exec(properties)?.[1],
    addText: (run, text) => {
        const node = run.ownerDocument.createElementNS(DRAWING, 'a:t');
        // A line break lies between runs: within one, it is a space.
        node.appendChild(run.ownerDocument.createTextNode(text.replace(/\n/g, ' ')));
        run.appendChild(node);
    },
    setRightToLeft: (paragraph, properties) => {
        const document = paragraph.ownerDocument;
        const own =
            properties ?? paragraph.insertBefore(document.createElementNS(DRAWING, 'a:pPr'), paragraph.firstChild);
        own.setAttribute('rtl', '1');
    },
};

interface Mark {
    /** Runs, or the parts of runs, that aren't text */
    nodes: { run?: Element; node: Element }[];
    chain: Element[];
}
interface TextPiece {
    text: string;
    style: string;
    run: Element;
    chain: Element[];
}
type Piece = TextPiece | Mark;
const isMark = (piece: Piece): piece is Mark => 'nodes' in piece;

export interface OfficeParagraph {
    element: Element;
    dialect: Dialect;
    source: string;
    plain: string;
    styles: Map<number, TextPiece>;
    marks: Map<number, Mark>;
    spaces: Set<number>;
    base: TextPiece;
    /** A page began in it, the last time Word laid it out */
    isPageStart: boolean;
}

const describeStyle = (run: Element, chain: Element[], serialize: (node: Node) => string) => {
    const properties = findChild(run, 'rPr');
    // Two links are two styles, even when they look the same.
    const containers = chain.map((container) => `${container.localName}:${serialize(container.cloneNode(false))}`);
    return `${containers.join('/')}|${properties ? serialize(properties) : ''}`;
};

export interface ReadOptions {
    /**
     * Runs the reader doesn't see, such as Word's hidden text. They aren't sent to be translated: they stay where they
     * are, as they are, as pictures and fields do.
     */
    isHidden?: (run: Element, paragraph: Element) => boolean;
    /** Whole paragraphs the reader doesn't see, such as those of hidden shapes or rows: left out entirely. */
    isHiddenParagraph?: (paragraph: Element) => boolean;
}

const MARKUP_COMPATIBILITY = 'http://schemas.openxmlformats.org/markup-compatibility/2006';

/**
 * Whether an element lies in the `mc:Fallback` of an `mc:AlternateContent`: Office shows the `mc:Choice` it supports,
 * and the fallback is for older readers. Both carry text, so only the shown one is translated.
 */
export const isInFallback = (element: Element) => {
    for (let node = element.parentNode; node && node.nodeType === 1; node = node.parentNode) {
        const ancestor = node as Element;
        if (ancestor.localName === 'Fallback' && ancestor.namespaceURI === MARKUP_COMPATIBILITY) {
            return true;
        }
    }
    return false;
};

/** The ancestors of an element, nearest first */
export const getAncestors = (element: Element) => {
    const ancestors: Element[] = [];
    for (let node = element.parentNode; node && node.nodeType === 1; node = node.parentNode) {
        ancestors.push(node as Element);
    }
    return ancestors;
};

/** Nothing when it has no words to translate, or only code. */
export const readParagraph = (
    element: Element,
    serialize: (node: Node) => string,
    dialect: Dialect,
    { isHidden }: ReadOptions = {}
): OfficeParagraph | undefined => {
    const { containers, atStart, atEnd, dropped, spaces: spacing, textOf } = dialect;
    const pieces: Piece[] = [];
    const addMark = (node: Element, chain: Element[], run?: Element) => {
        const last = pieces.at(-1);
        if (last && isMark(last) && last.chain === chain) {
            last.nodes.push({ run, node });
        } else {
            pieces.push({ nodes: [{ run, node }], chain });
        }
    };
    let isPageStart = false;
    const walk = (parent: Element, chain: Element[]) => {
        for (const child of getElements(parent)) {
            const name = child.localName;
            if (name === 'pPr' || dropped.has(name) || atStart.has(name) || atEnd.has(name)) {
                continue;
            }
            if (containers.has(name)) {
                walk(child, [...chain, child]);
                continue;
            }
            if (name !== 'r' || isHidden?.(child, element)) {
                // Deleted text, formulas, content controls, hidden text and the like stay as they are.
                addMark(child, chain);
                continue;
            }
            const style = describeStyle(child, chain, serialize);
            for (const part of getElements(child)) {
                isPageStart ||= part.localName === dialect.pageBreak;
                if (part.localName === 'rPr' || dropped.has(part.localName)) {
                    continue;
                }
                const text = textOf[part.localName]?.(part);
                if (text === undefined) {
                    addMark(part, chain, child);
                } else if (text) {
                    pieces.push({ text, style, run: child, chain });
                }
            }
        }
    };
    walk(element, []);

    const texts = pieces.filter((piece): piece is TextPiece => !isMark(piece));
    const weights = new Map<string, number>();
    texts.forEach(({ style, text }) => weights.set(style, (weights.get(style) ?? 0) + text.length));
    const solid = texts.filter(({ text }) => text.trim());
    const isCode = solid.every(({ style }) => CODE_FONT.test(dialect.getFont(style) ?? ''));
    if (!texts.some(({ text }) => /\p{L}/u.test(text)) || isCode) {
        return undefined;
    }
    const baseStyle = [...weights].reduce((a, b) => (b[1] > a[1] ? b : a))[0];
    const styles = new Map<number, TextPiece>();
    const marks = new Map<number, Mark>();
    const spaces = new Set<number>();
    const numbers = new Map<string, number>();
    let count = 0;
    let source = '';
    let plain = '';
    let open: number | undefined;
    const close = () => {
        if (open !== undefined) {
            source += `</x${open}>`;
            open = undefined;
        }
    };
    for (const piece of pieces) {
        if (isMark(piece)) {
            close();
            marks.set(++count, piece);
            source += `<x${count}/>`;
            if (piece.nodes.some(({ node }) => spacing.has(node.localName))) {
                spaces.add(count);
                plain += ' ';
            }
            continue;
        }
        let number: number | undefined;
        if (piece.style !== baseStyle) {
            number = numbers.get(piece.style);
            if (number === undefined) {
                number = ++count;
                numbers.set(piece.style, number);
                styles.set(number, piece);
            }
        }
        if (number !== open) {
            close();
            if (number !== undefined) {
                source += `<x${number}>`;
                open = number;
            }
        }
        source += piece.text;
        plain += piece.text;
    }
    close();
    const base = texts.find(({ style }) => style === baseStyle)!;
    return {
        element,
        dialect,
        source: source.replace(/\s+/g, ' ').trim(),
        plain: plain.replace(/\s+/g, ' ').trim(),
        styles,
        marks,
        spaces,
        base,
        isPageStart,
    };
};

export const getPlainText = ({ spaces }: OfficeParagraph, text: string) =>
    text
        .replace(/<x(\d+)\/>/g, (_, number: string) => (spaces.has(Number(number)) ? ' ' : ''))
        .replace(/<\/?x\d+>/g, '')
        .replace(/\s+/g, ' ')
        .trim();

const TOKEN = /(<\/?x\d+\/?>)/;
const TAG = /^<(\/)?x(\d+)(\/)?>$/;

/**
 * Each mark has to be in it once; otherwise the marks go at its end, in their old order, so that no picture, footnote
 * or field is lost.
 */
export const writeParagraph = (
    paragraph: OfficeParagraph,
    translation: string,
    { isRightToLeft }: { isRightToLeft: boolean }
) => {
    const { element, styles, marks, base, dialect } = paragraph;
    const document = element.ownerDocument;
    const found = [...translation.matchAll(/<x(\d+)\/>/g)].map(([, number]) => Number(number));
    const isWhole = [...marks.keys()].every((number) => found.filter((other) => other === number).length === 1);
    const text = isWhole
        ? translation
        : translation.replace(/<x\d+\/>/g, '') + [...marks.keys()].map((number) => `<x${number}/>`).join('');

    const properties = findChild(element, 'pPr');
    const starts = getElements(element).filter(({ localName }) => dialect.atStart.has(localName));
    const ends = getElements(element).filter(({ localName }) => dialect.atEnd.has(localName));
    for (const child of Array.from(element.childNodes)) {
        if (child !== properties) {
            element.removeChild(child);
        }
    }
    starts.forEach((start) => element.appendChild(start));
    if (paragraph.isPageStart && dialect.pageBreak) {
        // The page begins with the paragraph, which is the nearest place in the translation.
        const run = element.appendChild(document.createElementNS(WORD, 'w:r'));
        run.appendChild(document.createElementNS(WORD, `w:${dialect.pageBreak}`));
    }

    let parent: Element = element;
    let parentChain: Element[] = [];
    const place = (node: Node, chain: Element[]) => {
        if (chain !== parentChain) {
            parent = element;
            parentChain = chain;
            for (const container of chain) {
                parent = parent.appendChild(container.cloneNode(false)) as Element;
            }
        }
        parent.appendChild(node);
    };
    const copyRun = (run: Element) => {
        const copy = run.cloneNode(false) as Element;
        const runProperties = findChild(run, 'rPr');
        if (runProperties) {
            copy.appendChild(runProperties.cloneNode(true));
        }
        if (isRightToLeft) {
            dialect.setRunRightToLeft?.(copy);
        }
        return copy;
    };
    const addText = (value: string, piece: TextPiece) => {
        const run = copyRun(piece.run);
        // Characters XML can't hold would leave the saved file unreadable: an answer can contain them.
        dialect.addText(run, value.replace(XML_ILLEGAL, ''));
        place(run, piece.chain);
    };

    const open: number[] = [];
    for (const token of text.split(TOKEN)) {
        const tag = TAG.exec(token);
        if (!tag) {
            if (token) {
                addText(token, styles.get(open[open.length - 1]) ?? base);
            }
            continue;
        }
        const [, isClosing, number, isEmpty] = tag;
        const mark = marks.get(Number(number));
        if (isEmpty && mark) {
            let copy: Element | undefined;
            let lastRun: Element | undefined;
            for (const { run, node } of mark.nodes) {
                if (!run) {
                    place(node, mark.chain);
                    lastRun = undefined;
                    continue;
                }
                if (run !== lastRun) {
                    copy = copyRun(run);
                    place(copy, mark.chain);
                    lastRun = run;
                }
                copy!.appendChild(node);
            }
        } else if (isClosing) {
            const at = open.lastIndexOf(Number(number));
            if (at >= 0) {
                open.length = at;
            }
        } else if (!isEmpty && styles.has(Number(number))) {
            open.push(Number(number));
        }
    }
    ends.forEach((end) => element.appendChild(end));

    if (isRightToLeft) {
        dialect.setRightToLeft(element, properties);
    }
    return isWhole;
};
