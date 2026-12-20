import type { Zippable } from 'fflate';
import { strFromU8, strToU8, zipSync } from 'fflate';

import { LayoutError } from '../errors';
import type { Dialect, OfficeParagraph, ReadOptions } from './paragraphs';
import { getPlainText, isInFallback, readParagraph, writeParagraph } from './paragraphs';
import type { Files } from './zip';
import { unpackOffice } from './zip';

export type { Files } from './zip';

export interface XmlTools {
    parse: (text: string) => Document;
    serialize: (node: Node) => string;
}

export const browserXml: XmlTools = {
    parse: (text) => new DOMParser().parseFromString(text, 'application/xml'),
    serialize: (node) => new XMLSerializer().serializeToString(node),
};

const ZIP = [0x50, 0x4b];
/** Files with a password, and Office files from before 2007, are of another kind. */
const COMPOUND_FILE = [0xd0, 0xcf, 0x11, 0xe0];
/** Pictures and the like are packed already: packing them again takes time and saves nothing. */
const PACKED = /\.(png|jpe?g|gif|emf|wmf|tiff?|bmp|webp|mp4|mov|wav|mp3|m4a|bin|ttf|odttf|fntdata|zip)$/i;

const startsWith = (data: Uint8Array<ArrayBuffer>, bytes: number[]) =>
    bytes.every((byte, index) => data[index] === byte);

/** `fr` becomes `fr-FR`, as Office writes languages, with the language's code alone beside it */
export const getLanguageTag = (language: string) => {
    try {
        const { language: code, region } = new Intl.Locale(language).maximize();
        return { code, tag: region ? `${code}-${region}` : code };
    } catch {
        return { code: language, tag: language };
    }
};

export interface OfficePackage {
    files: Files;
    documents: Map<string, Document>;
    /** Throws a `LayoutError` when it isn't XML. */
    parse: (name: string) => Document;
    store: (name: string, document: Document) => void;
    /** Writes one of the parts with text back when the file is saved. */
    touch: (name: string) => void;
}

export interface WrittenParagraph {
    paragraph: OfficeParagraph;
    part: string;
    translation: string;
}

export interface OfficeFormat {
    dialect: Dialect;
    /** The parts with text, in reading order. `parse` reads a part as XML, and throws when it isn't. */
    findParts: (files: Files, parse: (name: string) => Document) => string[];
    getReadOptions?: (files: Files, parse: (name: string) => Document) => ReadOptions;
    /** Marks the text as written in a language, for spelling and hyphenation: in the parts and their defaults. */
    setLanguage: (pack: OfficePackage, language: { tag: string; code: string }) => void;
    /** Before each save: what depends on the translations, such as text made to fit its box again */
    adjust?: (pack: OfficePackage, written: WrittenParagraph[]) => void;
}

export interface OfficeFile {
    paragraphs: OfficeParagraph[];
    originals: string[];
    /** A later, different one takes its place. */
    write: (index: number, translation: string, options: { isRightToLeft: boolean }) => void;
    /** A draft is quicker to make, because nothing in it is packed. */
    save: (options: { language?: string; isDraft?: boolean }) => Uint8Array<ArrayBuffer>;
}

/** Throws a `LayoutError` that explains why, for files that aren't Office files of today. */
export const readOffice = (data: Uint8Array<ArrayBuffer>, xml: XmlTools, format: OfficeFormat): OfficeFile => {
    if (startsWith(data, COMPOUND_FILE)) {
        throw new LayoutError('locked');
    }
    if (!startsWith(data, ZIP)) {
        throw new LayoutError('damaged');
    }
    // Within limits on entries and sizes, whatever the file declares (see `zip.ts`)
    const files = unpackOffice(data);
    // Browsers give back a document that says what is wrong, other parsers throw.
    const parse = (name: string) => {
        try {
            const document = xml.parse(strFromU8(files[name]));
            if (document.documentElement && !document.getElementsByTagName('parsererror').length) {
                return document;
            }
        } catch {
            // the same as a document that says so
        }
        throw new LayoutError('damaged');
    };
    const store = (name: string, document: Document) => {
        // Office reads the declaration, which serializers leave out.
        const declaration = /^<\?xml[^>]*\?>\s*/.exec(strFromU8(files[name]))?.[0] ?? '';
        files[name] = strToU8(
            declaration + xml.serialize(document).replace(/^<\?xml[^>]*\?>\s*/, '')
        ) as Uint8Array<ArrayBuffer>;
    };

    // While the file is read, each part is parsed once: finding the parts may read the main one already.
    const read = new Map<string, Document>();
    const parseOnce = (name: string) => {
        let document = read.get(name);
        if (!document) {
            document = parse(name);
            read.set(name, document);
        }
        return document;
    };

    const documents = new Map<string, Document>();
    const paragraphs: OfficeParagraph[] = [];
    const places: string[] = [];
    const options = format.getReadOptions?.(files, parseOnce);
    for (const name of format.findParts(files, parseOnce)) {
        if (!files[name] || documents.has(name)) {
            continue;
        }
        const document = parseOnce(name);
        documents.set(name, document);
        for (const element of Array.from(document.getElementsByTagNameNS(format.dialect.namespace, 'p'))) {
            // What Office doesn't show is never sent to be translated: it could say anything to the model unseen.
            if (isInFallback(element) || options?.isHiddenParagraph?.(element)) {
                continue;
            }
            const paragraph = readParagraph(element, xml.serialize, format.dialect, options);
            if (paragraph) {
                paragraphs.push(paragraph);
                places.push(name);
            }
        }
    }
    read.clear();
    if (!documents.size) {
        throw new LayoutError('damaged');
    }

    const written = new Map<number, string>();
    const changed = new Set<string>();
    const pack: OfficePackage = { files, documents, parse, store, touch: (name) => changed.add(name) };
    return {
        paragraphs,
        originals: paragraphs.map(({ plain }) => plain),
        write: (index, translation, options) => {
            const paragraph = paragraphs[index];
            if (!paragraph || translation === paragraph.source) {
                return;
            }
            // A translation that takes the place of another one is written from the original's runs again.
            const plain = getPlainText(paragraph, translation);
            if (written.get(index) === plain) {
                return;
            }
            written.set(index, plain);
            writeParagraph(paragraph, translation, options);
            changed.add(places[index]);
        },
        save: ({ language, isDraft = false }) => {
            format.adjust?.(
                pack,
                [...written].map(([index, translation]) => ({
                    paragraph: paragraphs[index],
                    part: places[index],
                    translation,
                }))
            );
            if (language) {
                format.setLanguage(pack, getLanguageTag(language));
            }
            for (const name of changed) {
                store(name, documents.get(name)!);
            }
            changed.clear();
            const entries: Zippable = {};
            for (const [name, bytes] of Object.entries(files)) {
                entries[name] = [bytes, { level: isDraft || PACKED.test(name) ? 0 : 6 }];
            }
            return zipSync(entries);
        },
    };
};
