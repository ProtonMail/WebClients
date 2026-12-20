import { findTextLanguage, isInOtherLanguage } from './textLanguage';

const ENGLISH =
    'The library on the corner opens at nine in the morning and closes late on Thursdays, when volunteers read stories to the children who come after school.';
const FRENCH =
    "La bibliothèque du coin ouvre à neuf heures du matin et ferme tard le jeudi, quand des bénévoles lisent des histoires aux enfants qui viennent après l'école.";
const GERMAN =
    'Die Bibliothek an der Ecke öffnet um neun Uhr morgens und schließt donnerstags spät, wenn Freiwillige den Kindern, die nach der Schule kommen, Geschichten vorlesen.';
const RUSSIAN =
    'Библиотека на углу открывается в девять утра и по четвергам закрывается поздно, когда волонтёры читают истории детям, которые приходят после школы.';

describe('findTextLanguage', () => {
    it('tells languages in Latin letters apart by their small words, and others by their script', () => {
        expect(findTextLanguage(ENGLISH)).toEqual({ script: 'Latin', language: 'en' });
        expect(findTextLanguage(FRENCH)).toEqual({ script: 'Latin', language: 'fr' });
        expect(findTextLanguage(GERMAN)).toEqual({ script: 'Latin', language: 'de' });
        expect(findTextLanguage(RUSSIAN)).toEqual({ script: 'Cyrillic' });
    });

    it("doesn't guess from too little text, or from code", () => {
        expect(findTextLanguage('Die Rolle')).toEqual({});
        expect(
            findTextLanguage(
                'ls -a -s -o; grep -v pattern file | sort -k 2 > output.txt; cat output.txt; echo done; '.repeat(2)
            )
        ).toEqual({
            script: 'Latin',
            language: undefined,
        });
    });
});

describe('isInOtherLanguage', () => {
    it('finds a translation in a third language', () => {
        expect(isInOtherLanguage(GERMAN, 'fr', ENGLISH)).toBe(true);
        expect(isInOtherLanguage(RUSSIAN, 'fr', ENGLISH)).toBe(true);
        expect(isInOtherLanguage(ENGLISH, 'ru', FRENCH)).toBe(true);
    });

    it('accepts the language asked for, and text kept in the original language', () => {
        expect(isInOtherLanguage(FRENCH, 'fr', ENGLISH)).toBe(false);
        expect(isInOtherLanguage(FRENCH, 'fr-CA', ENGLISH)).toBe(false);
        expect(isInOtherLanguage(ENGLISH, 'fr', ENGLISH)).toBe(false);
        expect(isInOtherLanguage(RUSSIAN, 'ru', ENGLISH)).toBe(false);
    });

    it('leaves languages it has no small words for alone, such as Slovak, which reads like Czech', () => {
        const slovak =
            'Knižnica na rohu sa otvára o deviatej ráno a vo štvrtok zatvára neskoro, keď dobrovoľníci čítajú príbehy deťom, ktoré prídu po škole.';
        expect(isInOtherLanguage(slovak, 'sk', ENGLISH)).toBe(false);
    });
});
