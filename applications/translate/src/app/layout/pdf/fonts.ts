import { Blob as FontData, Face, Font as Shaper } from 'harfbuzzjs';

import type { Style } from './paragraphs';

const FILES: Record<string, () => URL> = {
    'sans-Regular': () => new URL('../assets/fonts/LiberationSans-Regular.ttf', import.meta.url),
    'sans-Bold': () => new URL('../assets/fonts/LiberationSans-Bold.ttf', import.meta.url),
    'sans-Italic': () => new URL('../assets/fonts/LiberationSans-Italic.ttf', import.meta.url),
    'sans-BoldItalic': () => new URL('../assets/fonts/LiberationSans-BoldItalic.ttf', import.meta.url),
    'serif-Regular': () => new URL('../assets/fonts/LiberationSerif-Regular.ttf', import.meta.url),
    'serif-Bold': () => new URL('../assets/fonts/LiberationSerif-Bold.ttf', import.meta.url),
    'serif-Italic': () => new URL('../assets/fonts/LiberationSerif-Italic.ttf', import.meta.url),
    'serif-BoldItalic': () => new URL('../assets/fonts/LiberationSerif-BoldItalic.ttf', import.meta.url),
    'mono-Regular': () => new URL('../assets/fonts/LiberationMono-Regular.ttf', import.meta.url),
    'mono-Bold': () => new URL('../assets/fonts/LiberationMono-Bold.ttf', import.meta.url),
    'mono-Italic': () => new URL('../assets/fonts/LiberationMono-Italic.ttf', import.meta.url),
    'mono-BoldItalic': () => new URL('../assets/fonts/LiberationMono-BoldItalic.ttf', import.meta.url),
};

type Look = Pick<Style, 'kind' | 'bold' | 'italic'>;

const getKey = ({ kind, bold, italic }: Look) =>
    `${kind}-${`${bold ? 'Bold' : ''}${italic ? 'Italic' : ''}` || 'Regular'}`;

export interface FontFile {
    /** Such as `LiberationSans-Bold` */
    name: string;
    data: Uint8Array<ArrayBuffer>;
    face: Face;
    shaper: Shaper;
    /** Characters the font has */
    known: ReadonlySet<number>;
}

/** Fonts that were loaded before, so that setting text needs no waiting. */
export class Fonts {
    private readonly load: (url: URL) => Promise<Uint8Array<ArrayBuffer>>;
    private readonly files = new Map<string, Promise<FontFile>>();
    private readonly ready = new Map<string, FontFile>();

    constructor(load: (url: URL) => Promise<Uint8Array<ArrayBuffer>>) {
        this.load = load;
    }

    async prepare(looks: Iterable<Look>) {
        await Promise.all([...new Set(Array.from(looks, getKey))].map((key) => this.bring(key)));
    }

    get(look: Look): FontFile {
        const file = this.ready.get(getKey(look));
        if (!file) {
            throw new Error(`Font ${getKey(look)} was not prepared`);
        }
        return file;
    }

    canShow(text: string, look: Look) {
        const { known } = this.get(look);
        return Array.from(text.normalize('NFC')).every(
            (char) => /[\s\p{C}]/u.test(char) || known.has(char.codePointAt(0)!)
        );
    }

    private async bring(key: string) {
        let file = this.files.get(key);
        if (!file) {
            file = this.load(FILES[key]()).then((data) => {
                const face = new Face(new FontData(data));
                const name = `Liberation${key[0].toUpperCase()}${key.slice(1)}`;
                return { name, data, face, shaper: new Shaper(face), known: new Set(face.collectUnicodes()) };
            });
            file.catch(() => this.files.delete(key));
            this.files.set(key, file);
        }
        this.ready.set(key, await file);
    }
}

type HarfBuzzSubset = Record<string, (...args: number[]) => number> & { memory: WebAssembly.Memory };

export type CutFont = (file: FontFile, glyphs: Iterable<number>) => Uint8Array<ArrayBuffer>;

const DROP_TABLE_TAG = 3;
const WITHOUT_HINTS = 0x1;
/** Glyph numbers are written into the PDF, so they have to stay. */
const KEEP_GLYPH_NUMBERS = 0x2;
const KEEP_MISSING_GLYPH = 0x40;
const WITHOUT_VARIANTS = 0x200;
const UNUSED_TABLES = 'GSUB GPOS GDEF BASE DSIG FFTM name post OS/2 cmap gasp'.split(' ');

export const loadFontCutter = async (wasm: BufferSource): Promise<CutFont> => {
    const { instance } = await WebAssembly.instantiate(wasm);
    const hb = instance.exports as HarfBuzzSubset;
    hb._initialize?.();
    const toTag = (name: string) => [...name].reduce((tag, char) => tag * 256 + char.charCodeAt(0), 0);

    return ({ name, data }, glyphs) => {
        const at = hb.malloc(data.length);
        new Uint8Array(hb.memory.buffer).set(data, at);
        const blob = hb.hb_blob_create(at, data.length, 2, 0, 0);
        const face = hb.hb_face_create(blob, 0);
        const input = hb.hb_subset_input_create_or_fail();
        const wanted = hb.hb_subset_input_glyph_set(input);
        for (const glyph of glyphs) {
            hb.hb_set_add(wanted, glyph);
        }
        const dropped = hb.hb_subset_input_set(input, DROP_TABLE_TAG);
        UNUSED_TABLES.forEach((table) => hb.hb_set_add(dropped, toTag(table)));
        hb.hb_subset_input_set_flags(input, WITHOUT_HINTS | KEEP_GLYPH_NUMBERS | KEEP_MISSING_GLYPH | WITHOUT_VARIANTS);
        const subset = hb.hb_subset_or_fail(face, input);
        if (!subset) {
            throw new Error(`Font ${name} could not be reduced`);
        }
        const result = hb.hb_face_reference_blob(subset);
        const start = hb.hb_blob_get_data(result, 0);
        const bytes = new Uint8Array(hb.memory.buffer).slice(start, start + hb.hb_blob_get_length(result));
        hb.hb_blob_destroy(result);
        hb.hb_face_destroy(subset);
        hb.hb_subset_input_destroy(input);
        hb.hb_face_destroy(face);
        hb.hb_blob_destroy(blob);
        hb.free(at);
        return bytes;
    };
};
