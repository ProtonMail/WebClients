import { isShifted } from './alignment';

const ORIGINALS = [
    'Item 1: Opening',
    'The chair opens the meeting at 9:30 and welcomes the members of the board.',
    'Item 2: Minutes',
    'The minutes of the meeting of 12 March are approved without any changes.',
    'Item 3: Budget',
    'The treasurer presents the budget for 2027, which grows by 4 percent on the year before.',
    'Item 4: Other business',
];
const TRANSLATIONS = [
    'Point 1 : ouverture',
    'La présidente ouvre la séance à 9 h 30 et souhaite la bienvenue aux membres du conseil.',
    'Point 2 : procès-verbal',
    'Le procès-verbal de la séance du 12 mars est approuvé sans aucune modification.',
    'Point 3 : budget',
    "La trésorière présente le budget 2027, en hausse de 4 % par rapport à l'année précédente.",
    'Point 4 : divers',
];

describe('isShifted', () => {
    it('accepts translations under their own texts', () => {
        expect(isShifted(ORIGINALS, TRANSLATIONS)).toBe(false);
    });

    it('finds translations under the next text, or the one before, from some text on', () => {
        const down = TRANSLATIONS.map((text, index) => (index > 1 ? TRANSLATIONS[index - 1] : text));
        const up = TRANSLATIONS.map((text, index) => (index < TRANSLATIONS.length - 1 ? TRANSLATIONS[index + 1] : ''));
        expect(isShifted(ORIGINALS, down)).toBe(true);
        expect(isShifted(ORIGINALS, up)).toBe(true);
    });

    it('finds the first text translated from what comes before the part', () => {
        const before = 'Agenda of the meeting of 2 April';
        const fromContext = ['Ordre du jour de la séance du 2 avril', ...TRANSLATIONS.slice(0, -1)];
        expect(isShifted(ORIGINALS, fromContext, before)).toBe(true);
    });

    it('leaves parts of fewer than three texts alone', () => {
        expect(isShifted(ORIGINALS.slice(0, 2), [TRANSLATIONS[1], TRANSLATIONS[0]])).toBe(false);
    });
});
