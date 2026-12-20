import { joinParts, pairParts } from './textParts';

describe('textParts', () => {
    it('pairs the paragraphs of a text with those of its translation, and joins them again', () => {
        const parts = pairParts('Bonjour.\n\nLa bibliothèque ouvre.\n', 'Hello.\n\nThe library opens.\n');
        expect(parts).toEqual({
            originals: ['Bonjour.', 'La bibliothèque ouvre.\n'],
            translations: ['Hello.', 'The library opens.\n'],
            between: ['\n\n'],
        });
        expect(joinParts(['Hi.', 'The library opens.\n'], parts!.between)).toBe('Hi.\n\nThe library opens.\n');
    });

    it('takes a file without blank lines line by line, when it is long', () => {
        const rows = Array.from({ length: 200 }, (_, index) => `ligne ${index},valeur`);
        const translated = rows.map((row) => row.replace('ligne', 'row'));
        const parts = pairParts(rows.join('\n'), translated.join('\n'));
        expect(parts?.originals.length).toBe(200);
        expect(parts?.translations[3]).toBe('row 3,valeur');
    });

    it('does not pair a translation with another number of paragraphs', () => {
        expect(pairParts('Un.\n\nDeux.', 'One. Two.')).toBeUndefined();
    });
});
