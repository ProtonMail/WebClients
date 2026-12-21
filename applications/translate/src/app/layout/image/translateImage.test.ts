import { LayoutError } from '../errors';
import type { LayoutRequests } from '../requests';
import type { Block } from './blocks';
import { createCanvas } from './canvas';
import { findText } from './detector';
import { MAX_IMAGE_LINES } from './limits';
import type { Point, Quad } from './quads';
import { mapQuad } from './quads';
import { changeBlocks, getImageParts, translateImage } from './translateImage';

vi.mock('./detector', () => ({ findText: vi.fn() }));
vi.mock('./canvas', () => ({
    createCanvas: (width: number, height: number) => {
        const context = new Proxy({}, { get: () => () => undefined, set: () => true });
        return { canvas: { width, height, getContext: () => context }, context };
    },
}));

const createQuads = (count: number) =>
    Array.from({ length: count }, (_, index): Quad => {
        const y = index * 20;
        return [
            [0, y],
            [100, y],
            [100, y + 12],
            [0, y + 12],
        ];
    });

describe('translateImage', () => {
    const requests: LayoutRequests = {
        readSheet: vi.fn(),
        translateLines: vi.fn(),
        translateTexts: vi.fn(),
        findTerms: vi.fn(),
        shortenTexts: vi.fn(),
    };

    it('refuses an image with more lines than one image may have, before any request', async () => {
        vi.mocked(findText).mockResolvedValue({ across: createQuads(MAX_IMAGE_LINES + 1), upright: [] });

        await expect(translateImage(createCanvas(200, 200).canvas, 'de', requests)).rejects.toEqual(
            new LayoutError('tooMuchText')
        );
        expect(requests.readSheet).not.toHaveBeenCalled();
    });

    it('turns an image lying on its side upright before it finds the lines to read', async () => {
        const swap = ([x, y]: Point): Point => [y, x];
        vi.mocked(findText)
            .mockResolvedValueOnce({ across: [], upright: createQuads(3).map((quad) => mapQuad(quad, swap)) })
            .mockResolvedValueOnce({ across: createQuads(MAX_IMAGE_LINES + 1), upright: [] });

        await expect(translateImage(createCanvas(200, 100).canvas, 'de', requests)).rejects.toEqual(
            new LayoutError('tooMuchText')
        );
        expect(findText).toHaveBeenLastCalledWith(expect.objectContaining({ width: 100, height: 200 }));
    });

    describe('editing', () => {
        const toBlock = (texts: string[], translation: string, top: number) =>
            ({
                lines: texts.map((text, index) => ({
                    text,
                    quad: createQuads(1)[0].map(([x, y]) => [x + 10, y + top + index * 20]),
                })),
                translation,
            }) as unknown as Block;
        const heading = toBlock(['Bibliothèque'], 'Library', 0);
        const hours = toBlock(['Ouvert du lundi', 'au samedi'], 'Open Monday to Saturday', 40);
        // A number on its own is kept, and isn't offered.
        const number = toBlock(['42'], '42', 100);
        const all = [heading, hours, number];
        const isTranslated = new Set([heading, hours]);

        it('offers the blocks the model translated, with where they lie as shares of the image', () => {
            const parts = getImageParts(all, isTranslated, { width: 200, height: 200 });
            expect(parts.map(({ id, source, target }) => ({ id, source, target }))).toEqual([
                { id: '0', source: 'Bibliothèque', target: 'Library' },
                { id: '1', source: 'Ouvert du lundi au samedi', target: 'Open Monday to Saturday' },
            ]);
            // Both lines of a block are in its box.
            expect(parts[1].rect).toEqual({ x0: 0.05, y0: 0.2, x1: 0.55, y1: 0.36 });
        });

        it('changes only blocks that were translated', () => {
            changeBlocks(all, isTranslated, { 0: 'Public library', 2: 'forty-two', 1: ' ' });
            expect(all.map(({ translation }) => translation)).toEqual([
                'Public library',
                'Open Monday to Saturday',
                '42',
            ]);
        });
    });
});
