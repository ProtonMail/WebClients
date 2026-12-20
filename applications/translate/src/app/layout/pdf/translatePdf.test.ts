// @vitest-environment node
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFString, StandardFonts, rgb } from '@cantoo/pdf-lib';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

import type { LayoutRequests } from '../requests';
import { Document } from './document';
import { Fonts, loadFontCutter } from './fonts';
import { readBookmarks } from './links';
import { segments } from './paragraphs';
import { loadPdfium } from './pdfium';
import type { PdfTools } from './translatePdf';
import { translatePdf } from './translatePdf';

const { resolve } = createRequire(import.meta.url);
const load = async (path: string) => new Uint8Array(await readFile(path));

const TEXTS = {
    Heading: 'Überschrift',
    'A paragraph that runs over two lines, so that it has to be put together again.':
        'Ein Absatz über zwei Zeilen, der wieder zusammengesetzt werden muss.',
    Label: 'Etikett',
};

const createPdf = async (pageCount = 1) => {
    const pdf = await PDFDocument.create();
    const [regular, bold] = [
        await pdf.embedFont(StandardFonts.Helvetica),
        await pdf.embedFont(StandardFonts.HelveticaBold),
    ];
    for (let i = 0; i < pageCount; i++) {
        const page = pdf.addPage([420, 400]);
        page.drawText('Heading', { x: 40, y: 340, size: 17, font: bold });
        page.drawText('A paragraph that runs over two lines, so', { x: 40, y: 310, size: 11, font: regular });
        page.drawText('that it has to be put together again.', { x: 40, y: 297, size: 11, font: regular });
        // Outlined only: without a colour of either kind, pdf-lib fills it black, which hides the black label.
        page.drawRectangle({ x: 260, y: 240, width: 120, height: 30, borderWidth: 1, borderColor: rgb(0, 0, 0) });
        page.drawText('Label', { x: 275, y: 250, size: 11, font: regular });
    }
    return new Uint8Array(await pdf.save());
};

const createRequests = (texts: Record<string, string>): LayoutRequests => ({
    readSheet: vi.fn(),
    translateLines: vi.fn(),
    shortenTexts: vi.fn(async () => ({})),
    findTerms: vi.fn(async () => ({ language: 'en', terms: {} })),
    translateTexts: vi.fn(async (asked: Record<string, string>) => ({
        language: 'en',
        texts: Object.fromEntries(Object.entries(asked).map(([id, text]) => [id, texts[text] ?? text])),
    })),
});

describe('translatePdf', () => {
    let tools: PdfTools;

    afterEach(() => {
        vi.unstubAllGlobals();
    });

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

    const getTexts = async (bytes: Uint8Array<ArrayBuffer>, page = 0) => {
        const doc = await Document.open(tools.pdfium, bytes);
        const found = segments(doc.page(page).glyphs, () => true).map(({ text, rect, y }) => ({ text, x: rect.x0, y }));
        doc.close();
        return found;
    };

    it('puts each translation where its original was, and takes the original out', async () => {
        const { bytes, language, texts, hasChanged } = await translatePdf(
            tools,
            await createPdf(),
            'de',
            10,
            createRequests(TEXTS)
        );
        expect({ language, hasChanged }).toEqual({ language: 'en', hasChanged: true });
        expect(texts).toEqual([Object.values(TEXTS)]);

        const found = await getTexts(bytes);
        expect(found[0]).toMatchObject({ text: 'Überschrift' });
        expect(found[0].x).toBeCloseTo(40, 0);
        expect(found[0].y).toBeCloseTo(400 - 340, 0);
        expect(
            found
                .slice(1, -1)
                .map(({ text }) => text)
                .join(' ')
        ).toBe(Object.values(TEXTS)[1]);
        expect(found.at(-1)).toMatchObject({ text: 'Etikett' });
    });

    it('sends no text nobody sees: in the colour of what is behind it, under a later box, or too small', async () => {
        const pdf = await PDFDocument.create();
        const font = await pdf.embedFont(StandardFonts.Helvetica);
        const page = pdf.addPage([420, 400]);
        page.drawText('Seen on the page', { x: 40, y: 360, size: 11, font });
        page.drawText('White on the white page', { x: 40, y: 330, size: 11, font, color: rgb(1, 1, 1) });
        page.drawRectangle({ x: 30, y: 280, width: 300, height: 30, color: rgb(0, 0, 0) });
        page.drawText('White on a black box', { x: 40, y: 290, size: 11, font, color: rgb(1, 1, 1) });
        page.drawText('Black on a black box', { x: 200, y: 290, size: 11, font, color: rgb(0, 0, 0) });
        page.drawText('Under a white box drawn later', { x: 40, y: 240, size: 11, font });
        page.drawRectangle({ x: 30, y: 230, width: 300, height: 30, color: rgb(1, 1, 1) });
        page.drawText('One point', { x: 40, y: 200, size: 1, font });
        const requests = createRequests({});
        await translatePdf(tools, new Uint8Array(await pdf.save()), 'de', 10, requests);
        const asked = vi.mocked(requests.translateTexts).mock.calls.flatMap(([all]) => Object.values(all));
        expect(asked).toEqual(['Seen on the page', 'White on a black box']);
    });

    it('translates a document with a page that stays as it is, in a font no translation needs', async () => {
        const pdf = await PDFDocument.create();
        const [regular, bold] = [
            await pdf.embedFont(StandardFonts.Helvetica),
            await pdf.embedFont(StandardFonts.HelveticaBold),
        ];
        pdf.addPage([420, 400]).drawText('Label', { x: 40, y: 300, size: 11, font: regular });
        // Nothing on this page changes: the bold font is never loaded for it.
        pdf.addPage([420, 400]).drawText('Heading', { x: 40, y: 300, size: 17, font: bold });
        const data = new Uint8Array(await pdf.save());
        // Fonts of its own: the other tests loaded the bold one already.
        const fresh = { ...tools, fonts: new Fonts((url) => load(fileURLToPath(url))) };
        const { bytes, hasChanged } = await translatePdf(fresh, data, 'de', 10, createRequests({ Label: 'Etikett' }));
        expect(hasChanged).toBe(true);
        expect((await getTexts(bytes, 0)).map(({ text }) => text)).toEqual(['Etikett']);
        expect((await getTexts(bytes, 1)).map(({ text }) => text)).toEqual(['Heading']);
    });

    it('fills the space between a title and its page number with dots again', async () => {
        const pdf = await PDFDocument.create();
        const font = await pdf.embedFont(StandardFonts.Helvetica);
        const page = pdf.addPage([420, 400]);
        const entries = [
            { title: 'Basic Shell Features', number: '5', y: 300 },
            { title: 'Arrays', number: '12', y: 286 },
        ];
        for (const { title, number, y } of entries) {
            page.drawText(title, { x: 40, y, size: 11, font });
            const start = 40 + font.widthOfTextAtSize(title, 11);
            for (let x = 340; x > start + 4; x -= 6) {
                page.drawText('.', { x, y, size: 11, font });
            }
            page.drawText(number, { x: 350, y, size: 11, font });
        }
        const requests = createRequests({ 'Basic Shell Features': 'Grundlegende Funktionen der Shell' });
        const { bytes } = await translatePdf(tools, new Uint8Array(await pdf.save()), 'de', 10, requests);
        expect(requests.translateTexts).toHaveBeenCalledWith(
            { 0: 'Basic Shell Features', 1: 'Arrays' },
            'document',
            { before: '', after: '' },
            expect.any(Function)
        );

        const doc = await Document.open(tools.pdfium, bytes);
        const line = doc.page(0).glyphs.filter(({ c, y }) => c.trim() && Math.abs(y - (400 - 300)) < 1);
        doc.close();
        line.sort((a, b) => a.x0 - b.x0);
        expect(line.map(({ c }) => c).join('')).toMatch(/^GrundlegendeFunktionenderShell\.{15,30}5$/);
        line.slice(1).forEach(({ x0 }, i) => expect(x0).toBeGreaterThan(line[i].x1 - 0.5));
        expect(line.at(-2)?.x0).toBeCloseTo(line.at(-3)!.x0 + 6, 0);
        expect(line.at(-1)?.x0).toBeCloseTo(350, -1);
    });

    it('leaves a document alone whose text stays the same', async () => {
        const data = await createPdf();
        const { bytes, hasChanged } = await translatePdf(tools, data, 'en', 10, createRequests({}));
        expect(hasChanged).toBe(false);
        expect(bytes).toBe(data);
    });

    it('sets a language the user named as text when a sample of it is in letters the fonts have', async () => {
        const requests = createRequests(TEXTS);
        const { bytes, asPictures } = await translatePdf(tools, await createPdf(), 'custom:Swiss German', 10, requests);
        expect(asPictures).toBe(false);
        // The sample first, then the page.
        expect(requests.translateTexts).toHaveBeenCalledTimes(2);
        expect(requests.readSheet).not.toHaveBeenCalled();
        expect((await getTexts(bytes)).map(({ text }) => text)).toContain('Überschrift');
    });

    it('does not ask for a sample of a listed language', async () => {
        const requests = createRequests(TEXTS);
        const { asPictures } = await translatePdf(tools, await createPdf(), 'de', 10, requests);
        expect(asPictures).toBe(false);
        expect(requests.translateTexts).toHaveBeenCalledTimes(1);
    });

    it('keeps text its fonts cannot show', async () => {
        const { bytes } = await translatePdf(
            tools,
            await createPdf(),
            'de',
            10,
            createRequests({ ...TEXTS, Label: '標籤' })
        );
        const texts = (await getTexts(bytes)).map(({ text }) => text);
        expect(texts).toContain('Label');
        expect(texts).toContain('Überschrift');
    });

    it('sends only text, page by page, and tells how far it is', async () => {
        const requests = createRequests(TEXTS);
        const onPages = vi.fn();
        const onProgress = vi.fn();
        await translatePdf(tools, await createPdf(3), 'de', 3, requests, { onPages, onProgress });
        expect(onPages).toHaveBeenCalledWith([
            [420, 400],
            [420, 400],
            [420, 400],
        ]);
        expect(requests.translateTexts).toHaveBeenCalledTimes(3);
        expect(requests.readSheet).not.toHaveBeenCalled();
        const [done, total] = onProgress.mock.lastCall!;
        expect(done).toBe(total);
    });

    it('leaves lines of code alone, and keeps them apart from the text', async () => {
        const pdf = await PDFDocument.create();
        const [font, code] = [
            await pdf.embedFont(StandardFonts.TimesRoman),
            await pdf.embedFont(StandardFonts.Courier),
        ];
        const page = pdf.addPage([420, 400]);
        page.drawText('The syntax of this command is as follows here:', { x: 40, y: 340, size: 11, font });
        page.drawText('for name in words; do commands; done', { x: 64, y: 326, size: 11, font: code });
        page.drawText('Run the commands once for each of the words.', { x: 40, y: 312, size: 11, font });
        const requests = createRequests({
            'Run the commands once for each of the words.': 'Führt die Befehle für jedes Wort einmal aus.',
        });
        const { bytes } = await translatePdf(tools, new Uint8Array(await pdf.save()), 'de', 10, requests);
        expect(requests.translateTexts).toHaveBeenCalledWith(
            {
                0: 'The syntax of this command is as follows here:',
                1: 'Run the commands once for each of the words.',
            },
            'document',
            { before: '', after: '' },
            expect.any(Function)
        );
        const texts = (await getTexts(bytes)).map(({ text }) => text.trim());
        expect(texts).toContain('for name in words; do commands; done');
        expect(texts).toContain('Führt die Befehle für jedes Wort einmal aus.');
    });

    it('can translate its own results', async () => {
        const first = await translatePdf(tools, await createPdf(), 'de', 10, createRequests(TEXTS));
        // Only one text changes: the others are still shown in the fonts of the first translation.
        const second = await translatePdf(tools, first.bytes, 'fr', 10, createRequests({ Etikett: 'Étiquette' }));
        const found = (await getTexts(second.bytes)).map(({ text }) => text);
        expect(found).toContain('Überschrift');
        expect(found).toContain('Étiquette');
        const doc = await Document.open(tools.pdfium, second.bytes);
        const heading = doc.page(0).glyphs.find(({ c }) => c === 'Ü');
        doc.close();
        expect(heading?.font.bold).toBe(true);
    });

    it('moves links along with their words', async () => {
        const pdf = await PDFDocument.create();
        const font = await pdf.embedFont(StandardFonts.Helvetica);
        const page = pdf.addPage([420, 400]);
        page.drawText('You will find more about this in the manual.', { x: 40, y: 300, size: 11, font });
        const start = 40 + font.widthOfTextAtSize('You will find more about this in the ', 11);
        const link = pdf.context.obj({
            Type: 'Annot',
            Subtype: 'Link',
            Rect: [start, 297, start + font.widthOfTextAtSize('manual', 11), 309],
            A: { S: 'URI', URI: PDFString.of('https://example.com') },
        });
        page.node.set(PDFName.of('Annots'), pdf.context.obj([pdf.context.register(link)]));
        const requests = createRequests({
            'You will find more about this in the <x1>manual</x1>.': 'Im <x1>Handbuch</x1> steht mehr dazu.',
        });
        const { bytes } = await translatePdf(tools, new Uint8Array(await pdf.save()), 'de', 10, requests);

        const result = await PDFDocument.load(bytes);
        const [moved] = result
            .getPage(0)
            .node.Annots()!
            .asArray()
            .map((ref) => result.context.lookup(ref, PDFDict));
        const [x0, , x1] = moved.lookup(PDFName.of('Rect'), PDFArray).asArray().map(Number);
        expect(x0).toBeCloseTo(40 + font.widthOfTextAtSize('Im ', 11), 0);
        expect(x1 - x0).toBeCloseTo(font.widthOfTextAtSize('Handbuch', 11), 0);
        expect(moved.lookup(PDFName.of('A'), PDFDict).lookup(PDFName.of('URI'), PDFString).asString()).toBe(
            'https://example.com'
        );
    });

    it('translates bookmarks, with the words of the headings where it can', async () => {
        const pdf = await PDFDocument.load(await createPdf());
        const { context } = pdf;
        const [first, second] = [context.nextRef(), context.nextRef()];
        context.assign(first, context.obj({ Title: PDFString.of('1.2 Heading'), Next: second }));
        context.assign(second, context.obj({ Title: PDFString.of('Further reading'), Prev: first }));
        pdf.catalog.set(PDFName.of('Outlines'), context.obj({ First: first, Last: second, Count: 2 }));
        const requests = createRequests({ ...TEXTS, 'Further reading': 'Weiterführendes' });
        const { bytes } = await translatePdf(tools, new Uint8Array(await pdf.save()), 'de', 10, requests);
        const { catalog } = await PDFDocument.load(bytes);
        expect(readBookmarks(catalog).map(({ title }) => title)).toEqual(['1.2 Überschrift', 'Weiterführendes']);
        expect(requests.translateTexts).toHaveBeenLastCalledWith({ 1: 'Further reading' }, 'bookmarks');
    });

    it('shows every page as finished while the bookmarks are still being translated', async () => {
        const pdf = await PDFDocument.load(await createPdf(3));
        const bookmark = pdf.context.register(pdf.context.obj({ Title: PDFString.of('Further reading') }));
        pdf.catalog.set(PDFName.of('Outlines'), pdf.context.obj({ First: bookmark, Last: bookmark, Count: 1 }));
        // Node has no canvas. What is on the pages is tested elsewhere.
        vi.stubGlobal('ImageData', vi.fn());
        vi.stubGlobal(
            'OffscreenCanvas',
            vi.fn(function () {
                return { getContext: () => ({ putImageData: vi.fn() }) };
            })
        );
        const finished = new Set<number>();
        let finishedBefore = 0;
        const requests = createRequests(TEXTS);
        const { translateTexts } = requests;
        requests.translateTexts = async (texts, kind) => {
            if (kind === 'bookmarks') {
                await vi.waitFor(() => expect(finished.size).toBe(3), 3000).catch(() => undefined);
                finishedBefore = finished.size;
            }
            return translateTexts(texts, kind);
        };
        await translatePdf(tools, new Uint8Array(await pdf.save()), 'de', 10, requests, {
            onPage: (page, _, isFinished) => isFinished && finished.add(page),
        });
        expect(finishedBefore).toBe(3);
    });

    it('translates a sentence that goes on on the next page in one piece', async () => {
        const pdf = await PDFDocument.create();
        const font = await pdf.embedFont(StandardFonts.Helvetica);
        const addPage = (lines: string[], number: number) => {
            const page = pdf.addPage([420, 400]);
            page.drawText('Chapter 1: Trains', { x: 40, y: 370, size: 11, font });
            lines.forEach((line, index) => page.drawText(line, { x: 40, y: 300 - index * 13, size: 11, font }));
            page.drawText(`${number}`, { x: 200, y: 20, size: 11, font });
        };
        addPage(
            [
                'In the evening the passengers of the last train were told that',
                'all of the connections to the north would be cancelled until',
            ],
            1
        );
        addPage(['the storm was over.'], 2);
        const source =
            'In the evening the passengers of the last train were told that all of the connections to the north would be cancelled until the storm was over.';
        const target =
            'Am Abend erfuhren die Fahrgäste des letzten Zuges, dass alle Verbindungen in den Norden ausfallen, bis der Sturm vorüber ist.';
        const requests = createRequests({ [source]: target });
        const { bytes, texts } = await translatePdf(tools, new Uint8Array(await pdf.save()), 'de', 10, requests);

        const asked = vi.mocked(requests.translateTexts).mock.calls.flatMap(([all]) => Object.values(all));
        expect(asked).toContain(source);
        expect(asked).not.toContain('the storm was over.');
        const getBody = async (page: number) =>
            (await getTexts(bytes, page))
                .filter(({ y }) => y > 60 && y < 360)
                .map(({ text }) => text)
                .join(' ');
        const parts = [await getBody(0), await getBody(1)];
        expect(parts.join(' ')).toBe(target);
        expect(parts.every((part) => part.length > 10)).toBe(true);
        expect(texts).toHaveLength(2);
    });

    it('asks for a shorter wording when a translation would be much too small', async () => {
        const [, source] = Object.keys(TEXTS);
        const long = `${TEXTS[source as keyof typeof TEXTS]} `.repeat(4).trim();
        const short = `${TEXTS[source as keyof typeof TEXTS]} `.repeat(3).trim();
        const requests = createRequests({ [source]: long });
        requests.shortenTexts = vi.fn(async (texts) => Object.fromEntries(Object.keys(texts).map((id) => [id, short])));
        const pdf = await PDFDocument.load(await createPdf());
        // Right below, so that there is no room to grow
        const font = await pdf.embedFont(StandardFonts.Helvetica);
        pdf.getPage(0).drawText('This line stays where it is.', { x: 40, y: 282, size: 7, font });
        const { texts } = await translatePdf(tools, new Uint8Array(await pdf.save()), 'de', 10, requests);
        expect(requests.shortenTexts).toHaveBeenCalledWith({
            0: { original: source, translation: long, wordsToSave: expect.any(Number) },
        });
        expect(texts[0]).toContain(short);
    });

    describe('editing', () => {
        it('makes the PDF again with a paragraph changed, without asking anything', async () => {
            const requests = createRequests(TEXTS);
            const { editing } = await translatePdf(tools, await createPdf(), 'de', 10, requests);
            const parts = editing!.parts();
            expect(parts.map(({ target }) => target)).toEqual(Object.values(TEXTS));
            // The label lies in its box, at the right of the page, where it was drawn: 275 points from the left.
            const [labelPlace] = parts[2].places;
            expect(labelPlace.page).toBe(0);
            expect(labelPlace.rect.x0).toBeCloseTo(275, 0);
            vi.mocked(requests.translateTexts).mockClear();

            const label = parts.find(({ target }) => target === 'Etikett')!;
            const changed = await editing!.rebuild({ [label.id]: 'Schild' });
            expect(requests.translateTexts).not.toHaveBeenCalled();
            const found = (await getTexts(changed.bytes)).map(({ text }) => text);
            expect(found[0]).toBe('Überschrift');
            expect(found.at(-1)).toBe('Schild');
            // Only once: the original is taken out, and so is the first translation.
            expect(found.filter((text) => /Label|Etikett|Schild/.test(text))).toEqual(['Schild']);

            const again = await editing!.rebuild({ [parts[0].id]: 'Titel' });
            const foundAgain = (await getTexts(again.bytes)).map(({ text }) => text);
            expect([foundAgain[0], foundAgain.at(-1)]).toEqual(['Titel', 'Schild']);
            expect(editing!.parts().map(({ target }) => target)).toEqual(['Titel', Object.values(TEXTS)[1], 'Schild']);
        });

        it('offers a sentence that goes on on the next page as one part, and divides a new one again', async () => {
            const pdf = await PDFDocument.create();
            const font = await pdf.embedFont(StandardFonts.Helvetica);
            const addPage = (lines: string[]) => {
                const page = pdf.addPage([420, 400]);
                lines.forEach((line, index) => page.drawText(line, { x: 40, y: 300 - index * 13, size: 11, font }));
            };
            addPage([
                'In the evening the passengers of the last train were told that',
                'all of the connections to the north would be cancelled until',
            ]);
            addPage(['the storm was over.']);
            const source =
                'In the evening the passengers of the last train were told that all of the connections to the north would be cancelled until the storm was over.';
            const target =
                'Am Abend erfuhren die Fahrgäste des letzten Zuges, dass alle Verbindungen in den Norden ausfallen, bis der Sturm vorüber ist.';
            const { editing } = await translatePdf(
                tools,
                new Uint8Array(await pdf.save()),
                'de',
                10,
                createRequests({ [source]: target })
            );
            const parts = editing!.parts();
            expect(parts).toMatchObject([{ id: '0:0', source, target }]);
            expect(parts[0].places.map(({ page }) => page)).toEqual([0, 1]);

            const changed =
                'Am Abend hörten die Reisenden im letzten Zug, dass bis zum Ende des Sturms keine Züge nach Norden fahren würden.';
            const { bytes } = await editing!.rebuild({ '0:0': changed });
            const pages = [await getTexts(bytes, 0), await getTexts(bytes, 1)].map((found) =>
                found.map(({ text }) => text).join(' ')
            );
            expect(pages.join(' ')).toBe(changed);
            expect(pages.every((page) => page.length > 10)).toBe(true);
        });

        it('keeps the translated bookmarks when the PDF is made again', async () => {
            const pdf = await PDFDocument.load(await createPdf());
            const { context } = pdf;
            const first = context.nextRef();
            context.assign(first, context.obj({ Title: PDFString.of('Further reading') }));
            pdf.catalog.set(PDFName.of('Outlines'), context.obj({ First: first, Last: first, Count: 1 }));
            const requests = createRequests({ ...TEXTS, 'Further reading': 'Weiterführendes' });
            const { editing } = await translatePdf(tools, new Uint8Array(await pdf.save()), 'de', 10, requests);
            const { bytes } = await editing!.rebuild({});
            const { catalog } = await PDFDocument.load(bytes);
            expect(readBookmarks(catalog).map(({ title }) => title)).toEqual(['Weiterführendes']);
        });
    });

    it('explains why a document is refused', async () => {
        const translate = (data: Uint8Array<ArrayBuffer>) => translatePdf(tools, data, 'de', 2, createRequests(TEXTS));
        await expect(translate(await createPdf(3))).rejects.toMatchObject({ reason: 'tooManyPages' });
        await expect(translate(new TextEncoder().encode('%PDF-1.4 nothing'))).rejects.toMatchObject({
            reason: 'damaged',
        });
        const locked = await PDFDocument.load(await createPdf());
        locked.encrypt({ userPassword: 'secret', ownerPassword: 'secret' });
        await expect(translate(new Uint8Array(await locked.save()))).rejects.toMatchObject({ reason: 'locked' });
    });

    describe('with the fonts of the document', () => {
        const getFontFiles = async (bytes: Uint8Array<ArrayBuffer>) => {
            const { context } = await PDFDocument.load(bytes);
            const dicts = context
                .enumerateIndirectObjects()
                .flatMap(([, item]) => (item instanceof PDFDict ? item : []));
            const count = (key: string) => dicts.filter((dict) => dict.has(PDFName.of(key))).length;
            return { bundled: count('FontFile2'), extra: count('FontFile3'), drawn: count('CharProcs') };
        };

        const createLine = async (font: (pdf: PDFDocument) => Record<string, unknown>, commands: string) => {
            const pdf = await PDFDocument.create();
            const page = pdf.addPage([420, 400]);
            page.node.setFontDictionary(PDFName.of('F1'), pdf.context.register(pdf.context.obj(font(pdf) as never)));
            page.node.set(PDFName.of('Contents'), pdf.context.register(pdf.context.stream(commands)));
            return new Uint8Array(await pdf.save());
        };
        const getHelvetica = () => ({
            Type: 'Font',
            Subtype: 'Type1',
            BaseFont: 'Helvetica',
            Encoding: 'MacRomanEncoding',
        });

        it('uses them again and adds only the letters they lack', async () => {
            const source = 'Unter dem Tor warten heute vier Boote auf den Start';
            const target = 'Über dem Tor warten heute fünf Boote auf den Start';
            // Standard fonts aren't in a document. A translated document has one that is, with only the letters it needs.
            const { bytes: embedded } = await translatePdf(
                tools,
                await createLine(getHelvetica, 'BT /F1 11 Tf 40 300 Td (Placeholder) Tj ET'),
                'de',
                10,
                createRequests({ Placeholder: source })
            );
            expect(await getFontFiles(embedded)).toEqual({ bundled: 1, extra: 0, drawn: 0 });

            const { bytes } = await translatePdf(tools, embedded, 'de', 10, createRequests({ [source]: target }));
            expect((await getTexts(bytes)).map(({ text }) => text).join(' ')).toBe(target);
            expect(await getFontFiles(bytes)).toEqual({ bundled: 1, extra: 1, drawn: 0 });
        });

        it('replaces a font that has too few of the letters', async () => {
            const source = 'Anna nennt Hannah';
            const { bytes: embedded } = await translatePdf(
                tools,
                await createLine(getHelvetica, 'BT /F1 11 Tf 40 300 Td (Placeholder) Tj ET'),
                'de',
                10,
                createRequests({ Placeholder: source })
            );
            const target = 'Quick brown foxes';
            const { bytes } = await translatePdf(tools, embedded, 'en', 10, createRequests({ [source]: target }));
            expect((await getTexts(bytes)).map(({ text }) => text).join(' ')).toBe(target);
            expect(await getFontFiles(bytes)).toEqual({ bundled: 1, extra: 0, drawn: 0 });
        });

        it('adds drawn letters to a font of drawn letters', async () => {
            const bytes = await createLine(
                ({ context }) => ({
                    Type: 'Font',
                    Subtype: 'Type3',
                    FontBBox: [0, 0, 500, 700],
                    FontMatrix: [0.001, 0, 0, 0.001, 0, 0],
                    CharProcs: {
                        small: context.register(
                            context.stream('500 0 0 0 450 500 d1 50 0 m 450 0 l 450 500 l 50 500 l h f')
                        ),
                        high: context.register(
                            context.stream('500 0 0 0 450 700 d1 50 0 m 450 0 l 450 700 l 50 700 l h f')
                        ),
                    },
                    Encoding: { Type: 'Encoding', Differences: [101, 'small', 108, 'high'] },
                    FirstChar: 101,
                    LastChar: 108,
                    Widths: [500, 0, 0, 0, 0, 0, 0, 500],
                    Resources: {},
                    ToUnicode: context.register(
                        context.stream(
                            'begincmap 1 begincodespacerange <00> <FF> endcodespacerange 2 beginbfchar <65> <0065> <6C> <006C> endbfchar endcmap'
                        )
                    ),
                }),
                'BT /F1 11 Tf 40 300 Td (elleelle) Tj ET'
            );
            const translated = await translatePdf(tools, bytes, 'fr', 10, createRequests({ elleelle: 'ellé ellé' }));
            expect((await getTexts(translated.bytes)).map(({ text }) => text)).toEqual(['ellé ellé']);
            expect(await getFontFiles(translated.bytes)).toEqual({ bundled: 0, extra: 0, drawn: 2 });
        });

        it('leaves text alone that is cut off', async () => {
            const commands = [
                'BT /F1 11 Tf 40 300 Td (Visible) Tj ET',
                'q 0 200 420 50 re W n BT /F1 11 Tf 40 100 Td (Hidden) Tj ET Q',
            ];
            const requests = createRequests({ Visible: 'Sichtbar', Hidden: 'Versteckt' });
            const { texts } = await translatePdf(
                tools,
                await createLine(getHelvetica, commands.join('\n')),
                'de',
                10,
                requests
            );
            expect(texts).toEqual([['Sichtbar']]);
        });

        it('sends text on a form or beside a clipped box, whose colours are not known', async () => {
            const pdf = await PDFDocument.create();
            const font = await pdf.embedFont(StandardFonts.Helvetica);
            const inner = await PDFDocument.create();
            inner.addPage([420, 400]).drawRectangle({ x: 30, y: 280, width: 300, height: 30, color: rgb(0, 0, 0) });
            const [form] = await pdf.embedPdf(await inner.save());
            const page = pdf.addPage([420, 400]);
            page.drawPage(form!);
            page.drawText('White on a black form', { x: 40, y: 290, size: 11, font, color: rgb(1, 1, 1) });
            page.drawText('Beside a clipped box', { x: 200, y: 160, size: 11, font });
            // A black box over the whole line, clipped to its first 100 points, drawn after the text
            page.node.addContentStream(
                pdf.context.register(pdf.context.stream('q 30 150 100 30 re W n 0 g 30 150 300 30 re f Q'))
            );
            const requests = createRequests({});
            await translatePdf(tools, new Uint8Array(await pdf.save()), 'de', 10, requests);
            const asked = vi.mocked(requests.translateTexts).mock.calls.flatMap(([all]) => Object.values(all));
            expect(asked).toEqual(['White on a black form', 'Beside a clipped box']);
        });

        it('reads words with ligatures as InDesign writes them', async () => {
            // A space is hidden behind the ligature.
            const bytes = await createLine(getHelvetica, 'BT /F1 11 Tf 40 300 Td [(of\\336) 400 ( ) -122 (ce)] TJ ET');
            expect((await getTexts(bytes)).map(({ text }) => text)).toEqual(['office']);
        });
    });
});
