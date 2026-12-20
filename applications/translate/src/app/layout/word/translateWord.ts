import { LayoutError } from '../errors';
import type { Files, OfficeFormat, XmlTools } from '../office/file';
import { readOffice } from '../office/file';
import { RUN_ORDER, WORD, WORD_TEXT, addInOrder, getAncestors } from '../office/paragraphs';

export type { XmlTools } from '../office/file';
export { browserXml } from '../office/file';
export type { OfficeProgress as WordProgress } from '../office/translate';
export { translateOffice as translateWord } from '../office/translate';

/** Characters Word sets with fonts of their own, and text written from right to left */
const EAST_ASIAN = new Set(['zh', 'ja', 'ko']);
const RIGHT_TO_LEFT = new Set(['ar', 'fa', 'he', 'ur', 'yi', 'ps', 'sd', 'ug', 'dv']);

const getKind = (code: string) => {
    if (EAST_ASIAN.has(code)) {
        return 'eastAsia';
    }
    return RIGHT_TO_LEFT.has(code) ? 'bidi' : 'val';
};

const setWordLanguage = (document: Document, tag: string, kind: 'val' | 'eastAsia' | 'bidi', isDefaults: boolean) => {
    for (const language of Array.from(document.getElementsByTagNameNS(WORD, 'lang'))) {
        language.setAttributeNS(WORD, `w:${kind}`, tag);
    }
    const defaults = document.getElementsByTagNameNS(WORD, 'rPrDefault')[0];
    if (!isDefaults || !defaults) {
        return;
    }
    const properties = addInOrder(defaults, 'rPr', ['rPr']);
    addInOrder(properties, 'lang', RUN_ORDER).setAttributeNS(WORD, `w:${kind}`, tag);
};

const PACKAGE_RELATIONSHIPS = 'http://schemas.openxmlformats.org/package/2006/relationships';
const RELATIONSHIPS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const NOTES = /\/(footnotes|endnotes)$/;
/** A style's chain of `basedOn` is never this long in a real file; a longer one, or a loop, ends there. */
const MAX_STYLE_DEPTH = 32;

type Parse = (name: string) => Document;

/** `../media/a.png` from `word/` is `word/media/a.png`, and `/word/a.xml` is `word/a.xml`. */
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

const getRelations = (files: Files, parse: Parse, part: string) => {
    const folder = part.slice(0, part.lastIndexOf('/') + 1);
    const name = `${folder}_rels/${part.slice(folder.length)}.rels`;
    if (!files[name]) {
        return [];
    }
    const all = Array.from(parse(name).getElementsByTagNameNS(PACKAGE_RELATIONSHIPS, 'Relationship'));
    // Readers keep either the first or the last of two relationships with one id: the preview could show another part
    // than the one translated.
    if (new Set(all.map((relation) => relation.getAttribute('Id'))).size !== all.length) {
        throw new LayoutError('damaged');
    }
    return all
        .filter((relation) => relation.getAttribute('TargetMode') !== 'External')
        .map((relation) => ({
            id: relation.getAttribute('Id') ?? '',
            type: relation.getAttribute('Type') ?? '',
            target: resolveTarget(folder, relation.getAttribute('Target') ?? ''),
        }));
};

/** The main part's relationship type, transitional and strict */
const OFFICE_DOCUMENT = new Set([
    'http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument',
    'http://purl.oclc.org/ooxml/officeDocument/relationships/officeDocument',
]);

const getFolder = (files: Files, parse: Parse) => {
    // The type in full, as the preview matches it: any other address that ends the same way is not this relationship.
    const main = getRelations(files, parse, '').find(({ type }) => OFFICE_DOCUMENT.has(type));
    const document = main?.target || 'word/document.xml';
    return { document, folder: document.slice(0, document.lastIndexOf('/') + 1) };
};

/** A part the main part refers to by its relationship type, transitional or strict, or else its usual name */
const getRelatedPart = (files: Files, parse: Parse, kind: 'styles' | 'settings') => {
    const { document, folder } = getFolder(files, parse);
    const types = [
        `http://schemas.openxmlformats.org/officeDocument/2006/relationships/${kind}`,
        `http://purl.oclc.org/ooxml/officeDocument/relationships/${kind}`,
    ];
    const related = files[document]
        ? getRelations(files, parse, document).find(({ type }) => types.includes(type))?.target
        : undefined;
    return related ?? `${folder}${kind}.xml`;
};

const isOn = (property: Element | undefined) => {
    const value = property?.getAttributeNS(WORD, 'val') || property?.getAttribute('w:val');
    return property !== undefined && !['false', '0', 'off'].includes(value ?? '');
};
const findProperty = (properties: Element | undefined, names: string[]) =>
    properties &&
    Array.from(properties.childNodes).find(
        (child): child is Element => child.nodeType === 1 && names.includes((child as Element).localName)
    );
const HIDING = ['vanish', 'specVanish'];
const getChild = (parent: Element | undefined, name: string) =>
    parent &&
    Array.from(parent.childNodes).find(
        (child): child is Element => child.nodeType === 1 && (child as Element).localName === name
    );
const getValue = (element: Element | undefined) =>
    element?.getAttributeNS(WORD, 'val') || element?.getAttribute('w:val') || undefined;

/**
 * The page's colour, in capitals: white unless the document sets a background and its settings show it
 * (`w:displayBackgroundShape`). Without them, Word shows a white page whatever the background says.
 */
const getPageColor = (files: Files, parse: Parse) => {
    const { document } = getFolder(files, parse);
    const settings = getRelatedPart(files, parse, 'settings');
    if (!files[settings] || !isOn(parse(settings).getElementsByTagNameNS(WORD, 'displayBackgroundShape')[0])) {
        return 'FFFFFF';
    }
    const background = files[document] ? parse(document).getElementsByTagNameNS(WORD, 'background')[0] : undefined;
    const color = background?.getAttributeNS(WORD, 'color') || background?.getAttribute('w:color');
    return !color || color === 'auto' ? 'FFFFFF' : color.toUpperCase();
};

/** Text of under 2 points (`w:sz` is in half points): too small to read. */
const MIN_READABLE_HALF_POINTS = 4;

/**
 * Text the reader can't see though Word draws it: smaller than can be read, or in the page's colour where nothing
 * behind it can be another (no highlight or shading of its own, not in a table cell, a text box or a shaded
 * paragraph, which can have a colour of their own). Set on the run itself: text of a style that does so is not caught.
 */
const isUnseenText = (properties: Element | undefined, paragraph: Element, background: string) => {
    const size = Number(getValue(getChild(properties, 'sz')));
    if (Number.isFinite(size) && size < MIN_READABLE_HALF_POINTS) {
        return true;
    }
    const color = getValue(getChild(properties, 'color'))?.toUpperCase();
    if (color !== background || getChild(properties, 'highlight') || getChild(properties, 'shd')) {
        return false;
    }
    if (getChild(getChild(paragraph, 'pPr'), 'shd')) {
        return false;
    }
    return !getAncestors(paragraph).some(({ localName }) => ['tc', 'txbxContent', 'sdtContent'].includes(localName));
};

/**
 * Which runs are hidden text (`w:vanish`, `w:specVanish`): set on the run, or else by its character style, or else by
 * its paragraph's style, or else by the document's defaults. Word doesn't show or print them, so they aren't sent to be
 * translated, where they could say anything to the model without the reader seeing it.
 */
const getHiddenRuns = (files: Files, parse: Parse) => {
    // Found through the main part's relationship, as Word and the preview find it, whatever its name.
    const name = getRelatedPart(files, parse, 'styles');
    const styles = new Map<string, { isHidden?: boolean; basedOn?: string }>();
    let isHiddenByDefault = false;
    // The styles of paragraphs and runs that name none
    let defaultParagraphStyle: string | undefined;
    let defaultCharacterStyle: string | undefined;
    if (files[name]) {
        const document = parse(name);
        for (const style of Array.from(document.getElementsByTagNameNS(WORD, 'style'))) {
            const id = style.getAttributeNS(WORD, 'styleId') || style.getAttribute('w:styleId');
            if (!id) {
                continue;
            }
            const isDefault = ['1', 'true', 'on'].includes(
                style.getAttributeNS(WORD, 'default') || style.getAttribute('w:default') || ''
            );
            const type = style.getAttributeNS(WORD, 'type') || style.getAttribute('w:type');
            if (isDefault && type === 'paragraph') {
                defaultParagraphStyle ??= id;
            } else if (isDefault && type === 'character') {
                defaultCharacterStyle ??= id;
            }
            const property = findProperty(getChild(style, 'rPr'), HIDING);
            styles.set(id, {
                isHidden: property ? isOn(property) : undefined,
                basedOn: getValue(getChild(style, 'basedOn')),
            });
        }
        const property = findProperty(getChild(document.getElementsByTagNameNS(WORD, 'rPrDefault')[0], 'rPr'), HIDING);
        isHiddenByDefault = property ? isOn(property) : false;
    }
    const isStyleHidden = (id: string | undefined) => {
        for (let depth = 0, current = id; current && depth < MAX_STYLE_DEPTH; depth++) {
            const style = styles.get(current);
            if (style?.isHidden !== undefined) {
                return style.isHidden;
            }
            current = style?.basedOn;
        }
        return undefined;
    };
    const background = getPageColor(files, parse);
    return (run: Element, paragraph: Element) => {
        const properties = getChild(run, 'rPr');
        if (isUnseenText(properties, paragraph, background)) {
            return true;
        }
        const own = findProperty(properties, HIDING);
        if (own) {
            return isOn(own);
        }
        return (
            isStyleHidden(getValue(getChild(properties, 'rStyle')) ?? defaultCharacterStyle) ??
            isStyleHidden(getValue(getChild(getChild(paragraph, 'pPr'), 'pStyle')) ?? defaultParagraphStyle) ??
            isHiddenByDefault
        );
    };
};

/**
 * Paragraphs Word doesn't show: in a hidden table row, in a hidden drawing (a text box), or in a footnote or endnote
 * that no reference in the text points to.
 */
const getHiddenParagraphs = (files: Files, parse: Parse) => {
    const { document } = getFolder(files, parse);
    const referenced = { footnote: new Set<string>(), endnote: new Set<string>() };
    if (files[document]) {
        for (const kind of ['footnote', 'endnote'] as const) {
            for (const reference of Array.from(parse(document).getElementsByTagNameNS(WORD, `${kind}Reference`))) {
                referenced[kind].add(reference.getAttributeNS(WORD, 'id') || reference.getAttribute('w:id') || '');
            }
        }
    }
    return (paragraph: Element) =>
        getAncestors(paragraph).some((ancestor) => {
            const name = ancestor.localName;
            if (name === 'footnote' || name === 'endnote') {
                const id = ancestor.getAttributeNS(WORD, 'id') || ancestor.getAttribute('w:id') || '';
                return !referenced[name].has(id);
            }
            if (name === 'tr') {
                return isOn(getChild(getChild(ancestor, 'trPr'), 'hidden'));
            }
            if (name === 'inline' || name === 'anchor') {
                const properties = getChild(ancestor, 'docPr');
                return ['1', 'true'].includes(properties?.getAttribute('hidden') ?? '');
            }
            return false;
        });
};

const WORD_FORMAT: OfficeFormat = {
    dialect: WORD_TEXT,
    /**
     * The main part, then the headers and footers its sections show and its footnotes and endnotes. Headers and footers
     * the document doesn't refer to, and comments, are never seen with the document, so they aren't translated.
     */
    findParts: (files, parse) => {
        const { document } = getFolder(files, parse);
        if (!files[document]) {
            return [document];
        }
        const relations = getRelations(files, parse, document);
        const settings = getRelatedPart(files, parse, 'settings');
        const hasEvenPages =
            Boolean(files[settings]) && isOn(parse(settings).getElementsByTagNameNS(WORD, 'evenAndOddHeaders')[0]);
        // A first-page header shows only in a section that has a first page of its own, and an even-page one only when
        // the document has even pages of their own.
        const isShown = (reference: Element) => {
            const kind = reference.getAttributeNS(WORD, 'type') || reference.getAttribute('w:type');
            if (kind === 'first') {
                return isOn(getChild(reference.parentNode as Element, 'titlePg'));
            }
            return kind !== 'even' || hasEvenPages;
        };
        const referenced = new Set(
            ['headerReference', 'footerReference'].flatMap((name) =>
                Array.from(parse(document).getElementsByTagNameNS(WORD, name))
                    .filter(isShown)
                    .map((reference) => reference.getAttributeNS(RELATIONSHIPS, 'id') || reference.getAttribute('r:id'))
            )
        );
        const others = relations
            .filter(({ id, type }) => NOTES.test(type) || (/\/(header|footer)$/.test(type) && referenced.has(id)))
            .map(({ target }) => target);
        return [document, ...[...new Set(others)].sort()];
    },
    getReadOptions: (files, parse) => ({
        isHidden: getHiddenRuns(files, parse),
        isHiddenParagraph: getHiddenParagraphs(files, parse),
    }),
    setLanguage: ({ files, documents, parse, store, touch }, { tag, code }) => {
        const kind = getKind(code);
        for (const [name, document] of documents) {
            setWordLanguage(document, tag, kind, false);
            touch(name);
        }
        const styles = getRelatedPart(files, parse, 'styles');
        if (files[styles]) {
            const document = parse(styles);
            setWordLanguage(document, tag, kind, true);
            store(styles, document);
        }
        const settings = getRelatedPart(files, parse, 'settings');
        if (files[settings]) {
            const document = parse(settings);
            for (const fonts of Array.from(document.getElementsByTagNameNS(WORD, 'themeFontLang'))) {
                fonts.setAttributeNS(WORD, `w:${kind}`, tag);
            }
            store(settings, document);
        }
    },
};

/** Throws a `LayoutError` that explains why, for files that aren't Word files of today. */
export const readWord = (data: Uint8Array<ArrayBuffer>, xml: XmlTools) => readOffice(data, xml, WORD_FORMAT);
