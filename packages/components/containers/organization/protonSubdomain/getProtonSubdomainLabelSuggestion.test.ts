import { getProtonSubdomainLabelSuggestion } from './getProtonSubdomainLabelSuggestion';

describe('getProtonSubdomainLabelSuggestion', () => {
    it.each([
        ['Acme & Co. GmbH', 'acme-co-gmbh'],
        ['  Newtec   Solutions  ', 'newtec-solutions'],
        ['Café Zürich', 'cafe-zurich'],
        ['R2-D2 Robotics', 'r2-d2-robotics'],
        ['--Acme--', 'acme'],
        ['株式会社', ''],
    ])('suggests %j as %j', (name, expected) => {
        expect(getProtonSubdomainLabelSuggestion(name)).toBe(expected);
    });

    it('stays within the label length and does not end with a hyphen', () => {
        expect(getProtonSubdomainLabelSuggestion(`${'a'.repeat(62)} b`)).toBe('a'.repeat(62));
    });
});
