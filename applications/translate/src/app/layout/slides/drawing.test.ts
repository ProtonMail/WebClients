// @vitest-environment node
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';

import { mendSlide, prepareSlides } from './drawing';

const NAMESPACES =
    'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
const TYPES = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const relation = (type: string, target: string) =>
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${TYPES}/${type}" Target="${target}"/></Relationships>`;
const shape = (id: number, x: number, extra = '', text = '') =>
    `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="Shape ${id}"/><p:cNvSpPr/><p:nvPr>${extra}</p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="${x}" y="0"/><a:ext cx="100" cy="10"/></a:xfrm></p:spPr><p:txBody><a:bodyPr><a:spAutoFit/></a:bodyPr><a:p>${text}</a:p></p:txBody></p:sp>`;

const createDeck = (layoutHides: boolean) =>
    zipSync({
        'ppt/presentation.xml': strToU8(
            `<p:presentation ${NAMESPACES}><p:sldIdLst><p:sldId id="256" r:id="rId1"/></p:sldIdLst></p:presentation>`
        ),
        'ppt/_rels/presentation.xml.rels': strToU8(relation('slide', 'slides/slide1.xml')),
        'ppt/slides/slide1.xml': strToU8(
            `<p:sld ${NAMESPACES}><p:cSld><p:spTree>${shape(2, 0)}</p:spTree></p:cSld></p:sld>`
        ),
        'ppt/slides/_rels/slide1.xml.rels': strToU8(relation('slideLayout', '../slideLayouts/slideLayout1.xml')),
        'ppt/slideLayouts/slideLayout1.xml': strToU8(
            `<p:sldLayout ${NAMESPACES}${layoutHides ? ' showMasterSp="0"' : ''}><p:cSld><p:spTree>${shape(5, 50)}</p:spTree></p:cSld></p:sldLayout>`
        ),
        'ppt/slideLayouts/_rels/slideLayout1.xml.rels': strToU8(
            relation('slideMaster', '../slideMasters/slideMaster1.xml')
        ),
        'ppt/slideMasters/slideMaster1.xml': strToU8(
            `<p:sldMaster ${NAMESPACES}><p:cSld><p:spTree>${shape(3, 30, '', '<a:r><a:t>Bar</a:t></a:r>')}${shape(4, 40, '<p:ph type="title"/>')}</p:spTree></p:cSld></p:sldMaster>`
        ),
    }) as Uint8Array<ArrayBuffer>;

describe('prepareSlides', () => {
    it("finds the master's own shapes that a layout hides, but not its placeholders", () => {
        expect([...prepareSlides(createDeck(true)).hidden[0]]).toEqual(['3|30|0']);
        expect([...prepareSlides(createDeck(false)).hidden[0]]).toEqual([]);
    });

    it('keeps the size of boxes without text that grow with it', () => {
        const files = unzipSync(prepareSlides(createDeck(true)).data);
        expect(strFromU8(files['ppt/slides/slide1.xml'])).not.toContain('spAutoFit');
        expect(strFromU8(files['ppt/slideMasters/slideMaster1.xml'])).toContain(
            '<a:bodyPr><a:spAutoFit/></a:bodyPr><a:p><a:r>'
        );
    });
});

describe('prepareSlides with crafted parts', () => {
    it('reads shapes that never close in one pass', () => {
        const files = unzipSync(createDeck(true));
        // Each unclosed shape made a lazy regex scan to the end of the part again.
        files['ppt/slideMasters/slideMaster1.xml'] = strToU8(
            `<p:sldMaster ${NAMESPACES}><p:cSld><p:spTree>${'<!-- <p:pic> -->'.repeat(60_000)}${shape(3, 30)}</p:spTree></p:cSld></p:sldMaster>`
        );
        const data = zipSync(files) as Uint8Array<ArrayBuffer>;
        // Counted, not timed: a time limit fails on a busy CI runner. The first picture that never closes ends the
        // search for the others.
        const indexOf = vi.spyOn(String.prototype, 'indexOf');
        prepareSlides(data);
        const ends = indexOf.mock.calls.filter(([search]) => search === '</p:pic>').length;
        indexOf.mockRestore();
        expect(ends).toBe(1);
    });
});

describe('prepareSlides with EMF pictures', () => {
    /** A line in a picture of 100 by 50 pixels */
    const createEmf = () => {
        const header = [
            1, 88, 0, 0, 99, 49, 0, 0, 1000, 500, 0x464d4520, 0x10000, 0, 0, 0, 0, 0, 0, 1000, 500, 100, 50,
        ];
        const line = [87, 36, 0, 0, 0, 0, 2, 0, 100 | (50 << 16)];
        return new Uint8Array(new Int32Array([...header, ...line, 14, 20, 0, 16, 20]).buffer);
    };
    const createPictureDeck = (emf: Uint8Array<ArrayBuffer>) =>
        zipSync({
            '[Content_Types].xml': strToU8(
                '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="emf" ContentType="image/x-emf"/></Types>'
            ),
            'ppt/presentation.xml': strToU8(
                `<p:presentation ${NAMESPACES}><p:sldIdLst><p:sldId id="256" r:id="rId1"/></p:sldIdLst></p:presentation>`
            ),
            'ppt/_rels/presentation.xml.rels': strToU8(relation('slide', 'slides/slide1.xml')),
            'ppt/slides/slide1.xml': strToU8(`<p:sld ${NAMESPACES}><p:cSld><p:spTree/></p:cSld></p:sld>`),
            'ppt/slides/_rels/slide1.xml.rels': strToU8(relation('image', '../media/image1.emf')),
            'ppt/media/image1.emf': emf,
        }) as Uint8Array<ArrayBuffer>;

    it('gives pptx-svg the pictures it draws as SVG, where the slides find them', () => {
        const files = unzipSync(prepareSlides(createPictureDeck(createEmf())).data);
        expect(strFromU8(files['ppt/media/image1-emf.svg'])).toContain('<path d="M0 0L100 50"');
        expect(strFromU8(files['ppt/slides/_rels/slide1.xml.rels'])).toContain('Target="../media/image1-emf.svg"');
        expect(strFromU8(files['[Content_Types].xml'])).toContain(
            '<Default Extension="svg" ContentType="image/svg+xml"/></Types>'
        );
    });

    it("leaves pictures it can't draw as they are", () => {
        const files = unzipSync(prepareSlides(createPictureDeck(new Uint8Array([1, 2, 3, 4]))).data);
        expect(Object.keys(files).filter((name) => name.endsWith('.svg'))).toEqual([]);
        expect(strFromU8(files['ppt/slides/_rels/slide1.xml.rels'])).toContain('Target="../media/image1.emf"');
    });
});

describe('mendSlide', () => {
    const group = (index: number, id: number, x: number, inner: string) =>
        `<g data-ooxml-shape-type="autoshape" data-ooxml-shape-idx="${index}" data-ooxml-nv-id="${id}" data-ooxml-x="${x}" data-ooxml-y="0"><g>${inner}</g></g>`;

    it('leaves out the hidden shapes of the master, and what pptx-svg keeps for editing', () => {
        const svg = `<svg>${group(-1, 3, 30, '<rect/><g><text>Bar</text></g>')}${group(-2, 5, 50, '<rect/>')}${group(0, 3, 30, '<text>Own</text>')}</svg>`;
        expect(mendSlide(svg, new Set(['3|30|0']))).toBe(
            '<svg><g><g><rect/></g></g><g><g><text>Own</text></g></g></svg>'
        );
    });

    it('keeps the text of flipped shapes readable', () => {
        const flipped = (x: string, y: string) =>
            `<svg><text x="1" transform="translate(10,20) scale(${x},${y}) translate(-10,-20)">A</text></svg>`;
        expect(mendSlide(flipped('-1', '1'), new Set())).toBe('<svg><text x="1">A</text></svg>');
        expect(mendSlide(flipped('1', '-1'), new Set())).toBe(
            '<svg><text x="1" transform="rotate(180 10 20)">A</text></svg>'
        );
    });

    it('writes each run in the font of its letters, not in its symbol or East Asian font', () => {
        const run = (family: string, text: string) =>
            `<svg><text><tspan font-family="${family}" data-ooxml-run-font="Arial" data-ooxml-ea-font="Times New Roman" data-ooxml-cs-font="" data-ooxml-sym-font="Wingdings">${text}</tspan></text></svg>`;
        const family = (svg: string) => /font-family="([^"]*)"/.exec(svg)?.[1];
        expect(family(mendSlide(run('Wingdings, Arial, sans-serif', 'Opening hours'), new Set()))).toBe(
            'Arial, sans-serif'
        );
        expect(family(mendSlide(run('Times New Roman, Arial, sans-serif', 'Opening hours'), new Set()))).toBe(
            'Arial, sans-serif'
        );
        // A symbol from Wingdings, and Japanese text
        expect(family(mendSlide(run('Wingdings, Arial, sans-serif', '\uF0FC'), new Set()))).toBe(
            'Wingdings, Arial, sans-serif'
        );
        expect(family(mendSlide(run('Times New Roman, Arial, sans-serif', '営業時間'), new Set()))).toBe(
            'Times New Roman, Arial, sans-serif'
        );
    });
});
