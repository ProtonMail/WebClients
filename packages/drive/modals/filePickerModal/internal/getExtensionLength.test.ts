import { getExtensionLength } from './getExtensionLength';

describe('getExtensionLength', () => {
    it.each([
        ['a.pdf', 4],
        ['noext', 0],
        ['.bashrc', 0],
        ['.some-very-long-config-name', 0],
        ['Minutes. Board meeting with legal and finance teams', 0],
        ['archive.tar.gz', 3],
        ['trailing.', 0],
        ['..', 0],
        ['x.abcdefghij', 11],
        ['x.abcdefghijk', 0],
        ['a.😀😀', 3],
    ])('%s has an extension length of %i', (name, expected) => {
        expect(getExtensionLength(name)).toBe(expected);
    });
});
