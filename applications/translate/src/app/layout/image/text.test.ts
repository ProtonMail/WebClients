import type { Quad } from './quads';
import { fitsBox, isTranslationOf, keepOwnWords, normalize, stripEmphasis } from './text';

describe('normalize', () => {
    it('compares texts without case, accents and punctuation, in every script', () => {
        expect(normalize('Crème brûlée!')).toBe(normalize('creme  BRULEE'));
        expect(normalize('夜行列車。')).toBe('夜行列車');
    });
});

describe('isTranslationOf', () => {
    it("rejects a translation that belongs to the neighbour's text", () => {
        expect(isTranslationOf('Onion roast', 'Zwiebelrostbraten mit', 'Zwiebelrostbraten mit Spätzle')).toBe(true);
        expect(isTranslationOf('Onion roast', 'Zwiebelrostbraten mit', 'Käsespätzle mit Salat')).toBe(false);
        expect(isTranslationOf('R8. avocado cheese', 'R9. saumon', 'R9. saumon cheese')).toBe(false);
    });
});

describe('keepOwnWords', () => {
    it('removes prices the model read from the image, and keeps those in the text', () => {
        expect(keepOwnWords('Miso soup €2.50', 'Soupe miso')).toBe('Miso soup');
        expect(keepOwnWords('from €2.50 per piece', 'ab 2,50 € pro Stück')).toBe('from €2.50 per piece');
        expect(keepOwnWords('Costs 0.001 $ per page', 'Kostet 0,001 $ pro Seite')).toBe('Costs 0.001 $ per page');
    });

    it('rejects a translation that misses much of the text', () => {
        expect(keepOwnWords('Night trains', 'Nachtzüge und die Rückkehr des langsamen Reisens')).toBe('');
        expect(keepOwnWords('夜行列車の復活', 'Nachtzüge und die Rückkehr des langsamen Reisens')).not.toBe('');
    });
});

describe('stripEmphasis', () => {
    it('removes Markdown emphasis but not footnote marks', () => {
        expect(stripEmphasis('**Open** *daily*')).toBe('Open daily');
        expect(stripEmphasis('Apple* and Google*')).toBe('Apple* and Google*');
    });
});

describe('fitsBox', () => {
    it('notices a reading that is far too long or short for its box', () => {
        const quad: Quad = [
            [0, 0],
            [200, 0],
            [200, 20],
            [0, 20],
        ];
        const line = { text: '', quad, size: 0, hasBullet: false };
        const getLength = (text: string) => text.length * 0.5;
        expect(fitsBox(line, 'Homemade Maultaschen in', getLength)).toBe(true);
        expect(fitsBox(line, 'Soup', getLength)).toBe(false);
    });
});
