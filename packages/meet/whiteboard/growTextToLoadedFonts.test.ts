import { convertToExcalidrawElements, setCustomTextMetricsProvider } from '@excalidraw/excalidraw';
import type { ExcalidrawTextElement } from '@excalidraw/excalidraw/element/types';

import { growTextToLoadedFonts } from './growTextToLoadedFonts';

// Excalidraw registers its fonts on first use, and happy-dom has neither FontFace nor a canvas 2D context.
vi.hoisted(() => {
    HTMLCanvasElement.prototype.getContext = vi.fn(() => ({})) as unknown as HTMLCanvasElement['getContext'];
    Object.assign(globalThis, { FontFace: class {} });
});

const measureCharactersAt = (characterWidth: number) =>
    setCustomTextMetricsProvider({ getLineWidth: (text) => text.length * characterWidth });

const createText = (text: string) => convertToExcalidrawElements([{ type: 'text', x: 10, y: 20, text }])[0];

describe('growTextToLoadedFonts', () => {
    it('grows a text measured with a narrower fallback font to its width in the loaded font, as a new version', () => {
        measureCharactersAt(8);
        const text = createText('Typed early');
        measureCharactersAt(10);

        const [grown] = growTextToLoadedFonts([text], undefined) as ExcalidrawTextElement[];

        expect(text.width).toBe(88);
        expect(grown.width).toBe(110);
        expect(grown.x).toBe(10);
        expect(grown.text).toBe('Typed early');
        expect(grown.version).toBeGreaterThan(text.version);
    });

    it('keeps a text a peer measured wider, so engines that measure the font a little apart do not rewrite it', () => {
        measureCharactersAt(10.1);
        const text = createText('From a peer');
        measureCharactersAt(10);

        expect(growTextToLoadedFonts([text], undefined)).toBeNull();
    });

    it('leaves the text being edited to the editor, which measures it again when it is committed', () => {
        measureCharactersAt(8);
        const text = createText('Still typing');
        measureCharactersAt(10);

        expect(growTextToLoadedFonts([text], text.id)).toBeNull();
    });

    it('leaves a label inside a shape as it is, since its shape would not grow with it', () => {
        measureCharactersAt(8);
        const elements = convertToExcalidrawElements([
            {
                type: 'rectangle',
                x: 0,
                y: 0,
                width: 200,
                height: 60,
                label: { text: 'aaa bbb ccc ddd eee fff ggg hhh' },
            },
        ]);
        measureCharactersAt(14);

        expect(growTextToLoadedFonts(elements, undefined)).toBeNull();
    });
});
