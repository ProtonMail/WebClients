import { isComplete } from './shortening';

describe('isComplete', () => {
    const long = 'In <x1>Abschnitt 3.2</x1> (Seite 10) werden die Optionen im Einzelnen genau beschrieben.';

    it('accepts a shorter text that has everything', () => {
        expect(
            isComplete('<x1>Abschnitt 3.2</x1> (Seite 10) beschreibt die Optionen im Einzelnen genau.', long, 0.85)
        ).toBe(true);
    });

    it.each([
        ['is not shorter', long],
        ['lost a number', '<x1>Abschnitt 3.2</x1> (nächste Seite) beschreibt die Optionen im Einzelnen genau.'],
        [
            'lost a remark in brackets',
            '<x1>Abschnitt 3.2</x1> auf Seite 10 beschreibt die Optionen im Einzelnen genau.',
        ],
        ['lost a style', 'Abschnitt 3.2 (Seite 10) beschreibt die Optionen im Einzelnen genau.'],
        ['is much shorter than it has to be', '<x1>Abschnitt 3.2</x1> (Seite 10): Optionen.'],
    ])('refuses one that %s', (_, shorter) => {
        expect(isComplete(shorter, long, 0.85)).toBe(false);
    });

    it('refuses one that lost an address', () => {
        expect(isComplete('Mehr dazu auf unserer Website.', 'Mehr dazu auf https://proton.me/mail hier.', 0.7)).toBe(
            false
        );
    });
});
