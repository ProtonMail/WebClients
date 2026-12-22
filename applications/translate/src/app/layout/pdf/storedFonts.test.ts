import type { PDFContext } from '@cantoo/pdf-lib';
import { PDFDict, PDFDocument, PDFRawStream } from '@cantoo/pdf-lib';
import { zlibSync } from 'fflate';

import { ContentLimit, MAX_PAGE_BYTES, TooMuchContentError } from './content';
import { decode, readStoredFont } from './storedFonts';

describe('readStoredFont', () => {
    let context: PDFContext;

    beforeEach(async () => {
        ({ context } = await PDFDocument.create());
    });

    const readFont = (widths: (number | number[])[]) => {
        const file = context.register(context.stream('font'));
        const descriptor = context.register(context.obj({ Type: 'FontDescriptor', FontFile2: file }));
        const details = context.register(context.obj({ Type: 'Font', FontDescriptor: descriptor, W: widths, DW: 250 }));
        const ref = context.register(
            context.obj({ Type: 'Font', Subtype: 'Type0', Encoding: 'Identity-H', DescendantFonts: [details] })
        );
        return readStoredFont(context.lookup(ref, PDFDict), ref);
    };

    it('reads widths one by one and in ranges', () => {
        const font = readFont([1, [500, 600], 10, 12, 700]);
        expect([1, 2, 3, 9, 10, 12, 13].map((code) => font?.getWidth(code))).toEqual([
            500, 600, 250, 250, 700, 700, 250,
        ]);
    });

    it('reads ranges that make no sense within the codes a font has, and gives up on too many', () => {
        expect(readFont([-1_000_000_000, 5, 500])?.getWidth(3)).toBe(500);
        expect(readFont([9, 3, 500, 0, 1_000_000_000, 600])?.getWidth(3)).toBe(600);
        // Four ranges over every code are as many widths as a font may have: the fifth is one too many.
        expect(() => readFont(Array.from({ length: 5 }, () => [0, 65535, 500]).flat())).toThrow(
            'The font has too many widths'
        );
    });
});

describe('decode', () => {
    const createStream = async (bytes: Uint8Array<ArrayBuffer>) => {
        const { context } = await PDFDocument.create();
        return PDFRawStream.of(context.obj({ Filter: 'FlateDecode' }), zlibSync(bytes));
    };

    it('decodes a stream within the limit', async () => {
        const stream = await createStream(new TextEncoder().encode('BT /F1 12 Tf (Hello) Tj ET'));
        expect(new TextDecoder().decode(decode(stream))).toBe('BT /F1 12 Tf (Hello) Tj ET');
    });

    it('stops as soon as a small stream inflates past what a page may have', async () => {
        // About 40 kB that inflate to 40 MB of spaces
        const stream = await createStream(new Uint8Array(MAX_PAGE_BYTES + 8 * 1024 * 1024).fill(32));
        expect(stream.contents.length).toBeLessThan(100_000);
        expect(() => decode(stream)).toThrow(TooMuchContentError);
    });

    it('refuses a stream inflated twice in a row', async () => {
        const { context } = await PDFDocument.create();
        const packed = zlibSync(zlibSync(new Uint8Array(1000)));
        const stream = PDFRawStream.of(context.obj({ Filter: ['FlateDecode', 'FlateDecode'] }), packed);
        expect(() => decode(stream)).toThrow(TooMuchContentError);
    });

    const toHex = (bytes: Uint8Array<ArrayBuffer>) =>
        Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('') + '>';

    it('stops a stream with a predictor as soon as it inflates past what a page may have', async () => {
        const { context } = await PDFDocument.create();
        const packed = zlibSync(new Uint8Array(MAX_PAGE_BYTES + 8 * 1024 * 1024));
        const dict = context.obj({ Filter: 'FlateDecode', DecodeParms: { Predictor: 12, Columns: 1 } });
        expect(() => decode(PDFRawStream.of(dict, packed))).toThrow(TooMuchContentError);
    });

    it('stops a stream written as text before it is inflated', async () => {
        const { context } = await PDFDocument.create();
        const packed = new TextEncoder().encode(toHex(zlibSync(new Uint8Array(MAX_PAGE_BYTES + 8 * 1024 * 1024))));
        const dict = context.obj({ Filter: ['ASCIIHexDecode', 'FlateDecode'] });
        expect(() => decode(PDFRawStream.of(dict, packed))).toThrow(TooMuchContentError);
    });

    it('decodes a stream written as text, then inflated', async () => {
        const { context } = await PDFDocument.create();
        const packed = new TextEncoder().encode(toHex(zlibSync(new TextEncoder().encode('(Hello) Tj'))));
        const dict = context.obj({ Filter: ['AHx', 'Fl'] });
        expect(new TextDecoder().decode(decode(PDFRawStream.of(dict, packed)))).toBe('(Hello) Tj');
    });

    it('refuses a stream with a filter after the inflating', async () => {
        const { context } = await PDFDocument.create();
        const dict = context.obj({ Filter: ['FlateDecode', 'RunLengthDecode'] });
        expect(() => decode(PDFRawStream.of(dict, zlibSync(new Uint8Array(10))))).toThrow(TooMuchContentError);
    });

    it('gives what came before the damage of a stream cut short', async () => {
        const text = 'BT /F1 12 Tf (Hello) Tj ET '.repeat(2000);
        const { context } = await PDFDocument.create();
        const packed = zlibSync(new TextEncoder().encode(text));
        const stream = PDFRawStream.of(context.obj({ Filter: 'FlateDecode' }), packed.slice(0, packed.length - 20));
        const decoded = new TextDecoder().decode(decode(stream));
        expect(decoded.length).toBeGreaterThan(0);
        expect(text.startsWith(decoded)).toBe(true);
    });

    it('counts every stream against what is left', async () => {
        const stream = await createStream(new Uint8Array(1000));
        const limit = new ContentLimit();
        limit.bytes = 1500;
        decode(stream, limit);
        expect(() => decode(stream, limit)).toThrow(TooMuchContentError);
    });
});
