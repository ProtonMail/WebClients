import { restoreLineBreaks } from './lineBreaks';

describe('restoreLineBreaks', () => {
    it('turns written-out line breaks into real ones', () => {
        expect(restoreLineBreaks('Hähnchen,\\n3 Gemüse\\nauf Reis', 'poulet, 3 légumes sur riz')).toBe(
            'Hähnchen,\n3 Gemüse\nauf Reis'
        );
        expect(restoreLineBreaks('one \\r\\n two', 'un deux')).toBe('one\ntwo');
    });

    it('leaves them alone in text that has backslashes itself', () => {
        expect(restoreLineBreaks('\\n ist ein Zeilenumbruch', '\\n is a newline')).toBe('\\n ist ein Zeilenumbruch');
    });
});
