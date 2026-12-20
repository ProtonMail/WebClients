import { PDFDict, PDFName, PDFString, type PDFObject, type PDFRef } from '@cantoo/pdf-lib';

import { writeFont } from './cff';
import type { Document } from './document';
import type { CutFont, FontFile } from './fonts';
import { ExtraFont } from './originals';
import type { Outline } from './outlines';
import { getExtent } from './outlines';

type Details = Record<string, number | number[] | PDFObject | undefined>;

/** The letters that are used, by their codes */
type UsedLetters = Map<number, { width: number; letters: string }>;

const toHex = (value: number, digits: number) => value.toString(16).padStart(digits, '0');

/** The table that lets readers search and copy the text. */
const toLetterTable = (used: [number, string][], codeSize: 1 | 2) => {
    const toText = (text: string) =>
        Array.from({ length: text.length }, (_, index) => toHex(text.charCodeAt(index), 4)).join('');
    const rows = used.flatMap(([code, letters]) =>
        letters ? [`<${toHex(code, codeSize * 2)}> <${toText(letters)}>`] : []
    );
    const blocks = Array.from({ length: Math.ceil(rows.length / 100) }, (_, index) => {
        const part = rows.slice(index * 100, index * 100 + 100);
        return `${part.length} beginbfchar\n${part.join('\n')}\nendbfchar`;
    });
    return new TextEncoder().encode(`/CIDInit /ProcSet findresource begin
12 dict begin
begincmap
/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def
/CMapName /Adobe-Identity-UCS def
/CMapType 2 def
1 begincodespacerange
<${'00'.repeat(codeSize)}> <${'FF'.repeat(codeSize)}>
endcodespacerange
${blocks.join('\n')}
endcmap
CMapName currentdict /CMap defineresource pop
end
end`);
};

const describeBundled = ({ name, face }: FontFile) => {
    const head = new DataView(face.referenceTable('head')!.slice().buffer);
    const hhea = new DataView(face.referenceTable('hhea')!.slice().buffer);
    const read = (table: DataView, at: number) => Math.round((table.getInt16(at) * 1000) / face.upem);
    const is = (word: string) => name.includes(word);
    return {
        Flags: 32 | (is('Italic') ? 64 : 0) | (is('Serif') ? 2 : 0) | (is('Mono') ? 1 : 0),
        FontBBox: [36, 38, 40, 42].map((at) => read(head, at)),
        ItalicAngle: is('Italic') ? -12 : 0,
        Ascent: read(hhea, 4),
        Descent: read(hhea, 6),
        CapHeight: 700,
        StemV: is('Bold') ? 140 : 80,
    };
};

/** Described like the font it belongs to, so that both are one font to whoever translates the result again. */
const describeExtra = ({ font, drawings }: ExtraFont) => {
    const { x0, y0, x1, y1 } = getExtent([[[0, 0]], ...drawings.flatMap(({ outline }) => outline)]);
    return {
        Flags: 4 | (font.italic ? 64 : 0) | (font.serif ? 2 : 0) | (font.mono ? 1 : 0),
        FontBBox: [Math.floor(x0), Math.floor(y0), Math.ceil(x1), Math.ceil(y1)],
        ItalicAngle: font.italic ? -12 : 0,
        Ascent: Math.round(y1),
        Descent: Math.round(y0),
        CapHeight: 700,
        StemV: font.bold ? 140 : 80,
        FontWeight: font.bold ? 700 : 400,
    };
};

const toCommands = (outline: Outline) =>
    outline
        .map(([start, ...lines]) => {
            const write = (points: number[]) => points.map((value) => value.toFixed(1)).join(' ');
            return `${write(start)} m ${lines.map((points) => `${write(points)} ${points.length === 2 ? 'l' : 'c'}`).join(' ')} h`;
        })
        .join(' ');

/** Letters as small drawings, for fonts that are stored like this. Readers show the two kinds in different weights. */
const toDrawnFont = (doc: Document, { drawings }: ExtraFont, box: number[], descriptor: PDFRef) => {
    const names = drawings.map((_, index) => `g${index + 1}`);
    const getDrawing = ({ outline, width }: ExtraFont['drawings'][number]) => {
        const start = `${width.toFixed(2)} 0 ${box.join(' ')} d1`;
        return doc.stream(new TextEncoder().encode(outline.length ? `${start} ${toCommands(outline)} f` : start));
    };
    return {
        Type: 'Font',
        Subtype: 'Type3',
        FontBBox: box,
        FontMatrix: [0.001, 0, 0, 0.001, 0, 0],
        Resources: {},
        CharProcs: Object.fromEntries(drawings.map((drawing, index) => [names[index], getDrawing(drawing)])),
        Encoding: { Type: 'Encoding', Differences: [1, ...names] },
        FirstChar: 1,
        LastChar: drawings.length,
        Widths: drawings.map(({ width }) => Number(width.toFixed(2))),
        FontDescriptor: descriptor,
        ToUnicode: doc.stream(
            toLetterTable(
                drawings.map(({ letters }, index) => [index + 1, letters]),
                1
            )
        ),
    };
};

export const embedFont = (
    doc: Document,
    ref: PDFRef,
    font: FontFile | ExtraFont,
    used: UsedLetters,
    index: number,
    cut: CutFont
) => {
    const { context } = doc.file;
    const isExtra = font instanceof ExtraFont;
    const name = `${String.fromCharCode(65 + (index % 26)).repeat(6)}+${isExtra ? font.font.name || 'Extra' : font.name}`;
    const codes = [...used].sort(([a], [b]) => a - b);
    const setFont = (dict: PDFDict) => {
        for (const [key, value] of dict.entries()) {
            context.lookup(ref, PDFDict).set(key, value);
        }
    };
    const describe = (details: Details) =>
        context.register(context.obj({ Type: 'FontDescriptor', FontName: name, ...details }));

    if (isExtra && font.codeSize === 1) {
        const details = describeExtra(font);
        setFont(context.obj(toDrawnFont(doc, font, details.FontBBox, describe(details))));
        return;
    }
    const getFile = () => {
        if (isExtra) {
            return { FontFile3: doc.stream(writeFont(name, font.drawings), { Subtype: 'CIDFontType0C' }) };
        }
        const bytes = cut(font, used.keys());
        return { FontFile2: doc.stream(bytes, { Length1: bytes.length }) };
    };
    const details = context.obj({
        Type: 'Font',
        Subtype: isExtra ? 'CIDFontType0' : 'CIDFontType2',
        BaseFont: name,
        CIDSystemInfo: { Registry: PDFString.of('Adobe'), Ordering: PDFString.of('Identity'), Supplement: 0 },
        W: codes.flatMap(([code, { width }]) => [code, [Number(width.toFixed(2))]]),
        DW: 1000,
        FontDescriptor: describe({ ...(isExtra ? describeExtra(font) : describeBundled(font)), ...getFile() }),
    });
    if (!isExtra) {
        details.set(PDFName.of('CIDToGIDMap'), PDFName.of('Identity'));
    }
    const composite = context.obj({
        Type: 'Font',
        Subtype: 'Type0',
        BaseFont: name,
        Encoding: 'Identity-H',
        DescendantFonts: [context.register(details)],
        ToUnicode: doc.stream(
            toLetterTable(
                codes.map(([code, { letters }]) => [code, letters]),
                2
            )
        ),
    });
    setFont(composite);
};
