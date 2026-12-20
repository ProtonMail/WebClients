import { createCanvas } from './canvas';

/**
 * Text in the browser's own fonts, which cover every language the app offers. The generic families come last, so that
 * measuring the original and drawing the translation use the same widths on every system.
 */
const SANS = 'Arial, "Liberation Sans", sans-serif';
const SERIF = '"Times New Roman", "Liberation Serif", serif';
/** Chinese, Japanese and Korean share characters that each language draws in its own way. */
const EAST_ASIAN_FONTS: Record<string, string> = {
    ja: '"Hiragino Sans", "Yu Gothic", "Noto Sans CJK JP", "Noto Sans JP"',
    ko: '"Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans CJK KR", "Noto Sans KR"',
    'zh-Hans': '"PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", "Noto Sans SC"',
    'zh-Hant': '"PingFang TC", "Microsoft JhengHei", "Noto Sans CJK TC", "Noto Sans TC"',
};
const RIGHT_TO_LEFT = ['ar', 'fa', 'he', 'ps', 'ur'];
const UNIT = 200;

export const isRightToLeft = (language: string) => RIGHT_TO_LEFT.includes(language);

export interface Lettering {
    bold: boolean;
    serif: boolean;
    italic: boolean;
}

/** Positions of the visible letters relative to the start of the baseline, for a font size of 1. */
interface Ink {
    left: number;
    top: number;
    right: number;
    bottom: number;
}

let measuring: OffscreenCanvasRenderingContext2D | undefined;

export class Face {
    /** Height above and depth below the baseline, for a font size of 1. */
    readonly ascent: number;
    readonly descent: number;
    private readonly lengths = new Map<string, number>();
    private readonly lettering: Lettering;
    private readonly language: string;

    constructor(lettering: Lettering, language: string) {
        this.lettering = lettering;
        this.language = language;
        const metrics = this.prepare().measureText('x');
        this.ascent = metrics.fontBoundingBoxAscent / UNIT;
        this.descent = metrics.fontBoundingBoxDescent / UNIT;
    }

    apply(ctx: OffscreenCanvasRenderingContext2D, size: number) {
        const { bold, serif, italic } = this.lettering;
        const eastAsian = EAST_ASIAN_FONTS[this.language];
        const families = [serif && !eastAsian ? SERIF : undefined, eastAsian, SANS].filter(Boolean).join(', ');
        ctx.font = `${italic && !eastAsian ? 'italic ' : ''}${bold ? 'bold ' : ''}${size}px ${families}`;
        ctx.direction = isRightToLeft(this.language) ? 'rtl' : 'ltr';
    }

    /** Width of a text, for a font size of 1. */
    getLength(text: string) {
        let length = this.lengths.get(text);
        if (length === undefined) {
            length = this.prepare().measureText(text).width / UNIT;
            this.lengths.set(text, length);
        }
        return length;
    }

    getInk(text: string): Ink {
        const ctx = this.prepare();
        ctx.textAlign = 'left';
        const metrics = ctx.measureText(text);
        return {
            left: -metrics.actualBoundingBoxLeft / UNIT,
            top: -metrics.actualBoundingBoxAscent / UNIT,
            right: metrics.actualBoundingBoxRight / UNIT,
            bottom: metrics.actualBoundingBoxDescent / UNIT,
        };
    }

    private prepare() {
        measuring ??= createCanvas(1, 1).context;
        this.apply(measuring, UNIT);
        return measuring;
    }
}

const faces = new Map<string, Face>();

export const getFace = ({ bold, serif, italic }: Lettering, language: string): Face => {
    const key = [bold, serif, italic, language].join();
    let face = faces.get(key);
    if (!face) {
        face = new Face({ bold, serif, italic }, language);
        faces.set(key, face);
    }
    return face;
};

interface Wrapping {
    pieces: string[];
    glue: string;
}

/** Written without spaces between words: `Intl.Segmenter` finds them. */
const WITHOUT_SPACES = ['km', 'my', 'th'];

export const splitForWrapping = (text: string, language: string): Wrapping => {
    if (language === 'ja' || language.startsWith('zh')) {
        // No line starts with closing punctuation or ends with an opening bracket.
        return {
            pieces:
                text.match(
                    /[（「『【〈《〔]*.[、。，．！？：；）」』】〉》〕ー々ぁぃぅぇぉっゃゅょァィゥェォッャュョ]*/gu
                ) ?? [],
            glue: '',
        };
    }
    if (WITHOUT_SPACES.includes(language) && 'Segmenter' in Intl) {
        const segments = new Intl.Segmenter(language, { granularity: 'word' }).segment(text);
        return { pieces: Array.from(segments, ({ segment }) => segment), glue: '' };
    }
    return { pieces: text.split(/\s+/).filter(Boolean), glue: ' ' };
};
