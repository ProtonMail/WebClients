import { addCustomLanguage, parseCustomLanguages } from './customLanguages';

describe('addCustomLanguage', () => {
    it('adds a language in front of the others', () => {
        expect(addCustomLanguage(['custom:Swiss German'], 'custom:Scots')).toEqual([
            'custom:Scots',
            'custom:Swiss German',
        ]);
    });

    it('keeps the list as it is when the language is there, whatever its case', () => {
        const list = ['custom:Scots', 'custom:Swiss German'] as const;
        expect(addCustomLanguage([...list], 'custom:swiss german')).toEqual(list);
    });

    it('drops the oldest once the list is full', () => {
        const full = Array.from({ length: 20 }, (_, index) => `custom:Language ${index}` as const);
        const added = addCustomLanguage(full, 'custom:Scots');

        expect(added).toHaveLength(20);
        expect(added[0]).toBe('custom:Scots');
        expect(added).not.toContain('custom:Language 19');
    });
});

describe('parseCustomLanguages', () => {
    it('returns an empty list for missing or malformed data', () => {
        expect(parseCustomLanguages(undefined)).toEqual([]);
        expect(parseCustomLanguages({ 0: 'custom:Scots' })).toEqual([]);
    });

    it('keeps cleaned custom languages only, in order and without repeats', () => {
        expect(
            parseCustomLanguages(['custom:Scots', 'fr', 'custom:', 12, 'custom:Swiss German', 'custom:SCOTS'])
        ).toEqual(['custom:Scots', 'custom:Swiss German']);
    });
});
