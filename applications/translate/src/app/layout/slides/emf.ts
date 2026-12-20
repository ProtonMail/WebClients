/**
 * EMF pictures as SVG, for pptx-svg to draw. Charts pasted from Excel and drawings from Office are often EMF, and the
 * converter pptx-svg brings leaves out what places most of their parts: the world transform, the window and viewport,
 * clipping, lines in several parts. This draws the GDI records of a file, which the EMF+ files of Office have as well
 * ("dual"); a file with EMF+ records only, or one it can't read, is left to pptx-svg.
 *
 * Everything is placed in device units, as the file draws, and the SVG's view box is the picture's frame.
 */

const RECORD = {
    HEADER: 1,
    POLYBEZIER: 2,
    POLYGON: 3,
    POLYLINE: 4,
    POLYBEZIERTO: 5,
    POLYLINETO: 6,
    POLYPOLYLINE: 7,
    POLYPOLYGON: 8,
    SETWINDOWEXTEX: 9,
    SETWINDOWORGEX: 10,
    SETVIEWPORTEXTEX: 11,
    SETVIEWPORTORGEX: 12,
    EOF: 14,
    SETMAPMODE: 17,
    SETBKMODE: 18,
    SETPOLYFILLMODE: 19,
    SETTEXTALIGN: 22,
    SETTEXTCOLOR: 24,
    SETBKCOLOR: 25,
    MOVETOEX: 27,
    INTERSECTCLIPRECT: 30,
    SAVEDC: 33,
    RESTOREDC: 34,
    SETWORLDTRANSFORM: 35,
    MODIFYWORLDTRANSFORM: 36,
    SELECTOBJECT: 37,
    CREATEPEN: 38,
    CREATEBRUSHINDIRECT: 39,
    DELETEOBJECT: 40,
    ELLIPSE: 42,
    RECTANGLE: 43,
    ROUNDRECT: 44,
    LINETO: 54,
    BEGINPATH: 59,
    ENDPATH: 60,
    CLOSEFIGURE: 61,
    FILLPATH: 62,
    STROKEANDFILLPATH: 63,
    STROKEPATH: 64,
    ABORTPATH: 68,
    COMMENT: 70,
    EXTSELECTCLIPRGN: 75,
    BITBLT: 76,
    STRETCHBLT: 77,
    STRETCHDIBITS: 81,
    EXTCREATEFONTINDIRECTW: 82,
    EXTTEXTOUTW: 84,
    POLYBEZIER16: 85,
    POLYGON16: 86,
    POLYLINE16: 87,
    POLYBEZIERTO16: 88,
    POLYLINETO16: 89,
    POLYPOLYLINE16: 90,
    POLYPOLYGON16: 91,
    EXTCREATEPEN: 95,
} as const;

const SIGNATURE = 0x464d4520; // " EMF"
const EMF_PLUS = 0x2b464d45; // "EMF+"
const EMF_PLUS_HEADER = 0x4001;
/** Beyond these, a file is left to pptx-svg: more than a picture needs. */
const MAX_RECORDS = 500000;
const MAX_ELEMENTS = 200000;

const MAP_MODE = {
    TEXT: 1,
    LOMETRIC: 2,
    HIMETRIC: 3,
    LOENGLISH: 4,
    HIENGLISH: 5,
    TWIPS: 6,
    ISOTROPIC: 7,
    ANISOTROPIC: 8,
};
/** The size of a unit of the fixed mapping modes, in millimetres */
const UNIT_SIZE: Record<number, number> = {
    [MAP_MODE.LOMETRIC]: 0.1,
    [MAP_MODE.HIMETRIC]: 0.01,
    [MAP_MODE.LOENGLISH]: 0.254,
    [MAP_MODE.HIENGLISH]: 0.0254,
    [MAP_MODE.TWIPS]: 25.4 / 1440,
};

const PEN_STYLE = { DASH: 1, DOT: 2, DASHDOT: 3, DASHDOTDOT: 4, NULL: 5, USERSTYLE: 7 };
const PEN_GEOMETRIC = 0x10000;
const PEN_ENDCAP = { SQUARE: 0x100, FLAT: 0x200 };
const PEN_JOIN = { BEVEL: 0x1000, MITER: 0x2000 };
const BRUSH_NULL = 1;
const TEXT_ALIGN = { UPDATECP: 1, RIGHT: 2, CENTER: 6, BOTTOM: 8, BASELINE: 24 };
const TEXT_OPAQUE = 2;
const TEXT_PDY = 0x2000;
const OPAQUE = 2;
const STOCK = 0x80000000;
const RGN_AND = 1;
const RGN_COPY = 5;
/** Raster operations that paint without a source: with the brush, black or white */
const PATCOPY = 0x00f00021;
const BLACKNESS = 0x00000042;
const WHITENESS = 0x00ff0062;
/** Of a font's em, how far its letters reach above and below the baseline (Arial's metrics, as most charts use) */
const ASCENT = 0.905;
const DESCENT = 0.212;
/** A font's cell height, which a positive height gives, holds its em and some leading. */
const EM_PER_CELL = 0.87;

type Matrix = [a: number, b: number, c: number, d: number, e: number, f: number];
const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];
/** First `first`, then `second` */
const multiply = ([a1, b1, c1, d1, e1, f1]: Matrix, [a2, b2, c2, d2, e2, f2]: Matrix): Matrix => [
    a1 * a2 + b1 * c2,
    a1 * b2 + b1 * d2,
    c1 * a2 + d1 * c2,
    c1 * b2 + d1 * d2,
    e1 * a2 + f1 * c2 + e2,
    e1 * b2 + f1 * d2 + f2,
];

interface Pen {
    kind: 'pen';
    style: number;
    width: number;
    color: string;
    dashes: number[];
}
interface Brush {
    kind: 'brush';
    color?: string;
}
interface Font {
    kind: 'font';
    height: number;
    escapement: number;
    weight: number;
    italic: boolean;
    underline: boolean;
    strikeOut: boolean;
    face: string;
}
type GdiObject = Pen | Brush | Font;

interface Rect {
    left: number;
    top: number;
    right: number;
    bottom: number;
}

interface State {
    mapMode: number;
    windowOrigin: [number, number];
    windowExtent: [number, number];
    viewportOrigin: [number, number];
    viewportExtent: [number, number];
    world: Matrix;
    pen: Pen;
    brush: Brush;
    font: Font;
    textAlign: number;
    textColor: string;
    backgroundMode: number;
    backgroundColor: string;
    fillRule: 'evenodd' | 'nonzero';
    clip?: Rect;
    position: [number, number];
}

const BLACK_PEN: Pen = { kind: 'pen', style: 0, width: 0, color: '#000000', dashes: [] };
const WHITE_BRUSH: Brush = { kind: 'brush', color: '#ffffff' };
const STOCK_OBJECTS: Record<number, GdiObject> = {
    0: WHITE_BRUSH,
    1: { kind: 'brush', color: '#c0c0c0' },
    2: { kind: 'brush', color: '#808080' },
    3: { kind: 'brush', color: '#404040' },
    4: { kind: 'brush', color: '#000000' },
    5: { kind: 'brush' },
    6: { ...BLACK_PEN, color: '#ffffff' },
    7: BLACK_PEN,
    8: { ...BLACK_PEN, style: PEN_STYLE.NULL },
};
const DEFAULT_FONT: Font = {
    kind: 'font',
    height: -12,
    escapement: 0,
    weight: 400,
    italic: false,
    underline: false,
    strikeOut: false,
    face: 'Arial',
};

class Unreadable extends Error {}

const toHex = (value: number) => value.toString(16).padStart(2, '0');
/** A COLORREF, 0x00bbggrr */
const toColor = (value: number) => `#${toHex(value & 0xff)}${toHex((value >> 8) & 0xff)}${toHex((value >> 16) & 0xff)}`;
const toNumber = (value: number) => String(Math.round(value * 100) / 100);
const escapeText = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escapeAttribute = (text: string) => escapeText(text).replace(/"/g, '&quot;');
const getFontFamily = (face: string) => {
    const generic = /times|serif|georgia|garamond|cambria/i.test(face) && !/sans/i.test(face) ? 'serif' : 'sans-serif';
    return face ? `'${face.replace(/['"\\]/g, '')}', ${generic}` : generic;
};

const toBase64 = (bytes: Uint8Array<ArrayBuffer>) => {
    let binary = '';
    for (let index = 0; index < bytes.length; index += 0x8000) {
        binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
    }
    return btoa(binary);
};

function* readRecords(view: DataView) {
    let offset = 0;
    let count = 0;
    while (offset + 8 <= view.byteLength) {
        const type = view.getUint32(offset, true);
        const size = view.getUint32(offset + 4, true);
        if (size < 8 || size % 4 || offset + size > view.byteLength || ++count > MAX_RECORDS) {
            throw new Unreadable();
        }
        yield { type, record: new DataView(view.buffer, view.byteOffset + offset, size) };
        if (type === RECORD.EOF) {
            return;
        }
        offset += size;
    }
}

const check = (record: DataView, end: number) => {
    if (end > record.byteLength || end < 0) {
        throw new Unreadable();
    }
};

const readPoints = (record: DataView, offset: number, count: number, isShort: boolean) => {
    const size = isShort ? 4 : 8;
    check(record, offset + count * size);
    const points: [number, number][] = [];
    for (let index = 0; index < count; index++) {
        const at = offset + index * size;
        points.push(
            isShort
                ? [record.getInt16(at, true), record.getInt16(at + 2, true)]
                : [record.getInt32(at, true), record.getInt32(at + 4, true)]
        );
    }
    return points;
};

/** UTF-16 text, up to its end or its first null, with control characters as spaces */
const readText = (record: DataView, offset: number, length: number) => {
    check(record, offset + length * 2);
    let text = '';
    for (let index = 0; index < length; index++) {
        const code = record.getUint16(offset + index * 2, true);
        if (!code) {
            break;
        }
        text += String.fromCharCode(code < 0x20 ? 0x20 : code);
    }
    return text;
};

const readBitmap = (record: DataView, infoOffset: number, infoSize: number, bitsOffset: number, bitsSize: number) => {
    check(record, infoOffset + infoSize);
    check(record, bitsOffset + bitsSize);
    if (infoSize < 40 || !bitsSize) {
        return undefined;
    }
    const file = new Uint8Array(14 + infoSize + bitsSize);
    const header = new DataView(file.buffer);
    file[0] = 0x42;
    file[1] = 0x4d;
    header.setUint32(2, file.length, true);
    header.setUint32(10, 14 + infoSize, true);
    const bytes = new Uint8Array(record.buffer, record.byteOffset, record.byteLength);
    file.set(bytes.subarray(infoOffset, infoOffset + infoSize), 14);
    file.set(bytes.subarray(bitsOffset, bitsOffset + bitsSize), 14 + infoSize);
    return `data:image/bmp;base64,${toBase64(file)}`;
};

const isEmfPlusOnly = (record: DataView) => {
    if (record.byteLength < 24 || record.getUint32(12, true) !== EMF_PLUS) {
        return undefined;
    }
    if (record.getUint16(16, true) !== EMF_PLUS_HEADER) {
        return undefined;
    }
    return !(record.getUint16(18, true) & 1);
};

const convert = (data: Uint8Array<ArrayBuffer>) => {
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    if (view.byteLength < 88 || view.getUint32(0, true) !== RECORD.HEADER || view.getUint32(40, true) !== SIGNATURE) {
        return undefined;
    }
    const bounds = [8, 12, 16, 20].map((at) => view.getInt32(at, true));
    const frame = [24, 28, 32, 36].map((at) => view.getInt32(at, true));
    const device = [72, 76].map((at) => view.getInt32(at, true));
    const millimetres = [80, 84].map((at) => view.getInt32(at, true));
    // Device pixels per millimetre, for the frame, which is in hundredths of a millimetre, and the fixed mapping modes
    const resolution = [device[0] / millimetres[0], device[1] / millimetres[1]];
    const hasFrame = resolution.every((value) => Number.isFinite(value) && value > 0) && frame[2] > frame[0];
    const box = hasFrame
        ? [frame[0], frame[1], frame[2], frame[3]].map((value, index) => (value / 100) * resolution[index % 2])
        : bounds;
    if (!(box[2] > box[0] && box[3] > box[1])) {
        return undefined;
    }

    const objects = new Map<number, GdiObject>();
    const saved: State[] = [];
    let state: State = {
        mapMode: MAP_MODE.TEXT,
        windowOrigin: [0, 0],
        windowExtent: [1, 1],
        viewportOrigin: [0, 0],
        viewportExtent: [1, 1],
        world: IDENTITY,
        pen: BLACK_PEN,
        brush: WHITE_BRUSH,
        font: DEFAULT_FONT,
        textAlign: 0,
        textColor: '#000000',
        backgroundMode: OPAQUE,
        backgroundColor: '#ffffff',
        fillRule: 'evenodd',
        position: [0, 0],
    };
    const elements: string[] = [];
    const clips = new Map<string, string>();
    let path: string[] | undefined;
    let figure: [number, number] | undefined;

    /** From the page to the device, by the window and viewport */
    const getMapping = (): Matrix => {
        const {
            mapMode,
            windowOrigin: [wx, wy],
            viewportOrigin: [vx, vy],
        } = state;
        let scaleX = 1;
        let scaleY = 1;
        if (UNIT_SIZE[mapMode]) {
            scaleX = UNIT_SIZE[mapMode] * resolution[0];
            scaleY = -UNIT_SIZE[mapMode] * resolution[1];
        } else if (mapMode === MAP_MODE.ANISOTROPIC || mapMode === MAP_MODE.ISOTROPIC) {
            const [windowX, windowY] = state.windowExtent;
            const [viewportX, viewportY] = state.viewportExtent;
            scaleX = windowX ? viewportX / windowX : 1;
            scaleY = windowY ? viewportY / windowY : 1;
            if (mapMode === MAP_MODE.ISOTROPIC) {
                const size = Math.min(Math.abs(scaleX), Math.abs(scaleY));
                scaleX = Math.sign(scaleX) * size;
                scaleY = Math.sign(scaleY) * size;
            }
        }
        return [scaleX, 0, 0, scaleY, vx - wx * scaleX, vy - wy * scaleY];
    };
    const getMatrix = () => multiply(state.world, getMapping());
    const place = ([x, y]: [number, number], [a, b, c, d, e, f] = getMatrix()): [number, number] => [
        a * x + c * y + e,
        b * x + d * y + f,
    ];
    /** How much a length grows from logical units to the device, on average */
    const getScale = ([a, b, c, d] = getMatrix()) => Math.sqrt(Math.abs(a * d - b * c)) || 1;

    const getClip = () => {
        const { clip } = state;
        if (!clip) {
            return '';
        }
        const key = [clip.left, clip.top, clip.right, clip.bottom].map(toNumber).join(' ');
        let id = clips.get(key);
        if (!id) {
            id = `c${clips.size}`;
            clips.set(key, id);
        }
        return ` clip-path="url(#${id})"`;
    };
    const getStroke = () => {
        const { pen } = state;
        if (pen.style === PEN_STYLE.NULL) {
            return ' stroke="none"';
        }
        const base = pen.style & 0xff;
        const isCosmetic = !(pen.style & PEN_GEOMETRIC) && pen.width <= 1;
        const width = isCosmetic ? 1 : pen.width * getScale();
        const unit = Math.max(width, 1);
        const dashes: Record<number, number[]> = {
            [PEN_STYLE.DASH]: [3, 1],
            [PEN_STYLE.DOT]: [1, 1],
            [PEN_STYLE.DASHDOT]: [3, 1, 1, 1],
            [PEN_STYLE.DASHDOTDOT]: [3, 1, 1, 1, 1, 1],
        };
        const pattern =
            base === PEN_STYLE.USERSTYLE
                ? pen.dashes.map((length) => length * getScale())
                : (dashes[base] ?? []).map((length) => length * unit);
        let attributes = ` stroke="${pen.color}" stroke-width="${toNumber(width)}"`;
        if (isCosmetic) {
            attributes += ' vector-effect="non-scaling-stroke"';
        }
        if (pattern.length) {
            attributes += ` stroke-dasharray="${pattern.map(toNumber).join(' ')}"`;
        }
        if (pen.style & PEN_ENDCAP.FLAT) {
            attributes += ' stroke-linecap="butt"';
        } else if (pen.style & PEN_ENDCAP.SQUARE) {
            attributes += ' stroke-linecap="square"';
        } else {
            attributes += ' stroke-linecap="round"';
        }
        if (pen.style & PEN_JOIN.MITER) {
            attributes += ' stroke-linejoin="miter"';
        } else if (pen.style & PEN_JOIN.BEVEL) {
            attributes += ' stroke-linejoin="bevel"';
        } else {
            attributes += ' stroke-linejoin="round"';
        }
        return attributes;
    };
    const getFill = () =>
        state.brush.color ? ` fill="${state.brush.color}" fill-rule="${state.fillRule}"` : ' fill="none"';

    const add = (element: string) => {
        if (elements.length >= MAX_ELEMENTS) {
            throw new Unreadable();
        }
        elements.push(element);
    };
    const toPathData = (points: [number, number][], isClosed: boolean) =>
        points.length
            ? points.map((point, index) => `${index ? 'L' : 'M'}${place(point).map(toNumber).join(' ')}`).join('') +
              (isClosed ? 'Z' : '')
            : '';
    const toCurveData = (start: [number, number], points: [number, number][]) => {
        let data = '';
        for (let index = 0; index + 2 < points.length; index += 3) {
            data += `C${[points[index], points[index + 1], points[index + 2]].map((point) => place(point).map(toNumber).join(' ')).join(' ')}`;
        }
        return `M${place(start).map(toNumber).join(' ')}${data}`;
    };
    const draw = (data: string, stroke: boolean, fill: boolean) => {
        if (!data) {
            return;
        }
        if (path) {
            path.push(data);
            return;
        }
        add(`<path d="${data}"${fill ? getFill() : ' fill="none"'}${stroke ? getStroke() : ''}${getClip()}/>`);
    };
    const toRect = (record: DataView, offset: number) => {
        check(record, offset + 16);
        const [left, top, right, bottom] = [0, 4, 8, 12].map((at) => record.getInt32(offset + at, true));
        return { left, top, right, bottom };
    };
    const toDeviceRect = ({ left, top, right, bottom }: Rect): Rect => {
        const corners = (
            [
                [left, top],
                [right, top],
                [right, bottom],
                [left, bottom],
            ] as [number, number][]
        ).map((point) => place(point));
        const xs = corners.map(([x]) => x);
        const ys = corners.map(([, y]) => y);
        return { left: Math.min(...xs), top: Math.min(...ys), right: Math.max(...xs), bottom: Math.max(...ys) };
    };
    const intersect = (rect: Rect) => {
        const { clip } = state;
        state.clip = clip
            ? {
                  left: Math.max(clip.left, rect.left),
                  top: Math.max(clip.top, rect.top),
                  right: Math.min(clip.right, rect.right),
                  bottom: Math.min(clip.bottom, rect.bottom),
              }
            : rect;
    };
    const drawImage = (url: string | undefined, x: number, y: number, width: number, height: number) => {
        const target = toDeviceRect({ left: x, top: y, right: x + width, bottom: y + height });
        const size = `x="${toNumber(target.left)}" y="${toNumber(target.top)}" width="${toNumber(target.right - target.left)}" height="${toNumber(target.bottom - target.top)}"`;
        if (url) {
            add(`<image ${size} preserveAspectRatio="none" href="${url}"${getClip()}/>`);
        }
    };
    const fillArea = (rop: number, x: number, y: number, width: number, height: number) => {
        const colors: Record<number, string | undefined> = {
            [PATCOPY]: state.brush.color,
            [BLACKNESS]: '#000000',
            [WHITENESS]: '#ffffff',
        };
        const color = colors[rop];
        const target = toDeviceRect({ left: x, top: y, right: x + width, bottom: y + height });
        if (color) {
            add(
                `<rect x="${toNumber(target.left)}" y="${toNumber(target.top)}" width="${toNumber(target.right - target.left)}" height="${toNumber(target.bottom - target.top)}" fill="${color}"${getClip()}/>`
            );
        }
    };

    for (const { type, record } of readRecords(view)) {
        const int = (at: number) => {
            check(record, at + 4);
            return record.getInt32(at, true);
        };
        const uint = (at: number) => {
            check(record, at + 4);
            return record.getUint32(at, true);
        };
        const float = (at: number) => {
            check(record, at + 4);
            return record.getFloat32(at, true);
        };
        switch (type) {
            case RECORD.COMMENT:
                if (isEmfPlusOnly(record)) {
                    return undefined;
                }
                break;
            case RECORD.SETMAPMODE:
                state.mapMode = uint(8);
                break;
            case RECORD.SETWINDOWEXTEX:
                state.windowExtent = [int(8), int(12)];
                break;
            case RECORD.SETWINDOWORGEX:
                state.windowOrigin = [int(8), int(12)];
                break;
            case RECORD.SETVIEWPORTEXTEX:
                state.viewportExtent = [int(8), int(12)];
                break;
            case RECORD.SETVIEWPORTORGEX:
                state.viewportOrigin = [int(8), int(12)];
                break;
            case RECORD.SETWORLDTRANSFORM:
                state.world = [float(8), float(12), float(16), float(20), float(24), float(28)];
                break;
            case RECORD.MODIFYWORLDTRANSFORM: {
                const matrix: Matrix = [float(8), float(12), float(16), float(20), float(24), float(28)];
                const mode = uint(32);
                if (mode === 1) {
                    state.world = IDENTITY;
                } else if (mode === 2) {
                    state.world = multiply(matrix, state.world);
                } else if (mode === 3) {
                    state.world = multiply(state.world, matrix);
                } else if (mode === 4) {
                    state.world = matrix;
                }
                break;
            }
            case RECORD.SAVEDC:
                saved.push({ ...state });
                break;
            case RECORD.RESTOREDC: {
                const relative = int(8);
                const index = relative < 0 ? saved.length + relative : relative - 1;
                if (index >= 0 && index < saved.length) {
                    state = { ...saved[index] };
                    saved.length = index;
                }
                break;
            }
            case RECORD.SETBKMODE:
                state.backgroundMode = uint(8);
                break;
            case RECORD.SETBKCOLOR:
                state.backgroundColor = toColor(uint(8));
                break;
            case RECORD.SETTEXTCOLOR:
                state.textColor = toColor(uint(8));
                break;
            case RECORD.SETTEXTALIGN:
                state.textAlign = uint(8);
                break;
            case RECORD.SETPOLYFILLMODE:
                state.fillRule = uint(8) === 2 ? 'nonzero' : 'evenodd';
                break;
            case RECORD.CREATEPEN:
                objects.set(uint(8), {
                    kind: 'pen',
                    style: uint(12),
                    width: int(16),
                    color: toColor(uint(24)),
                    dashes: [],
                });
                break;
            case RECORD.EXTCREATEPEN: {
                const count = uint(48);
                check(record, 52 + count * 4);
                const dashes = Array.from({ length: Math.min(count, 16) }, (_, index) => uint(52 + index * 4));
                const style = uint(28);
                objects.set(uint(8), {
                    kind: 'pen',
                    style: uint(36) === BRUSH_NULL ? PEN_STYLE.NULL : style,
                    width: uint(32),
                    color: toColor(uint(40)),
                    dashes,
                });
                break;
            }
            case RECORD.CREATEBRUSHINDIRECT:
                objects.set(uint(8), { kind: 'brush', color: uint(12) === BRUSH_NULL ? undefined : toColor(uint(16)) });
                break;
            case RECORD.EXTCREATEFONTINDIRECTW:
                objects.set(uint(8), {
                    kind: 'font',
                    height: int(12),
                    escapement: int(20),
                    weight: int(28),
                    italic: !!(uint(32) & 0xff),
                    underline: !!((uint(32) >> 8) & 0xff),
                    strikeOut: !!((uint(32) >> 16) & 0xff),
                    face: readText(record, 40, 32),
                });
                break;
            case RECORD.SELECTOBJECT: {
                const id = uint(8);
                const object = id & STOCK ? STOCK_OBJECTS[id & 0xff] : objects.get(id);
                if (object?.kind === 'pen') {
                    state.pen = object;
                } else if (object?.kind === 'brush') {
                    state.brush = object;
                } else if (object?.kind === 'font') {
                    state.font = object;
                }
                break;
            }
            case RECORD.DELETEOBJECT:
                objects.delete(uint(8));
                break;
            case RECORD.INTERSECTCLIPRECT:
                intersect(toDeviceRect(toRect(record, 8)));
                break;
            case RECORD.EXTSELECTCLIPRGN: {
                const size = uint(8);
                const mode = uint(12);
                if (!size && mode === RGN_COPY) {
                    state.clip = undefined;
                } else if (size >= 32 && (mode === RGN_COPY || mode === RGN_AND)) {
                    // The region's bounding rectangle, in device units
                    const region = toRect(record, 16 + 16);
                    if (mode === RGN_COPY) {
                        state.clip = region;
                    } else {
                        intersect(region);
                    }
                }
                break;
            }
            case RECORD.MOVETOEX:
                state.position = [int(8), int(12)];
                if (path) {
                    path.push(`M${place(state.position).map(toNumber).join(' ')}`);
                    figure = state.position;
                }
                break;
            case RECORD.LINETO: {
                const to: [number, number] = [int(8), int(12)];
                if (path) {
                    path.push(`L${place(to).map(toNumber).join(' ')}`);
                } else {
                    draw(toPathData([state.position, to], false), true, false);
                }
                state.position = to;
                break;
            }
            case RECORD.POLYLINE:
            case RECORD.POLYLINE16:
            case RECORD.POLYGON:
            case RECORD.POLYGON16: {
                const points = readPoints(
                    record,
                    28,
                    uint(24),
                    type === RECORD.POLYLINE16 || type === RECORD.POLYGON16
                );
                const isPolygon = type === RECORD.POLYGON || type === RECORD.POLYGON16;
                draw(toPathData(points, isPolygon), true, isPolygon);
                break;
            }
            case RECORD.POLYLINETO:
            case RECORD.POLYLINETO16: {
                const points = readPoints(record, 28, uint(24), type === RECORD.POLYLINETO16);
                if (path) {
                    path.push(...points.map((point) => `L${place(point).map(toNumber).join(' ')}`));
                } else {
                    draw(toPathData([state.position, ...points], false), true, false);
                }
                state.position = points.at(-1) ?? state.position;
                break;
            }
            case RECORD.POLYBEZIER:
            case RECORD.POLYBEZIER16: {
                const [start, ...rest] = readPoints(record, 28, uint(24), type === RECORD.POLYBEZIER16);
                if (start) {
                    draw(toCurveData(start, rest), true, false);
                }
                break;
            }
            case RECORD.POLYBEZIERTO:
            case RECORD.POLYBEZIERTO16: {
                const points = readPoints(record, 28, uint(24), type === RECORD.POLYBEZIERTO16);
                const curve = toCurveData(state.position, points);
                if (path) {
                    path.push(curve.replace(/^M[^C]*/, ''));
                } else {
                    draw(curve, true, false);
                }
                state.position = points.at(-1) ?? state.position;
                break;
            }
            case RECORD.POLYPOLYLINE:
            case RECORD.POLYPOLYLINE16:
            case RECORD.POLYPOLYGON:
            case RECORD.POLYPOLYGON16: {
                const isShort = type === RECORD.POLYPOLYLINE16 || type === RECORD.POLYPOLYGON16;
                const isPolygon = type === RECORD.POLYPOLYGON || type === RECORD.POLYPOLYGON16;
                const polygons = uint(24);
                const total = uint(28);
                check(record, 32 + polygons * 4);
                const counts = Array.from({ length: polygons }, (_, index) => uint(32 + index * 4));
                const points = readPoints(record, 32 + polygons * 4, total, isShort);
                let start = 0;
                const data = counts
                    .map((count) => {
                        const part = points.slice(start, start + count);
                        start += count;
                        return toPathData(part, isPolygon);
                    })
                    .join('');
                draw(data, true, isPolygon);
                break;
            }
            case RECORD.RECTANGLE:
            case RECORD.ELLIPSE:
            case RECORD.ROUNDRECT: {
                const { left, top, right, bottom } = toRect(record, 8);
                if (type === RECORD.ELLIPSE) {
                    const [cx, cy] = [(left + right) / 2, (top + bottom) / 2];
                    const [rx, ry] = [(right - left) / 2, (bottom - top) / 2];
                    // Four quarter circles as curves, which the transform can turn and stretch
                    const k = 0.5523;
                    const curve = toCurveData(
                        [cx + rx, cy],
                        [
                            [cx + rx, cy + ry * k],
                            [cx + rx * k, cy + ry],
                            [cx, cy + ry],
                            [cx - rx * k, cy + ry],
                            [cx - rx, cy + ry * k],
                            [cx - rx, cy],
                            [cx - rx, cy - ry * k],
                            [cx - rx * k, cy - ry],
                            [cx, cy - ry],
                            [cx + rx * k, cy - ry],
                            [cx + rx, cy - ry * k],
                            [cx + rx, cy],
                        ]
                    );
                    draw(`${curve}Z`, true, true);
                } else {
                    draw(
                        toPathData(
                            [
                                [left, top],
                                [right, top],
                                [right, bottom],
                                [left, bottom],
                            ],
                            true
                        ),
                        true,
                        true
                    );
                }
                break;
            }
            case RECORD.BEGINPATH:
                path = [];
                figure = undefined;
                break;
            case RECORD.ABORTPATH:
                path = undefined;
                break;
            case RECORD.CLOSEFIGURE:
                path?.push('Z');
                if (figure) {
                    state.position = figure;
                }
                break;
            case RECORD.ENDPATH:
                break;
            case RECORD.FILLPATH:
            case RECORD.STROKEPATH:
            case RECORD.STROKEANDFILLPATH: {
                const data = path?.join('') ?? '';
                path = undefined;
                draw(data, type !== RECORD.FILLPATH, type !== RECORD.STROKEPATH);
                break;
            }
            case RECORD.BITBLT:
            case RECORD.STRETCHBLT: {
                const [x, y, width, height, rop] = [int(24), int(28), int(32), int(36), uint(40)];
                const [infoOffset, infoSize, bitsOffset, bitsSize] = [uint(84), uint(88), uint(92), uint(96)];
                if (infoSize) {
                    drawImage(readBitmap(record, infoOffset, infoSize, bitsOffset, bitsSize), x, y, width, height);
                } else {
                    fillArea(rop, x, y, width, height);
                }
                break;
            }
            case RECORD.STRETCHDIBITS: {
                const [x, y] = [int(24), int(28)];
                const [infoOffset, infoSize, bitsOffset, bitsSize] = [uint(48), uint(52), uint(56), uint(60)];
                drawImage(readBitmap(record, infoOffset, infoSize, bitsOffset, bitsSize), x, y, int(72), int(76));
                break;
            }
            case RECORD.EXTTEXTOUTW: {
                const reference: [number, number] =
                    state.textAlign & TEXT_ALIGN.UPDATECP ? state.position : [int(36), int(40)];
                const length = uint(44);
                const text = readText(record, uint(48), length);
                const options = uint(52);
                const matrix = getMatrix();
                if (options & TEXT_OPAQUE) {
                    const rect = toDeviceRect(toRect(record, 56));
                    add(
                        `<rect x="${toNumber(rect.left)}" y="${toNumber(rect.top)}" width="${toNumber(rect.right - rect.left)}" height="${toNumber(rect.bottom - rect.top)}" fill="${state.backgroundColor}"${getClip()}/>`
                    );
                }
                if (!text.trim()) {
                    break;
                }
                const { font } = state;
                const [a, b, c, d] = matrix;
                const heightScale = Math.hypot(c, d) || 1;
                const size =
                    Math.abs(font.height || DEFAULT_FONT.height) * (font.height > 0 ? EM_PER_CELL : 1) * heightScale;
                const [x, y] = place(reference, matrix);
                const angle = (Math.atan2(b, a) * 180) / Math.PI - font.escapement / 10;
                const horizontal = state.textAlign & TEXT_ALIGN.CENTER;
                let anchor = 'start';
                if (horizontal === TEXT_ALIGN.CENTER) {
                    anchor = 'middle';
                } else if (horizontal === TEXT_ALIGN.RIGHT) {
                    anchor = 'end';
                }
                const vertical = state.textAlign & TEXT_ALIGN.BASELINE;
                let shift = ASCENT;
                if (vertical === TEXT_ALIGN.BASELINE) {
                    shift = 0;
                } else if (vertical === TEXT_ALIGN.BOTTOM) {
                    shift = -DESCENT;
                }
                // The width the file gives the text, so that another font takes the same room
                const advancesOffset = uint(72);
                let width = 0;
                if (advancesOffset && length > 1) {
                    const step = options & TEXT_PDY ? 8 : 4;
                    check(record, advancesOffset + length * step);
                    for (let index = 0; index < length; index++) {
                        width += record.getInt32(advancesOffset + index * step, true);
                    }
                }
                const decorations = [font.underline && 'underline', font.strikeOut && 'line-through'].filter(Boolean);
                let attributes = ` x="${toNumber(x)}" y="${toNumber(y)}" font-family="${escapeAttribute(getFontFamily(font.face))}" font-size="${toNumber(size)}" fill="${state.textColor}"`;
                if (font.weight >= 600) {
                    attributes += ' font-weight="bold"';
                }
                if (font.italic) {
                    attributes += ' font-style="italic"';
                }
                if (decorations.length) {
                    attributes += ` text-decoration="${decorations.join(' ')}"`;
                }
                if (anchor !== 'start') {
                    attributes += ` text-anchor="${anchor}"`;
                }
                if (shift) {
                    attributes += ` dy="${toNumber(shift * size)}"`;
                }
                if (width > 0) {
                    attributes += ` textLength="${toNumber(width * (Math.hypot(a, b) || 1))}" lengthAdjust="spacingAndGlyphs"`;
                }
                if (Math.abs(angle) > 0.01) {
                    attributes += ` transform="rotate(${toNumber(angle)} ${toNumber(x)} ${toNumber(y)})"`;
                }
                add(`<text${attributes} xml:space="preserve"${getClip()}>${escapeText(text)}</text>`);
                break;
            }
            default:
                break;
        }
    }
    // Nothing drawn: what pptx-svg makes of it can't be less.
    if (!elements.length) {
        return undefined;
    }
    const [left, top, right, bottom] = box;
    const definitions = [...clips]
        .map(([key, id]) => {
            const [x0, y0, x1, y1] = key.split(' ').map(Number);
            return `<clipPath id="${id}"><rect x="${toNumber(x0)}" y="${toNumber(y0)}" width="${toNumber(Math.max(0, x1 - x0))}" height="${toNumber(Math.max(0, y1 - y0))}"/></clipPath>`;
        })
        .join('');
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${[left, top, right - left, bottom - top].map(toNumber).join(' ')}" preserveAspectRatio="none">${definitions ? `<defs>${definitions}</defs>` : ''}${elements.join('')}</svg>`;
};

/** An EMF picture as SVG markup, or nothing where it is left to pptx-svg */
export const emfToSvg = (data: Uint8Array<ArrayBuffer>): string | undefined => {
    try {
        return convert(data);
    } catch {
        return undefined;
    }
};
