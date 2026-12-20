import { strFromU8, unzipSync } from 'fflate';

import { getUniqueNames, zipFiles } from './zipFiles';

describe('zipFiles', () => {
    it('numbers a name used before, before its extension', () => {
        expect(getUniqueNames(['notes.fr.txt', 'menu.fr.pdf', 'notes.fr.txt', 'Notes.fr.txt'])).toEqual([
            'notes.fr.txt',
            'menu.fr.pdf',
            'notes.fr (2).txt',
            'Notes.fr (3).txt',
        ]);
        expect(getUniqueNames(['README', 'README'])).toEqual(['README', 'README (2)']);
    });

    it('does not take a number another file has as its own name', () => {
        expect(getUniqueNames(['a (2).txt', 'a.txt', 'a.txt'])).toEqual(['a (2).txt', 'a.txt', 'a (3).txt']);
    });

    it('packs the files as they are, under names that are all different', async () => {
        const archive = await zipFiles([
            { name: 'hours.fr.txt', content: new Blob(['La bibliothèque ouvre à neuf heures.']) },
            { name: 'hours.fr.txt', content: new Blob(['Elle ferme à dix-huit heures.']) },
        ]);
        expect(archive.type).toBe('application/zip');
        const files = unzipSync(new Uint8Array(await archive.arrayBuffer()));
        expect(Object.keys(files)).toEqual(['hours.fr.txt', 'hours.fr (2).txt']);
        expect(strFromU8(files['hours.fr (2).txt'])).toBe('Elle ferme à dix-huit heures.');
    });

    it('keeps every file inside the archive, whatever its name', async () => {
        const archive = await zipFiles([{ name: '../../notes.fr.txt', content: new Blob(['x']) }]);
        const files = unzipSync(new Uint8Array(await archive.arrayBuffer()));
        expect(Object.keys(files)).toEqual(['.._.._notes.fr.txt']);
    });
});
