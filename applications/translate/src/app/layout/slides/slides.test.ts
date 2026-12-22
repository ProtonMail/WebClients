// @vitest-environment node
import { DOMParser, XMLSerializer } from '@xmldom/xmldom';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';

import type { XmlTools } from '../office/file';
import { translateOffice } from '../office/translate';
import type { LayoutRequests } from '../requests';
import { findRelationshipTags, readSlides } from './slides';

// happy-dom can't read XML with namespaces: xmldom stands in for the browser's own parser.
const xml: XmlTools = {
    parse: (text) => new DOMParser().parseFromString(text, 'application/xml') as unknown as Document,
    serialize: (node) => new XMLSerializer().serializeToString(node as never),
};

const NAMESPACES =
    'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
const DECLARATION = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const RELATIONS = 'http://schemas.openxmlformats.org/package/2006/relationships';
const TYPES = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

const relations = (list: [id: string, type: string, target: string][]) =>
    `<Relationships xmlns="${RELATIONS}">${list.map(([id, type, target]) => `<Relationship Id="${id}" Type="${TYPES}/${type}" Target="${target}"/>`).join('')}</Relationships>`;

const shape = (body: string, bodyProperties = '<a:bodyPr/>') =>
    `<p:sp><p:nvSpPr><p:cNvPr id="2" name="Box"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr/><p:txBody>${bodyProperties}<a:lstStyle/>${body}</p:txBody></p:sp>`;
const slide = (shapes: string) =>
    `${DECLARATION}<p:sld ${NAMESPACES}><p:cSld><p:spTree><p:nvGrpSpPr/><p:grpSpPr/>${shapes}</p:spTree></p:cSld></p:sld>`;
const paragraph = (text: string) => `<a:p><a:r><a:rPr lang="en-US"/><a:t>${text}</a:t></a:r></a:p>`;

/** A presentation whose slides are listed in another order than their names */
const createSlidesFile = (slides: string[], extra: Record<string, string> = {}) =>
    zipSync({
        '[Content_Types].xml': strToU8('<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>'),
        'ppt/presentation.xml': strToU8(
            `${DECLARATION}<p:presentation ${NAMESPACES}><p:sldIdLst>${slides.map((_, index) => `<p:sldId id="${256 + index}" r:id="rId${slides.length - index}"/>`).join('')}</p:sldIdLst><p:defaultTextStyle><a:lvl1pPr><a:defRPr lang="en-US"/></a:lvl1pPr></p:defaultTextStyle></p:presentation>`
        ),
        'ppt/_rels/presentation.xml.rels': strToU8(
            relations(
                slides.map((_, index) => [
                    `rId${slides.length - index}`,
                    'slide',
                    `slides/slide${slides.length - index}.xml`,
                ])
            )
        ),
        ...Object.fromEntries(
            slides.map((content, index) => [`ppt/slides/slide${slides.length - index}.xml`, strToU8(content)])
        ),
        ...Object.fromEntries(Object.entries(extra).map(([name, text]) => [name, strToU8(text)])),
    }) as Uint8Array<ArrayBuffer>;

const createRequests = (answers: Record<string, string>) => {
    const asked: string[] = [];
    const requests = {
        translateTexts: vi.fn(async (texts: Record<string, string>) => {
            asked.push(...Object.values(texts));
            return {
                language: 'en',
                texts: Object.fromEntries(Object.entries(texts).map(([id, text]) => [id, answers[text] ?? text])),
            };
        }),
    } as unknown as LayoutRequests;
    return { requests, asked };
};

const translate = async (file: Uint8Array<ArrayBuffer>, target: string, requests: LayoutRequests) => {
    const deck = readSlides(file, xml);
    await translateOffice(deck, target, requests);
    return deck.save({ language: target });
};
const readPart = (bytes: Uint8Array<ArrayBuffer>, name: string) => strFromU8(unzipSync(bytes)[name]);

describe('readSlides', () => {
    it('reads the slides in the order of the presentation, each with its notes', async () => {
        const { requests, asked } = createRequests({});
        const file = createSlidesFile(
            [slide(shape(paragraph('First slide'))), slide(shape(paragraph('Second slide')))],
            {
                'ppt/slides/_rels/slide2.xml.rels': relations([
                    ['rId1', 'notesSlide', '../notesSlides/notesSlide1.xml'],
                ]),
                'ppt/notesSlides/notesSlide1.xml': `${DECLARATION}<p:notes ${NAMESPACES}><p:cSld><p:spTree>${shape(paragraph('Notes of the first'))}</p:spTree></p:cSld></p:notes>`,
            }
        );
        await translate(file, 'fr', requests);
        expect(asked).toEqual(['First slide', 'Notes of the first', 'Second slide']);
    });

    it('never reads a slide part the presentation does not list', async () => {
        const { requests, asked } = createRequests({});
        const file = createSlidesFile([slide(shape(paragraph('Listed')))], {
            'ppt/slides/slide9.xml': slide(shape(paragraph('Unlisted'))),
        });
        await translate(file, 'fr', requests);
        expect(asked).toEqual(['Listed']);
    });

    it("reads a presentation that quotes its slides' ids with single quotes", () => {
        const file = unzipSync(createSlidesFile([slide(shape(paragraph('Listed')))]));
        file['ppt/presentation.xml'] = strToU8(
            strFromU8(file['ppt/presentation.xml']).replace('r:id="rId1"', "r:id='rId1'")
        );
        file['ppt/slides/slide9.xml'] = strToU8(slide(shape(paragraph('Unlisted'))));
        const deck = readSlides(zipSync(file) as Uint8Array<ArrayBuffer>, xml);
        expect(deck.paragraphs.map(({ plain }) => plain)).toEqual(['Listed']);
    });

    it("doesn't send the text of shapes PowerPoint doesn't show, or text too small to read", async () => {
        const { requests, asked } = createRequests({});
        const placed = (text: string, { hidden = '', x = 0, cx = 914400 } = {}) =>
            `<p:sp><p:nvSpPr><p:cNvPr id="3" name="Box"${hidden}/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${x}" y="0"/><a:ext cx="${cx}" cy="457200"/></a:xfrm></p:spPr><p:txBody><a:bodyPr/><a:lstStyle/>${paragraph(text)}</p:txBody></p:sp>`;
        const MC = 'http://schemas.openxmlformats.org/markup-compatibility/2006';
        const file = createSlidesFile([
            slide(
                [
                    placed('Shown'),
                    placed('Hidden shape', { hidden: ' hidden="1"' }),
                    placed('No width', { cx: 0 }),
                    placed('Off the slide', { x: 99_000_000 }),
                    shape('<a:p><a:r><a:rPr lang="en-US" sz="100"/><a:t>One point</a:t></a:r></a:p>'),
                    `<mc:AlternateContent xmlns:mc="${MC}"><mc:Choice Requires="p14">${shape(paragraph('Choice'))}</mc:Choice><mc:Fallback>${shape(paragraph('Fallback'))}</mc:Fallback></mc:AlternateContent>`,
                ].join('')
            ),
        ]);
        const files = unzipSync(file);
        files['ppt/presentation.xml'] = strToU8(
            strFromU8(files['ppt/presentation.xml']).replace(
                '<p:defaultTextStyle>',
                '<p:sldSz cx="12192000" cy="6858000"/><p:defaultTextStyle>'
            )
        );
        await translate(zipSync(files) as Uint8Array<ArrayBuffer>, 'fr', requests);
        expect(asked).toEqual(['Shown', 'Choice']);
    });

    it('refuses two relationships with one id', () => {
        const file = createSlidesFile([slide(shape(paragraph('Listed')))], {
            'ppt/slides/_rels/slide1.xml.rels': relations([
                ['rId1', 'notesSlide', '../notesSlides/notesSlide1.xml'],
                ['rId1', 'notesSlide', '../notesSlides/notesSlide2.xml'],
            ]),
        });
        expect(() => readSlides(file, xml)).toThrow(expect.objectContaining({ reason: 'damaged' }));
    });

    it('keeps formatting, links, line breaks and fields, and marks the new language', async () => {
        const source = 'Night trains are a <x1>relic</x1>.<x2/>See the <x3>report</x3>';
        const { requests } = createRequests({
            [source]: 'Les trains de nuit sont une <x1>relique</x1>.<x2/>Voir le <x3>rapport</x3>',
        });
        const body = `<a:p><a:pPr algn="l"/><a:r><a:rPr lang="en-US"/><a:t>Night trains are a </a:t></a:r><a:r><a:rPr lang="en-US" b="1"/><a:t>relic</a:t></a:r><a:r><a:rPr lang="en-US"/><a:t>.</a:t></a:r><a:br><a:rPr lang="en-US"/></a:br><a:r><a:rPr lang="en-US"/><a:t>See the </a:t></a:r><a:r><a:rPr lang="en-US"><a:hlinkClick r:id="rId9"/></a:rPr><a:t>report</a:t></a:r><a:endParaRPr lang="en-US"/></a:p><a:p><a:fld id="{1}" type="slidenum"><a:rPr lang="en-US"/><a:t>1</a:t></a:fld></a:p>`;
        const bytes = await translate(createSlidesFile([slide(shape(body))]), 'fr', requests);
        const part = readPart(bytes, 'ppt/slides/slide1.xml');
        expect(part).toContain(
            '<a:p><a:pPr algn="l"/><a:r><a:rPr lang="fr-FR"/><a:t>Les trains de nuit sont une </a:t></a:r><a:r><a:rPr lang="fr-FR" b="1"/><a:t>relique</a:t></a:r><a:r><a:rPr lang="fr-FR"/><a:t>.</a:t></a:r><a:br><a:rPr lang="fr-FR"/></a:br><a:r><a:rPr lang="fr-FR"/><a:t>Voir le </a:t></a:r><a:r><a:rPr lang="fr-FR"><a:hlinkClick r:id="rId9"/></a:rPr><a:t>rapport</a:t></a:r><a:endParaRPr lang="fr-FR"/></a:p>'
        );
        expect(part).toContain('<a:fld id="{1}" type="slidenum"><a:rPr lang="fr-FR"/><a:t>1</a:t></a:fld>');
        expect(readPart(bytes, 'ppt/presentation.xml')).toContain('<a:defRPr lang="fr-FR"/>');
    });

    it('shrinks the text of boxes whose text grew, as PowerPoint does', async () => {
        const { requests } = createRequests({
            'Short words': 'Des mots qui sont bien plus longs',
            'Grows with it': 'Grandit avec son texte, lui, sans rien changer',
            'A cell': 'Une cellule de tableau bien plus longue',
        });
        const table = `<p:graphicFrame><a:graphic><a:graphicData><a:tbl><a:tr><a:tc><a:txBody><a:bodyPr/>${paragraph('A cell')}</a:txBody></a:tc></a:tr></a:tbl></a:graphicData></a:graphic></p:graphicFrame>`;
        const shapes =
            shape(paragraph('Short words'), '<a:bodyPr wrap="square"><a:normAutofit fontScale="90000"/></a:bodyPr>') +
            shape(paragraph('Grows with it'), '<a:bodyPr><a:spAutoFit/></a:bodyPr>') +
            table;
        const file = createSlidesFile([slide(shapes)]);
        const deck = readSlides(file, xml);
        await translateOffice(deck, 'fr', requests);
        // Saving again doesn't shrink it twice.
        deck.save({ isDraft: true });
        const part = readPart(deck.save({ language: 'fr' }), 'ppt/slides/slide1.xml');
        // Three times as long: about 58% of the 90% it had, with lines closer together
        expect(part).toContain(
            '<a:bodyPr wrap="square"><a:normAutofit fontScale="52000" lnSpcReduction="20000"/></a:bodyPr>'
        );
        expect(part).toContain('<a:bodyPr><a:spAutoFit/></a:bodyPr>');
        expect(part).toMatch(/<a:tc><a:txBody><a:bodyPr\/><a:p>/);
    });

    it('shrinks text only where it no longer fits its box, counting letters and not tags', async () => {
        // 4 by 1 inches: about 26 letters of 18 points a line, and 3 lines
        const placed = (body: string) =>
            `<p:sp><p:nvSpPr><p:cNvPr id="3" name="Placed"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="3657600" cy="914400"/></a:xfrm></p:spPr><p:txBody><a:bodyPr/><a:lstStyle/>${body}</p:txBody></p:sp>`;
        const sized = (text: string) => `<a:p><a:r><a:rPr lang="en-US" sz="1800"/><a:t>${text}</a:t></a:r></a:p>`;
        const runs = `<a:p><a:r><a:rPr lang="en-US" sz="1800" b="1"/><a:t>Bold</a:t></a:r><a:r><a:rPr lang="en-US" sz="1800"/><a:t> and plain words</a:t></a:r></a:p>`;
        const { requests } = createRequests({
            // Longer, still on one line
            'A short title': 'Un titre un peu plus long',
            // Two lines become four: more than the box has
            'Words that take up two whole lines in this box here': `${'Des mots bien plus longs '.repeat(4)}ici`,
            // As long as the original once its tags are left out
            '<x1>Bold</x1> and plain words': '<x1>Gras</x1> et mots simples',
        });
        const file = createSlidesFile([
            slide(
                placed(sized('A short title')) +
                    placed(sized('Words that take up two whole lines in this box here')) +
                    placed(runs)
            ),
        ]);
        const part = readPart(await translate(file, 'fr', requests), 'ppt/slides/slide1.xml');
        const autofits = [...part.matchAll(/<a:bodyPr>(.*?)<\/a:bodyPr>|<a:bodyPr\/>/g)].map(([, fit]) => fit ?? '');
        expect(autofits[0]).toBe('');
        expect(autofits[1]).toMatch(/^<a:normAutofit fontScale="(\d+)"/);
        expect(Number(/fontScale="(\d+)"/.exec(autofits[1])![1])).toBeGreaterThanOrEqual(70000);
        expect(autofits[2]).toBe('');
    });

    it('fits text in a box whose font scale is out of all bounds', async () => {
        const body = `<a:bodyPr><a:normAutofit fontScale="1e21" lnSpcReduction="NaN"/></a:bodyPr><a:lstStyle/><a:p><a:r><a:rPr lang="en-US" sz="1800"/><a:t>Short</a:t></a:r></a:p>`;
        const placed = `<p:sp><p:nvSpPr><p:cNvPr id="3" name="Placed"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="914400" cy="457200"/></a:xfrm></p:spPr><p:txBody>${body}</p:txBody></p:sp>`;
        const { requests } = createRequests({ Short: 'Un texte bien plus long que le premier, sur plusieurs lignes' });
        const part = readPart(
            await translate(createSlidesFile([slide(placed)]), 'fr', requests),
            'ppt/slides/slide1.xml'
        );
        const scale = Number(/fontScale="(\d+)"/.exec(part)![1]);
        expect(scale).toBeGreaterThanOrEqual(50000);
        expect(scale).toBeLessThan(100000);
    });

    it('marks paragraphs as written from right to left', async () => {
        const { requests } = createRequests({ Hello: 'مرحبا' });
        const part = readPart(
            await translate(createSlidesFile([slide(shape(paragraph('Hello')))]), 'ar', requests),
            'ppt/slides/slide1.xml'
        );
        expect(part).toContain('<a:p><a:pPr rtl="1"/><a:r><a:rPr lang="ar-EG"/><a:t>مرحبا</a:t></a:r></a:p>');
    });

    it('translates the titles of charts', async () => {
        const { requests, asked } = createRequests({});
        const chart = `${DECLARATION}<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><c:chart><c:title><c:tx><c:rich><a:bodyPr/>${paragraph('Passengers per year')}</c:rich></c:tx></c:title></c:chart></c:chartSpace>`;
        const file = createSlidesFile([slide(shape(paragraph('A slide')))], {
            'ppt/slides/_rels/slide1.xml.rels': relations([['rId2', 'chart', '../charts/chart1.xml']]),
            'ppt/charts/chart1.xml': chart,
        });
        await translate(file, 'fr', requests);
        expect(asked).toEqual(['A slide', 'Passengers per year']);
    });
});

describe('findRelationshipTags', () => {
    it('finds the tags, and not the root', () => {
        const text =
            '<Relationships xmlns="x"><Relationship Id="r1" Target="a.xml"/><Relationship Id="r2" Target="b.xml"/></Relationships>';
        expect(findRelationshipTags(text)).toEqual([
            '<Relationship Id="r1" Target="a.xml"/>',
            '<Relationship Id="r2" Target="b.xml"/>',
        ]);
    });

    it('reads tags that never close in one pass', () => {
        const text = '<Relationship Target="a" '.repeat(80_000);
        // Counted, not timed: a time limit fails on a busy CI runner. The first tag that never closes ends the search.
        const indexOf = vi.spyOn(String.prototype, 'indexOf');
        const tags = findRelationshipTags(text);
        const ends = indexOf.mock.calls.filter(([search]) => search === '>').length;
        indexOf.mockRestore();
        expect(tags).toEqual([]);
        expect(ends).toBe(1);
    });
});
