// @vitest-environment node
import { PDFDict, PDFDocument, PDFName, PDFRawStream, StandardFonts, decodePDFRawStream, rgb } from '@cantoo/pdf-lib';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

import type { LayoutRequests } from '../requests';
import { Document, MAX_RENDER_PIXELS, getRenderScale } from './document';
import { Fonts, loadFontCutter } from './fonts';
import { segments } from './paragraphs';
import { loadPdfium } from './pdfium';
import type { PdfTools } from './translatePdf';
import { getPreviewScale, translatePdf } from './translatePdf';

const { resolve } = createRequire(import.meta.url);
const load = async (path: string) => new Uint8Array(await readFile(path));

let tools: PdfTools;
beforeAll(async () => {
    const [pdfium, cutter] = await Promise.all(
        ['@embedpdf/pdfium/pdfium.wasm', 'harfbuzzjs/dist/harfbuzz-subset.wasm'].map((name) => load(resolve(name)))
    );
    tools = {
        pdfium: await loadPdfium(pdfium.buffer),
        cutFont: await loadFontCutter(cutter),
        fonts: new Fonts((url) => load(fileURLToPath(url))),
        loadHyphenate: async () => undefined,
    };
});

const getTexts = async (bytes: Uint8Array<ArrayBuffer>) => {
    const doc = await Document.open(tools.pdfium, bytes);
    const found = segments(doc.page(0).glyphs, () => true).map(({ text }) => text);
    doc.close();
    return found;
};

/** A small PDF whose cross-reference trailer claims four million objects */
const createLyingPdf = () => {
    const objects = [
        '<</Type/Catalog/Pages 2 0 R>>',
        '<</Type/Pages/Kids[3 0 R]/Count 1>>',
        '<</Type/Page/Parent 2 0 R/MediaBox[0 0 100 100]>>',
    ];
    let text = '%PDF-1.4\n';
    const offsets = objects.map((body, index) => {
        const at = text.length;
        text += `${index + 1} 0 obj${body}endobj\n`;
        return at;
    });
    const xref = text.length;
    text += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
    text += offsets.map((at) => `${String(at).padStart(10, '0')} 00000 n \n`).join('');
    text += `trailer<</Size 4000000/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF`;
    return new TextEncoder().encode(text) as Uint8Array<ArrayBuffer>;
};

describe('opening', () => {
    it("reads PDFium's copy with pdf-lib, never the file's own counts", async () => {
        const doc = await Document.open(tools.pdfium, createLyingPdf());
        expect(doc.length).toBe(1);
        expect(doc.file.context.largestObjectNumber).toBeLessThan(100);
        doc.close();
    });
});

describe('rendering', () => {
    const createPage = async (width: number, height: number) => {
        const pdf = await PDFDocument.create();
        pdf.addPage([width, height]).drawRectangle({ x: 10, y: 10, width: 20, height: 20, color: rgb(0, 0, 0) });
        return Document.open(tools.pdfium, new Uint8Array(await pdf.save()));
    };

    it('keeps the scale of a usual page', async () => {
        const doc = await createPage(595, 842);
        const { width, height } = doc.render(0, 200 / 72);
        expect([width, height]).toEqual([Math.round((595 * 200) / 72), Math.round((842 * 200) / 72)]);
        doc.close();
    });

    it('draws a very large page smaller, within the budget of pixels', async () => {
        const doc = await createPage(5000, 5000);
        const { width, height, pixels } = doc.render(0, 2);
        expect(width * height).toBeLessThanOrEqual(MAX_RENDER_PIXELS);
        expect(width).toBe(4096);
        expect(pixels.length).toBe(width * height * 4);
        doc.close();
    });

    it('computes scales within the limits', () => {
        // A0 at the scan resolution
        expect(getRenderScale(2384, 3370, 200 / 72)).toBeCloseTo(1.445, 3);
        expect(getRenderScale(595, 842, 2)).toBe(2);
        // A crafted page: long and thin
        expect(getRenderScale(1_000_000, 1, 2) * 1_000_000).toBeLessThanOrEqual(28_800);
        expect(getRenderScale(0, 0, 2)).toBe(1);
        expect(getRenderScale(NaN, 10, 2)).toBe(1);
    });

    it('keeps all previews of a document within their budget', () => {
        const a4 = (count: number) => Array.from({ length: count }, (): [number, number] => [595, 842]);
        expect(getPreviewScale(a4(30))).toBe(2);
        expect(getPreviewScale(a4(100))).toBe(1.25);
        const large = Array.from({ length: 20 }, (): [number, number] => [5000, 5000]);
        const scale = getPreviewScale(large);
        expect(20 * 5000 * 5000 * scale ** 2).toBeLessThanOrEqual(100 * 595 * 842 * 1.25 ** 2 + 1);
    });
});

describe('hidden text', () => {
    it('is not read: transparent, or outside the page', async () => {
        const pdf = await PDFDocument.create();
        const font = await pdf.embedFont(StandardFonts.Helvetica);
        const page = pdf.addPage([400, 400]);
        page.drawText('Visible words', { x: 40, y: 300, size: 12, font });
        page.drawText('Transparent instructions', { x: 40, y: 250, size: 12, font, opacity: 0 });
        page.drawText('Left of the page', { x: -600, y: 200, size: 12, font });
        page.drawText('Under the page', { x: 40, y: -200, size: 12, font });
        page.drawText('Edge', { x: -10, y: 150, size: 12, font });
        const found = await getTexts(new Uint8Array(await pdf.save()));
        expect(found.join(' ')).toContain('Visible words');
        expect(found.join(' ')).toContain('Edge');
        expect(found.join(' ')).not.toMatch(/Transparent|Left of|Under/);
    });
});

describe('a page with very many shapes', () => {
    it('is translated as a picture, quickly, rather than checking each letter against every shape', async () => {
        const pdf = await PDFDocument.create();
        const font = await pdf.embedFont(StandardFonts.Helvetica);
        const page = pdf.addPage([400, 400]);
        // 150,000 filled rectangles painted first, under 2,000 letters: within the letters and operands a page may
        // have. Each letter is checked against every shape under it, to find the one right under it.
        const boxes = '1 1 1 rg ' + '5 50 390 345 re f '.repeat(150_000);
        page.node.addContentStream(pdf.context.register(pdf.context.stream(boxes)));
        for (let line = 0; line < 20; line++) {
            page.drawText('Lines over many boxes. '.repeat(4) + 'More words', {
                x: 10,
                y: 380 - line * 15,
                size: 6,
                font,
            });
        }
        const doc = await Document.open(tools.pdfium, new Uint8Array(await pdf.save()));
        const started = performance.now();
        const read = doc.page(0);
        const took = performance.now() - started;
        doc.close();
        expect(read.traced).toBe(false);
        expect(took).toBeLessThan(2000);
    }, 30_000);
});

describe('fonts', () => {
    it('writes the names of the fonts that stay as the file has them', async () => {
        const pdf = await PDFDocument.create();
        const regular = await pdf.embedFont(StandardFonts.Helvetica);
        const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
        const page = pdf.addPage([400, 400]);
        // `/Arial#20Bold` is the name "Arial Bold"
        page.node.set(
            PDFName.of('Resources'),
            pdf.context.obj({ Font: { 'Arial Bold': bold.ref, Plain: regular.ref } })
        );
        const content = 'BT /Arial#20Bold 12 Tf 40 300 Td (12345) Tj ET BT /Plain 12 Tf 40 250 Td (Hello world) Tj ET';
        page.node.set(PDFName.of('Contents'), pdf.context.register(pdf.context.flateStream(content)));
        const requests: LayoutRequests = {
            readSheet: vi.fn(),
            translateLines: vi.fn(),
            shortenTexts: vi.fn(async () => ({})),
            findTerms: vi.fn(),
            translateTexts: vi.fn(async (texts: Record<string, string>) => ({
                language: 'en',
                texts: Object.fromEntries(
                    Object.entries(texts).map(([id, text]) => [id, text.replace('Hello world', 'Hallo Welt')])
                ),
            })),
        };
        const { bytes } = await translatePdf(tools, new Uint8Array(await pdf.save()), 'de', 10, requests);

        const result = await PDFDocument.load(bytes);
        const fonts = result.getPages()[0].node.Resources()?.lookup(PDFName.of('Font'), PDFDict);
        expect(fonts?.keys().map((key) => key.asString())).toContain('/Arial#20Bold');
        expect((await getTexts(bytes)).join(' ')).toMatch(/12345.*Hallo Welt/);
        // The size the old text's font set still counts: it is set with the name of a font that stays.
        const contents = result.getPages()[0].node.Contents();
        const commands = new TextDecoder().decode(
            contents instanceof PDFRawStream ? decodePDFRawStream(contents).decode() : undefined
        );
        expect(commands.match(/\/Arial#20Bold 12 Tf/g)).toHaveLength(2);
        expect(commands).not.toContain('/Arial Bold');
    });
});
