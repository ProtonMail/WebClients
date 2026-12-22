/** The PDF itself: PDFium reads pages (letters with position, size and colour; drawings; pictures) and renders them, pdf-lib
 * edits them. Both walk through a page's commands in the same order, so every letter PDFium reports can be traced to the
 * command that shows it, and exactly that command can be taken out. */
import {
    PDFArray,
    PDFDict,
    PDFDocument,
    PDFName,
    PDFNumber,
    PDFRawStream,
    PDFRef,
    PDFStream,
    PDFString,
    type PDFObject,
} from '@cantoo/pdf-lib';

import { LayoutError } from '../errors';
import { MAX_SIDE } from '../image/limits';
import { ContentLimit, concat, edit, getCodes, lead, parse, shows, type Command } from './content';
import { COVER_MARGIN, type Cover, Covers } from './covers';
import { apply, box, contains, inverse, mul, overlap, rect, type Matrix, type Rect } from './geometry';
import type { Link } from './links';
import { readLinks } from './links';
import { Originals } from './originals';
import { readOutline } from './outlines';
import type { Pdfium } from './pdfium';
import { decode, readStoredFont, type StoredFont } from './storedFonts';

const SHOW = new Set(['Tj', 'TJ', "'", '"']),
    PAINT = new Set(['f', 'F', 'f*', 'B', 'B*', 'b', 'b*', 'S', 's']);
const LINES = new Set(['l', 'c', 'v', 'y', 're']),
    JUMP = new Set(['Td', 'TD', 'Tm', 'T*', 'BT', 'ET', "'", '"']);
const LIGATURES: Record<string, string> = {
    ﬀ: 'ff',
    ﬁ: 'fi',
    ﬂ: 'fl',
    ﬃ: 'ffi',
    ﬄ: 'ffl',
    ﬅ: 'st',
    ﬆ: 'st',
    '\uf0de': 'fi',
    '\uf0df': 'fl',
}; // the last two: how fonts without a letter table, as old Macs wrote them, come out
const SIGNS = /symbol|ding|icon|awesome|emoji/i;
/**
 * The most letters a page is read letter by letter with. A dense page of small print has about 10,000; past this, a
 * page is translated as a picture. (An assumption, with room for tables and footnotes in small type.)
 */
const MAX_PAGE_CHARS = 50_000;
const TEXT = 1,
    PATH = 2,
    IMAGE = 3,
    SHADING = 4,
    FORM = 5;
/** Text smaller than this, in points, can't be read. */
const MIN_TEXT_SIZE = 2;
/** How far apart two colours may be, in each of red, green and blue, and still look the same */
const SAME_COLOR = 8;

const isSameColor = (a: number, b: number) =>
    [16, 8, 0].every((shift) => Math.abs(((a >> shift) & 0xff) - ((b >> shift) & 0xff)) <= SAME_COLOR);

export interface Font {
    name: string;
    bold: boolean;
    italic: boolean;
    mono: boolean;
    serif: boolean;
}
export interface Glyph {
    c: string;
    x0: number;
    x1: number;
    y: number;
    size: number;
    color: number;
    font: Font;
    op: number; // which command shows it
    space: boolean; // a gap that may read as a space comes before it
}
/** A page or a form (a drawing used inside a page): its commands, and which of them show text, paint or call a form. */
interface Holder {
    stream?: PDFStream;
    resources?: PDFDict;
    bytes: Uint8Array<ArrayBuffer>;
    commands: Command[];
    borrowed: boolean;
    texts: { at: number; font: Font; name: string; stored?: StoredFont }[];
    paints: number[];
    forms: { at: number; child: Holder }[];
    edits: Map<number, string>;
    gone: Set<number>;
}
interface Op {
    holder: Holder;
    at: number;
    skip?: number;
} // skip: how far the next command relies on this one having moved
interface Shown {
    op: number;
    /** Its place in the order things are painted on the page: of the form it is in, for text in a form */
    order: number;
    /** In a form, whose own shapes aren't known as backgrounds: its colour can't be compared with what is behind it. */
    isInForm: boolean;
    font: Font;
    mode: number;
    pdfiumFont: number;
    stored?: StoredFont;
    /** The part of the page where it is visible */
    window?: Rect;
}
export interface Page {
    number: number;
    width: number;
    height: number;
    glyphs: Glyph[];
    drawings: { rect: Rect; op?: number }[];
    images: Rect[];
    traced: boolean; // every text command was found
    root: Holder;
    ops: Op[];
    view: Matrix;
    links: Link[];
}

// TeX's fonts don't describe themselves, but their names have a system: CMR10, CMBX12, CMTT10, SFSS1000, LMRoman10…
const TEX = /^(?:cm|sf|ec)[a-z]{1,6}\d{1,4}$|^lm(?:roman|sans|mono)/;
const TEX_MONO = /^(?:cm|sf|ec)(?:tt|sltt|itt|vtt|tcsc)[a-z]*\d|^lmmono/;
const TEX_SANS = /^(?:cm|sf|ec)ss[a-z]*\d|^lmsans/;
const TEX_BOLD = /^(?:cm|sf|ec)(?:b|bx|ssbx|mib)[a-z]*\d|^nimbus.*-medi/;

const name = (s: string) => PDFName.of(s);
const fonts = new Map<string, Font>(); // equal fonts are the same object
function font(f: Font): Font {
    const key = `${f.name}|${f.bold}|${f.italic}|${f.mono}|${f.serif}`;
    return fonts.get(key) ?? (fonts.set(key, f), f);
}

/**
 * Whether a letter at `x`, on a baseline at `y`, is wholly outside the page. Its box is taken as reaching a font size
 * up from the baseline, a third of one down (descenders) and two wide: generous, so that no visible letter goes.
 */
const isOffPage = ({ width, height }: Pick<Page, 'width' | 'height'>, x: number, y: number, size: number) =>
    x + 2 * size <= 0 || x >= width || y + size / 3 <= 0 || y - size >= height;

const holder = (): Holder => ({
    bytes: new Uint8Array(),
    commands: [],
    borrowed: false,
    texts: [],
    paints: [],
    forms: [],
    edits: new Map(),
    gone: new Set(),
});
const touched = (h: Holder): boolean => h.edits.size > 0 || h.forms.some((f) => touched(f.child));
const pages = (d: PDFDocument) => {
    try {
        return d.getPageCount();
    } catch {
        return -1;
    }
};

function contents(c: PDFStream | PDFArray | undefined, limit: ContentLimit): Uint8Array<ArrayBuffer> {
    if (c instanceof PDFStream) {
        return decode(c, limit);
    }
    if (!c) {
        return new Uint8Array();
    }
    const parts: Uint8Array<ArrayBuffer>[] = [];
    for (let i = 0; i < c.size(); i++) {
        const s = c.lookup(i);
        if (s instanceof PDFStream) {
            parts.push(decode(s, limit), new Uint8Array([10]));
        }
    }
    return concat(parts);
}

function load(p: Pdfium, data: Uint8Array<ArrayBuffer>): [number, number] {
    const at = p.f.malloc!(data.length);
    // No memory left for it
    if (!at) {
        throw new LayoutError('damaged');
    }
    p.bytes().set(data, at);
    const doc = p.f.FPDF_LoadMemDocument!(at, data.length, 0);
    if (doc) {
        return [doc, at];
    }
    const why = p.f.FPDF_GetLastError!();
    p.f.free!(at);
    throw new LayoutError(why === 4 ? 'locked' : 'damaged');
}

/**
 * Pixels of one rendered page at most: 4096 × 4096, which is `MAX_SIDE` squared of `image/limits.ts`, so a
 * scanned page is never rendered larger than what its translation shrinks it to anyway. It is also the largest canvas
 * area commonly reported for Safari on iOS. As RGBA, that is 64 MB per picture. An A4 page (595 × 842 points) at the
 * scan resolution of 200 dpi is 3.9 megapixels and keeps its scale; an A0 page (2384 × 3370 points) is drawn at about
 * 1.45 instead of 2.78 pixels per point, and at 1.45 instead of the preview scale of 2.
 */
export const MAX_RENDER_PIXELS = MAX_SIDE * MAX_SIDE;
/**
 * Pixels of one side at most: the PDF reference makes 14,400 units the largest side of a page, which is 28,800 pixels at
 * the preview scale of 2 (`PREVIEW_SCALE`). Only a page of a crafted size is longer and thin enough to stay within
 * {@link MAX_RENDER_PIXELS}; a canvas that long would fail to be made.
 */
const MAX_RENDER_SIDE = 14_400 * 2;

/** The scale at which a page of `width` × `height` points stays within the limits above, and no more than `scale`. */
export const getRenderScale = (width: number, height: number, scale: number, maxPixels = MAX_RENDER_PIXELS) => {
    const area = width * height;
    // A page of no size, or one PDFium couldn't measure, renders as one pixel.
    if (!(area > 0) || !Number.isFinite(area)) {
        return Math.min(scale, 1);
    }
    return Math.min(scale, Math.sqrt(maxPixels / area), MAX_RENDER_SIDE / Math.max(width, height));
};

export class Viewer {
    readonly length: number;
    protected readonly p: Pdfium;
    protected readonly doc: number;
    private readonly memory: number;
    private readonly open = new Map<number, number>();

    constructor(p: Pdfium, data: Uint8Array<ArrayBuffer>) {
        [this.doc, this.memory] = load(p, data);
        this.p = p;
        this.length = p.f.FPDF_GetPageCount!(this.doc);
    }

    close(): void {
        for (const pg of this.open.values()) {
            this.p.f.FPDF_ClosePage!(pg);
        }
        this.p.f.FPDF_CloseDocument!(this.doc);
        this.p.f.free!(this.memory);
    }

    protected raw(n: number): number {
        let pg = this.open.get(n);
        if (!pg) {
            pg = this.p.f.FPDF_LoadPage!(this.doc, n);
            if (!pg) {
                throw new LayoutError('damaged');
            }
            this.open.set(n, pg);
        }
        return pg;
    }

    /** Pages stay in memory until this is called. */
    release(n: number): void {
        const pg = this.open.get(n);
        if (pg) {
            this.p.f.FPDF_ClosePage!(pg);
        }
        this.open.delete(n);
    }

    copy(): Uint8Array<ArrayBuffer> {
        const { p } = this,
            w = p.f.PDFiumExt_OpenFileWriter!(),
            ok = p.f.FPDF_SaveAsCopy!(this.doc, w, 3); // 3: without encryption
        const size = ok ? p.f.PDFiumExt_GetFileWriterSize!(w) : 0;
        if (!size) {
            throw new LayoutError('damaged');
        }
        const at = p.f.malloc!(size);
        if (!at) {
            p.f.PDFiumExt_CloseFileWriter!(w);
            throw new LayoutError('damaged');
        }
        p.f.PDFiumExt_GetFileWriterData!(w, at, size);
        const out = p.bytes().slice(at, at + size);
        p.f.free!(at);
        p.f.PDFiumExt_CloseFileWriter!(w);
        return out;
    }

    size(n: number): [number, number] {
        const pg = this.raw(n);
        return [this.p.f.FPDF_GetPageWidthF!(pg), this.p.f.FPDF_GetPageHeightF!(pg)];
    }

    /** At `scale` pixels per point, or less: never more than {@link MAX_RENDER_PIXELS}. */
    render(n: number, scale: number, notes = true) {
        const { f } = this.p,
            pg = this.raw(n),
            size = this.size(n),
            fit = getRenderScale(size[0], size[1], scale),
            [w, h] = size.map((v) => Math.max(1, Math.round(v * fit)));
        const at = f.malloc!(w * h * 4);
        if (!at) {
            throw new LayoutError('damaged');
        }
        const bitmap = f.FPDFBitmap_CreateEx!(w, h, 4, at, w * 4);
        if (!bitmap) {
            f.free!(at);
            throw new LayoutError('damaged');
        }
        f.FPDFBitmap_FillRect!(bitmap, 0, 0, w, h, 0xffffffff);
        f.FPDF_RenderPageBitmap!(bitmap, pg, 0, 0, w, h, 0, 0x10 | (notes ? 1 : 0)); // red first, as the browser wants it
        const pixels = new Uint8ClampedArray(this.p.bytes().subarray(at, at + w * h * 4));
        f.FPDFBitmap_Destroy!(bitmap);
        f.free!(at);
        return { width: w, height: h, pixels };
    }
}

export class Document extends Viewer {
    readonly file: PDFDocument;
    /** The fonts of the pages read so far */
    readonly originals = new Originals();
    private readonly seen = new Map<PDFObject, Font>();
    private readonly stored = new Map<PDFRef, StoredFont | undefined>();

    private constructor(p: Pdfium, data: Uint8Array<ArrayBuffer>, file: PDFDocument) {
        super(p, data);
        this.file = file;
    }

    static async open(p: Pdfium, data: Uint8Array<ArrayBuffer>): Promise<Document> {
        const first = new Viewer(p, data),
            parsed = async (d: Uint8Array<ArrayBuffer>) => {
                try {
                    return await PDFDocument.load(d, { updateMetadata: false, throwOnInvalidObject: false });
                } catch {
                    return undefined;
                }
            };
        // pdf-lib trusts the counts and offsets of what it loads: a file of 1 KB could make it take gigabytes, or walk
        // a page tree without end. It only ever reads PDFium's own copy, written again from what PDFium read within its
        // limits, without encryption, object streams or the file's own cross-reference sizes.
        try {
            data = first.copy();
        } catch (error) {
            first.close();
            throw error;
        }
        const file = await parsed(data);
        first.close();
        if (!file || !first.length || pages(file) !== first.length) {
            throw new LayoutError('damaged');
        }
        return new Document(p, data, file);
    }

    page(n: number): Page {
        const { f, out } = this.p,
            pd = this.raw(n),
            node = this.file.getPages()[n]!.node;
        f.FPDF_GetPageBoundingBox!(pd, out);
        const [left, top, right, bottom] = [0, 1, 2, 3].map((i) => this.p.float(i));
        const turn = f.FPDFPage_GetRotation!(pd) & 3,
            w = right - left,
            h = top - bottom;
        const [width, height] = turn % 2 ? [h, w] : [w, h];
        const uprights: Matrix[] = [
            [1, 0, 0, 1, -left, -bottom],
            [0, -1, 1, 0, -bottom, right],
            [-1, 0, 0, -1, right, top],
            [0, 1, -1, 0, top, -left],
        ];
        const up = uprights[turn]!;
        const view = mul(up, [1, 0, 0, -1, 0, height]);
        let root: Holder;
        // A page with more commands than it may have (see `ContentLimit`) is translated as a picture, as is a damaged
        // one: its commands are unknown, so none of its text can be traced.
        const limit = new ContentLimit();
        try {
            root = this.walk(undefined, contents(node.Contents(), limit), node.Resources(), 0, limit);
        } catch {
            root = holder();
        }
        const page: Page = {
            number: n,
            width,
            height,
            glyphs: [],
            drawings: [],
            images: [],
            traced: true,
            root,
            ops: [],
            view,
            links: readLinks(node.Annots(), view),
        };
        const known = new Map<number, Shown>();
        const covers: Cover[] = [];
        this.match(page, root, pd, false, view, known, covers);
        this.letters(page, pd, view, known, covers);
        return page;
    }

    private walk(
        stream: PDFStream | undefined,
        bytes: Uint8Array<ArrayBuffer>,
        resources: PDFDict | undefined,
        depth: number,
        limit: ContentLimit,
        borrowed = false
    ): Holder {
        const h: Holder = { ...holder(), stream, resources, bytes, commands: parse(bytes, limit), borrowed };
        const faces = resources?.lookupMaybe(name('Font'), PDFDict),
            objects = resources?.lookupMaybe(name('XObject'), PDFDict);
        let now: Omit<Holder['texts'][number], 'at'> | undefined,
            drawn = false;
        const saved: (typeof now)[] = [];
        h.commands.forEach((c, at) => {
            const { op } = c;
            if (SHOW.has(op)) {
                if (now && shows(c)) {
                    h.texts.push({ at, ...now });
                }
            } else if (LINES.has(op)) {
                drawn = true;
            } else if (PAINT.has(op)) {
                if (drawn) {
                    h.paints.push(at);
                }
                drawn = false;
            } else if (op === 'n') {
                drawn = false;
            } else if (op === 'q') {
                saved.push(now);
            } else if (op === 'Q') {
                now = saved.length ? saved.pop() : now;
            } else if (op === 'Tf' && c.args[0]?.kind === 'name') {
                const key = name(c.args[0].value);
                now = {
                    name: c.args[0].value,
                    font: this.style(faces?.lookup(key)),
                    stored: this.getStoredFont(faces?.get(key)),
                };
            } else if (op === 'Do' && depth < 12 && c.args[0]?.kind === 'name') {
                const x = objects?.lookup(name(c.args[0].value));
                if (x instanceof PDFStream && x.dict.lookup(name('Subtype')) === name('Form')) {
                    const own = x.dict.lookupMaybe(name('Resources'), PDFDict);
                    h.forms.push({
                        at,
                        child: this.walk(x, decode(x, limit), own ?? resources, depth + 1, limit, !own),
                    });
                }
            }
        });
        return h;
    }

    private getStoredFont(ref: PDFObject | undefined): StoredFont | undefined {
        if (!(ref instanceof PDFRef)) {
            return undefined;
        }
        if (!this.stored.has(ref)) {
            let made: StoredFont | undefined;
            try {
                const dict = this.file.context.lookup(ref);
                made = dict instanceof PDFDict ? readStoredFont(dict, ref) : undefined;
            } catch {
                // a broken font: the text is set in another
            }
            this.stored.set(ref, made);
        }
        return this.stored.get(ref);
    }

    /** All letters as wide as each other: a typewriter font, whatever it says about itself. */
    private hasOneWidth(f: PDFDict): boolean {
        const all = f.lookup(name('Widths'));
        const widths =
            all instanceof PDFArray
                ? all.asArray().flatMap((w) => {
                      const v = this.file.context.lookup(w);
                      return v instanceof PDFNumber && v.asNumber() > 0 ? v.asNumber() : [];
                  })
                : [];
        // Figures have one width in most fonts: ten are not enough to tell.
        return widths.length > 12 && widths.every((w) => Math.abs(w - widths[0]) < 1);
    }

    private style(f: PDFObject | undefined): Font {
        if (!(f instanceof PDFDict)) {
            return font({ name: '', bold: false, italic: false, mono: false, serif: false });
        }
        const had = this.seen.get(f);
        if (had) {
            return had;
        }
        const inner = f.lookup(name('DescendantFonts')),
            d0 = inner instanceof PDFArray ? inner.lookup(0) : f;
        const d = d0 instanceof PDFDict ? d0.lookup(name('FontDescriptor')) : undefined,
            desc = d instanceof PDFDict ? d : undefined;
        const num = (k: string) => {
            const v = desc?.lookup(name(k));
            return v instanceof PDFNumber ? v.asNumber() : 0;
        };
        const named = f.lookup(name('BaseFont')) ?? desc?.lookup(name('FontName')),
            full = named instanceof PDFName ? named.decodeText() : '';
        const label = full.slice(full.indexOf('+') + 1),
            low = label.toLowerCase(),
            flags = num('Flags'),
            has = (...w: string[]) => w.some((x) => low.includes(x));
        const made = font({
            name: label,
            bold:
                !!(flags & (1 << 18)) ||
                num('FontWeight') >= 600 ||
                has('bold', 'black', 'heavy', '-bd') ||
                TEX_BOLD.test(low),
            italic: !!(flags & 64) || num('ItalicAngle') !== 0 || has('italic', 'oblique'),
            mono:
                !!(flags & 1) || has('mono', 'courier', 'consol', 'menlo') || TEX_MONO.test(low) || this.hasOneWidth(f),
            serif: !!(flags & 2) || has('times', 'georgia', 'garamond') || (TEX.test(low) && !TEX_SANS.test(low)),
        });
        this.seen.set(f, made);
        return made;
    }

    /** Line PDFium's objects up with the commands, kind by kind. */
    private match(
        p: Page,
        h: Holder,
        raw: number,
        form: boolean,
        view: Matrix,
        known: Map<number, Shown>,
        covers: Cover[],
        window?: Rect,
        formOrder = 0
    ): void {
        const { f, out } = this.p,
            count = form ? f.FPDFFormObj_CountObjects! : f.FPDFPage_CountObjects!,
            get = form ? f.FPDFFormObj_GetObject! : f.FPDFPage_GetObject!;
        const found: Record<number, number[]> = {};
        // Objects come in the order they are painted: text in a form takes the place of its form.
        const orderOf = new Map<number, number>();
        for (let i = 0, n = count(raw); i < n; i++) {
            const o = get(raw, i);
            (found[f.FPDFPageObj_GetType!(o)] ??= []).push(o);
            orderOf.set(o, form ? formOrder : i);
        }
        const texts = found[TEXT] ?? [],
            paints = found[PATH] ?? [],
            forms = found[FORM] ?? [];
        const bounds = (o: number) => {
            f.FPDFPageObj_GetBounds!(o, out, out + 4, out + 8, out + 12);
            return box(view, this.p.float(0), this.p.float(1), this.p.float(2), this.p.float(3));
        };
        const matrix = (o: number): Matrix => {
            f.FPDFPageObj_GetMatrix!(o, out);
            return [
                this.p.float(0),
                this.p.float(1),
                this.p.float(2),
                this.p.float(3),
                this.p.float(4),
                this.p.float(5),
            ];
        };
        for (const o of found[IMAGE] ?? []) {
            p.images.push(bounds(o));
        }
        if (!form) {
            this.findCovers(found, orderOf, bounds, matrix, covers);
        }
        const same = paints.length === h.paints.length;
        paints.forEach((o, k) =>
            p.drawings.push({ rect: bounds(o), op: same ? p.ops.push({ holder: h, at: h.paints[k]! }) - 1 : undefined })
        );
        if (texts.length !== h.texts.length || forms.length !== h.forms.length) {
            p.traced = false;
            return;
        }
        const first = p.ops.length,
            places = texts.map((o, k) => {
                const m = matrix(o);
                f.FPDFTextObj_GetFontSize!(o, out);
                const size = this.p.float(0);
                known.set(o, {
                    op: p.ops.push({ holder: h, at: h.texts[k]!.at }) - 1,
                    order: orderOf.get(o)!,
                    isInForm: form,
                    font: h.texts[k]!.font,
                    mode: f.FPDFTextObj_GetTextRenderMode!(o),
                    pdfiumFont: f.FPDFTextObj_GetFont!(o),
                    stored: h.texts[k]!.stored,
                    window: this.getWindow(o, view, window),
                });
                return { m, size };
            });
        for (let k = 0; k + 1 < texts.length; k++) {
            const a = h.texts[k]!.at,
                z = h.texts[k + 1]!.at;
            let jumps = JUMP.has(h.commands[z]!.op),
                own = 0;
            for (let i = a + 1; i <= z && !jumps; i++) {
                if (i < z && JUMP.has(h.commands[i]!.op)) {
                    jumps = true;
                }
                own += lead(h.commands[i]!);
            }
            const { m: u, size } = places[k]!,
                { m: v, size: next } = places[k + 1]!,
                det = u[0] * u[3] - u[1] * u[2];
            if (jumps || !det || !size) {
                continue;
            }
            // minus what the commands that stay move by themselves before they show anything
            const way = ((u[3] * (v[4] - u[4]) - u[2] * (v[5] - u[5])) / det) * 1000;
            p.ops[first + k]!.skip = (way + own * next) / size;
        }
        forms.forEach((o, k) =>
            this.match(
                p,
                h.forms[k]!.child,
                o,
                true,
                mul(matrix(o), view),
                known,
                covers,
                this.getWindow(o, view, window),
                orderOf.get(o)!
            )
        );
    }

    /**
     * What the page paints that text can lie on or under: pictures, gradients, forms and filled shapes. Only those of
     * the page itself, not of what is inside its forms. A shape hides what is under it only if it is an opaque rectangle,
     * filled, that no clip path cuts.
     */
    private findCovers(
        found: Record<number, number[]>,
        orderOf: Map<number, number>,
        bounds: (o: number) => Rect,
        matrix: (o: number) => Matrix,
        covers: Cover[]
    ) {
        const { f, out } = this.p;
        const isOpaque = (o: number) => f.FPDFPageObj_HasTransparency!(o) === 0;
        // A form's colour isn't known: text painted on it isn't compared with the page's.
        for (const o of [...(found[IMAGE] ?? []), ...(found[SHADING] ?? []), ...(found[FORM] ?? [])]) {
            covers.push({ rect: bounds(o), order: orderOf.get(o)!, isOpaque: false });
        }
        for (const o of found[PATH] ?? []) {
            if (!f.FPDFPath_GetDrawMode!(o, out, out + 4) || this.p.int(0) === 0) {
                continue;
            } // not filled: lines only
            const rect = bounds(o);
            // Before the colour is read: `out` is shared, and this writes to it.
            const isRectangle = this.isRectangle(o, matrix(o));
            // Cut by a clip path, it fills only a part of its box, which isn't worked out here.
            const clip = f.FPDFPageObj_GetClipPath!(o);
            const isClipped = clip !== 0 && f.FPDFClipPath_CountPaths!(clip) > 0;
            if (isClipped || !isRectangle || !f.FPDFPageObj_GetFillColor!(o, out, out + 4, out + 8, out + 12)) {
                covers.push({ rect, order: orderOf.get(o)!, isOpaque: false });
                continue;
            }
            const color = (this.p.int(0) << 16) + (this.p.int(1) << 8) + this.p.int(2);
            const alpha = this.p.int(3);
            covers.push({ rect, order: orderOf.get(o)!, color, isOpaque: alpha === 255 && isOpaque(o) });
        }
    }

    /** A path that is one upright rectangle: then its box is what it fills. */
    private isRectangle(o: number, m: Matrix) {
        const { f, out } = this.p;
        const count = f.FPDFPath_CountSegments!(o);
        if (m[1] !== 0 || m[2] !== 0 || count < 4 || count > 5) {
            return false;
        }
        const xs: number[] = [],
            ys: number[] = [];
        for (let i = 0; i < count; i++) {
            if (!f.FPDFPathSegment_GetPoint!(f.FPDFPath_GetPathSegment!(o, i), out, out + 4)) {
                return false;
            }
            xs.push(this.p.float(0));
            ys.push(this.p.float(1));
        }
        const near = (a: number, b: number) => Math.abs(a - b) < 0.01;
        const [left, right, bottom, top] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
        return xs.every((x, i) => (near(x, left) || near(x, right)) && (near(ys[i]!, bottom) || near(ys[i]!, top)));
    }

    /**
     * Whether a letter can't be seen: an opaque rectangle or picture painted after it covers it, or it has the colour
     * of what lies right under it (the page, white, when nothing does).
     */
    private isCovered(glyph: Rect, color: number | undefined, shown: Shown, near: Cover[]) {
        let below: Cover | undefined;
        for (const cover of near) {
            if (!contains(cover.rect, glyph, COVER_MARGIN)) {
                continue;
            }
            if (cover.order > shown.order) {
                if (cover.isOpaque) {
                    return true;
                }
            } else if (cover.order < shown.order && (!below || cover.order > below.order)) {
                below = cover;
            }
        }
        // Text in a form can lie on the form's own shapes, which aren't known here; outlined text, on anything.
        if (shown.isInForm || color === undefined) {
            return false;
        }
        const background = below ? below.color : 0xffffff;
        return background !== undefined && isSameColor(background, color);
    }

    /** Text can be cut off, as when only a part of a page was placed into another. */
    private getWindow(object: number, view: Matrix, outer?: Rect): Rect | undefined {
        const { f, out } = this.p,
            clip = f.FPDFPageObj_GetClipPath!(object),
            count = clip ? Math.max(f.FPDFClipPath_CountPaths!(clip), 0) : 0;
        let all = outer;
        for (let i = 0; i < count; i++) {
            const xs: number[] = [],
                ys: number[] = [];
            for (let k = 0, n = f.FPDFClipPath_CountPathSegments!(clip, i); k < n; k++) {
                f.FPDFPathSegment_GetPoint!(f.FPDFClipPath_GetPathSegment!(clip, i, k), out, out + 4);
                xs.push(this.p.float(0));
                ys.push(this.p.float(1));
            }
            if (xs.length) {
                const own = box(view, Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys));
                all = all ? overlap(all, own) : own;
            }
        }
        return all;
    }

    private letters(p: Page, raw: number, view: Matrix, known: Map<number, Shown>, all: Cover[]): void {
        const covers = new Covers(all);
        const { f, out } = this.p,
            tp = f.FPDFText_LoadPage!(raw),
            flat: Matrix = [view[0], view[1], view[2], view[3], 0, 0];
        const shownBy = new Map<Shown, Glyph[]>(),
            stretched = new Set<Shown>();
        let space = false;
        const count = f.FPDFText_CountChars!(tp);
        // More letters than a page of text has: translated as a picture, without reading each one.
        if (count > MAX_PAGE_CHARS) {
            p.traced = false;
            f.FPDFText_ClosePage!(tp);
            return;
        }
        for (let i = 0, n = count; i < n; i++) {
            const u = f.FPDFText_GetUnicode!(tp, i);
            if (f.FPDFText_IsGenerated!(tp, i) === 1) {
                space ||= u === 32;
                continue;
            }
            const shown = f.FPDFText_GetTextObject!(tp, i),
                k = known.get(shown);
            if (!k || k.mode >= 3) {
                continue;
            } // hidden (the text layer of a scan) or used as a stencil
            f.FPDFText_GetMatrix!(tp, i, out);
            const a = mul([this.p.float(0), this.p.float(1), this.p.float(2), this.p.float(3), 0, 0], flat);
            const points = f.FPDFText_GetFontSize!(tp, i),
                size = points * Math.hypot(a[2], a[3]);
            if (Math.abs(a[1]) > 0.01 * Math.hypot(a[0], a[1]) || a[0] <= 0 || a[3] >= 0 || size < MIN_TEXT_SIZE) {
                continue;
            } // turned or mirrored text stays as it is
            if (Math.abs(Math.hypot(a[0], a[1]) / Math.hypot(a[2], a[3]) - 1) > 0.02) {
                stretched.add(k);
            }
            f.FPDFText_GetCharOrigin!(tp, i, out, out + 8);
            const [x0, y] = apply(view, this.p.double(0), this.p.double(1));
            if (k.window && !contains(k.window, rect(x0, y, x0, y), size)) {
                continue;
            } // cut off: invisible
            if (isOffPage(p, x0, y, size)) {
                continue;
            } // nobody sees it, but it would steer the translation
            f.FPDFText_GetFillColor!(tp, i, out, out + 4, out + 8, out + 12);
            const fillAlpha = this.p.int(3);
            const color = (this.p.int(0) << 16) + (this.p.int(1) << 8) + this.p.int(2);
            // Without any colour: as invisible as off the page. Filled (0), outlined (1), or both (2).
            const strokeAlpha =
                k.mode === 0 ? 0 : (f.FPDFText_GetStrokeColor!(tp, i, out, out + 4, out + 8, out + 12), this.p.int(3));
            if (
                (k.mode !== 1 && fillAlpha === 0 && (k.mode === 0 || strokeAlpha === 0)) ||
                (k.mode === 1 && strokeAlpha === 0)
            ) {
                continue;
            }
            const last = p.glyphs.at(-1),
                half = last?.op === k.op && Math.abs(last.x0 - x0) + Math.abs(last.y - y) < 0.01; // of a ligature (fi)
            let x1: number;
            if (
                !half &&
                f.FPDFFont_GetGlyphWidth!(f.FPDFTextObj_GetFont!(shown), u, points, out) &&
                this.p.float(0) > 0
            ) {
                x1 = x0 + this.p.float(0) * a[0];
            } else {
                // the box around the letter: too wide if it leans
                f.FPDFText_GetLooseCharBox!(tp, i, out);
                x1 = box(view, this.p.float(0), this.p.float(3), this.p.float(2), this.p.float(1)).x1;
            }
            // Under an opaque shape painted later, or the colour of what is behind it: nobody sees it.
            const letter = rect(x0, y - size, Math.max(x1, x0), y);
            const near = covers.near(letter);
            // More shapes over its letters than can be checked: translated as a picture, as a page of too many letters.
            if (!near) {
                p.traced = false;
                f.FPDFText_ClosePage!(tp);
                return;
            }
            if (this.isCovered(letter, k.mode === 0 ? color : undefined, k, near)) {
                continue;
            }
            let c = u > 0 && u < 0x110000 ? String.fromCodePoint(u) : '�';
            if (f.FPDFText_IsHyphen!(tp, i) === 1 || u === 2 || u === 0xfffe || u === 0x2010) {
                c = '-';
            }
            if (half) {
                last.c += c;
                last.x1 = Math.max(last.x1, x1);
                continue;
            }
            const face = k.mode === 2 && !k.font.bold ? font({ ...k.font, bold: true }) : k.font; // filled and outlined: how some programs fake bold
            const glyph: Glyph = {
                c: c >= '\uf000' && c <= '\uf0ff' && SIGNS.test(face.name) ? c : (LIGATURES[c] ?? c),
                x0,
                x1: Math.max(x1, x0),
                y,
                size,
                color,
                font: face,
                op: k.op,
                space,
            };
            p.glyphs.push(glyph);
            const own = shownBy.get(k) ?? [];
            own.push(glyph);
            shownBy.set(k, own);
            space = false;
        }
        for (const [shown, glyphs] of shownBy) {
            const { font: face, stored, pdfiumFont, op } = shown,
                { holder: h, at } = p.ops[op]!,
                codes = stored && !stretched.has(shown) ? getCodes(h.bytes, h.commands[at]!, stored.codeSize) : [];
            // Otherwise PDFium left some out or, in right-to-left text, sorted them: it isn't clear which is which.
            const isInOrder = glyphs.every((g, i) => !i || g.x0 > glyphs[i - 1]!.x0 - g.size * 0.1);
            if (stored && codes.length === glyphs.length && isInOrder) {
                // PDFium has another character for hyphens at the end of a line, and doesn't know its width.
                glyphs.forEach((g, i) => {
                    if (g.c === '-') {
                        g.x1 = g.x0 + (stored.getWidth(codes[i]!) / 1000) * g.size;
                    }
                });
                this.originals.note(face, stored, glyphs, codes, (c, code) =>
                    stored.drawn ? stored.drawn(code) : readOutline(this.p, pdfiumFont, c)
                );
            }
        }
        // InDesign hides a space behind every ligature.
        p.glyphs = p.glyphs.filter((g, i) => {
            const before = p.glyphs[i - 1];
            const isHidden = before && before.c.length > 1 && before.op === g.op && g.x0 < before.x1 - g.size * 0.1;
            return g.c !== ' ' || !isHidden;
        });
        f.FPDFText_ClosePage!(tp);
    }

    /** Take commands out of a page and draw on top of what is left. The drawing's coordinates count from the bottom left
     * corner of the page as seen. */
    rewrite(
        p: Page,
        gone: Set<number>,
        drawing: Uint8Array<ArrayBuffer>,
        added: Record<string, Record<string, PDFRef>>
    ): void {
        for (const i of gone) {
            const { holder: h, at, skip } = p.ops[i]!,
                c = h.commands[at]!,
                raw = (k: number) => String.fromCharCode(...h.bytes.subarray(c.args[k]!.from, c.args[k]!.to));
            h.gone.add(at);
            if (PAINT.has(c.op)) {
                h.edits.set(at, 'n');
                continue;
            }
            const mend = c.op === '"' ? [`${raw(0)} Tw ${raw(1)} Tc`] : [];
            if (c.op === "'" || c.op === '"') {
                mend.push('T*');
            }
            if (skip !== undefined && Math.abs(skip) > 0.01) {
                mend.push(`[${(-skip).toFixed(3)}] TJ`);
            }
            h.edits.set(at, mend.join(' '));
        }
        const node = this.file.getPages()[p.number]!.node,
            { body, resources } = this.edited(p.root, added.Font);
        for (const [kind, items] of Object.entries(added)) {
            const all = this.copied(resources.lookupMaybe(name(kind), PDFDict));
            for (const [k, v] of Object.entries(items)) {
                all.set(name(k), v);
            }
            resources.set(name(kind), all);
        }
        const back = inverse(mul(p.view, [1, 0, 0, -1, 0, p.height]))
                .map((v) => v.toFixed(5))
                .join(' '),
            utf = new TextEncoder();
        let opened = 0;
        for (const c of p.root.commands) {
            if (c.op === 'q') {
                opened++;
            } else if (c.op === 'Q') {
                opened--;
            }
        }
        node.set(
            name('Contents'),
            this.stream(
                concat([
                    utf.encode('q\n'),
                    body,
                    utf.encode('\nQ'.repeat(1 + Math.max(opened, 0)) + `\nq ${back} cm\n`),
                    drawing,
                    utf.encode('\nQ'),
                ])
            )
        );
        node.set(name('Resources'), resources);
    }

    stream(bytes: Uint8Array<ArrayBuffer>, dict: Record<string, string | number> = {}): PDFRef {
        return this.file.context.register(this.file.context.flateStream(bytes, dict));
    }

    private copied(d: PDFDict | undefined): PDFDict {
        const out = this.file.context.obj({});
        for (const [k, v] of d?.entries() ?? []) {
            out.set(k, v);
        }
        return out;
    }

    /** A holder's commands after the edits. A changed form is copied first: other pages may use the same one. */
    private edited(h: Holder, fresh?: Record<string, PDFRef>) {
        const resources = this.copied(h.resources);
        for (const { at, child } of h.forms) {
            if (!touched(child)) {
                continue;
            }
            const { body, resources: inner } = this.edited(child),
                ref = this.stream(body),
                made = this.file.context.lookup(ref, PDFStream);
            for (const [k, v] of child.stream!.dict.entries()) {
                if (!['/Length', '/Filter', '/DecodeParms', '/Resources'].includes(k.toString())) {
                    made.dict.set(k, v);
                }
            }
            made.dict.set(name('Resources'), inner);
            const objects = this.copied(resources.lookupMaybe(name('XObject'), PDFDict)),
                label = `Tr${ref.objectNumber}`;
            objects.set(name(label), ref);
            resources.set(name('XObject'), objects);
            h.edits.set(at, `/${label} Do`);
        }
        this.dropFonts(h, resources, fresh);
        return { body: edit(h.bytes, h.commands, h.edits), resources };
    }

    /** Fonts that only the old text used needn't stay in the file. */
    private dropFonts(h: Holder, resources: PDFDict, fresh?: Record<string, PDFRef>): void {
        const all = resources.lookupMaybe(name('Font'), PDFDict);
        if (!all || !h.gone.size || h.borrowed || h.forms.some((f) => f.child.borrowed)) {
            return;
        }
        // Written as the file has it, with the slash: decoded, `/Arial#20Bold` would become `/Arial Bold`, two words.
        const kept = new Set(h.texts.filter((t) => !h.gone.has(t.at)).map((t) => name(t.name))),
            first = Object.keys(fresh ?? {})[0],
            stand = [...kept][0]?.asString() ?? (first === undefined ? undefined : name(first).asString());
        if (!stand) {
            return;
        }
        h.commands.forEach((c, at) => {
            // the size a Tf sets still counts for the gaps left behind
            if (
                c.op === 'Tf' &&
                c.args[0]?.kind === 'name' &&
                c.args[1]?.kind === 'number' &&
                !kept.has(name(c.args[0].value))
            ) {
                h.edits.set(at, `${stand} ${c.args[1].value} Tf`);
            }
        });
        const left = this.copied(undefined);
        for (const [k, v] of all.entries()) {
            if (kept.has(k)) {
                left.set(k, v);
            }
        }
        resources.set(name('Font'), left);
    }

    /** A scanned page: the picture takes the place of everything on it, the hidden text in the old language included. */
    replaceWithPicture(p: Page, jpeg: Uint8Array<ArrayBuffer>, w: number, h: number): void {
        const dict = this.file.context.obj({
            Type: 'XObject',
            Subtype: 'Image',
            Width: w,
            Height: h,
            ColorSpace: 'DeviceRGB',
            BitsPerComponent: 8,
            Filter: 'DCTDecode',
        });
        const ref = this.file.context.register(PDFRawStream.of(dict, jpeg));
        p.root = holder();
        this.rewrite(
            p,
            new Set(),
            new TextEncoder().encode(`${p.width.toFixed(4)} 0 0 ${p.height.toFixed(4)} 0 0 cm /Scan Do`),
            { XObject: { Scan: ref } }
        );
    }

    /** The start of font names that no page uses. A PDF translated before has fonts from the last time. */
    getFreeFontPrefix(): string {
        const taken = new Set<string>();
        for (const page of this.file.getPages()) {
            const all = page.node.Resources()?.lookupMaybe(name('Font'), PDFDict);
            all?.keys().forEach((key) => taken.add(key.decodeText().replace(/\d+$/, '')));
        }
        let round = 0;
        while (taken.has(`Tr${round}F`)) {
            round++;
        }
        return `Tr${round}F`;
    }

    async save(language: string): Promise<Uint8Array<ArrayBuffer>> {
        const { context, catalog } = this.file;
        catalog.set(name('Lang'), PDFString.of(language));
        // what nothing points to any more goes, the old text included
        const reached = new Set<PDFObject>(),
            todo: PDFObject[] = [context.trailerInfo.Root, context.trailerInfo.Info].filter((x) => !!x);
        while (todo.length) {
            let x: PDFObject | undefined = todo.pop()!;
            if (reached.has(x)) {
                continue;
            }
            reached.add(x);
            if (x instanceof PDFRef) {
                x = context.lookup(x);
            }
            if (x instanceof PDFStream) {
                x = x.dict;
            }
            if (x instanceof PDFDict) {
                for (const [k, v] of x.entries()) {
                    if (v instanceof PDFNumber && v.asNumber() >= 2 ** 63) {
                        x.set(k, PDFNumber.of(v.asNumber() - 2 ** 64));
                    } else {
                        todo.push(v);
                    }
                }
            } // some Mac PDFs store negative numbers like this
            else if (x instanceof PDFArray) {
                x.asArray().forEach((item) => todo.push(item));
            }
        }
        for (const [ref] of context.enumerateIndirectObjects()) {
            if (!reached.has(ref)) {
                context.delete(ref);
            }
        }
        // Object streams make the file smaller, but PDF/A-1 forbids them: pdf-lib refuses them, before it writes anything,
        // for a file that says it is PDF/A-1, which is then saved without them.
        const save = (useObjectStreams: boolean) =>
            this.file.save({ useObjectStreams, addDefaultPage: false, updateFieldAppearances: false });
        try {
            return await save(true);
        } catch {
            return save(false);
        }
    }
}
