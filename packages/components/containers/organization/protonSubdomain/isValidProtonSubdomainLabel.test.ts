import { isValidProtonSubdomainLabel } from './isValidProtonSubdomainLabel';

describe('isValidProtonSubdomainLabel', () => {
    it.each(['acme', 'newtec-solutions', 'a1', '1password', '2024', 'team--one', 'a'.repeat(63)])(
        'accepts %s',
        (label) => {
            expect(isValidProtonSubdomainLabel(label)).toBe(true);
        }
    );

    it.each([
        ['', 'empty'],
        ['NewTec', 'uppercase letters, which callers lowercase first'],
        ['newtec_solutions', 'an underscore'],
        ['newtec.solutions', 'a dot'],
        ['newtec $olutions', 'a space and a symbol'],
        ['-acme', 'a leading hyphen'],
        ['acme-', 'a trailing hyphen'],
        ['a'.repeat(64), 'more than 63 characters'],
        ['xn--pple-43d', 'a punycode prefix'],
        ['ab--cd', 'hyphens in positions 3 and 4'],
    ])('rejects %s, which has %s', (label) => {
        expect(isValidProtonSubdomainLabel(label)).toBe(false);
    });

    it('leaves short but well-formed names to the server, which refuses them as reserved', () => {
        expect(isValidProtonSubdomainLabel('abc')).toBe(true);
    });
});
