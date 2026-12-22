// @vitest-environment node
import { Inflate, strFromU8, strToU8, zipSync } from 'fflate';

import { MAX_ENTRIES, MAX_XML_PART_BYTES, unpackOffice } from './zip';

const END_OF_DIRECTORY = 0x06054b50;
const DIRECTORY_ENTRY = 0x02014b50;

const findEntry = (data: Uint8Array<ArrayBuffer>, name: string) => {
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    for (let at = 0; at + 46 < data.length; at++) {
        if (view.getUint32(at, true) === DIRECTORY_ENTRY) {
            const length = view.getUint16(at + 28, true);
            if (strFromU8(data.subarray(at + 46, at + 46 + length)) === name) {
                return at;
            }
        }
    }
    throw new Error(`No entry ${name}`);
};

const declareSize = (data: Uint8Array<ArrayBuffer>, name: string, size: number) => {
    const copy = data.slice();
    new DataView(copy.buffer).setUint32(findEntry(copy, name) + 24, size, true);
    return copy;
};

const expectDamaged = (run: () => unknown) => expect(run).toThrow(expect.objectContaining({ reason: 'damaged' }));

describe('unpackOffice', () => {
    it('reads the parts of a package, packed and not', () => {
        const data = zipSync({
            'word/document.xml': [strToU8('<w:document/>'.repeat(100)), { level: 6 }],
            'word/media/image1.png': [new Uint8Array([137, 80, 78, 71]), { level: 0 }],
            'word/empty.xml': [new Uint8Array(0), { level: 6 }],
        });
        const files = unpackOffice(data);
        expect(strFromU8(files['word/document.xml'])).toBe('<w:document/>'.repeat(100));
        expect(files['word/media/image1.png']).toEqual(new Uint8Array([137, 80, 78, 71]));
        expect(files['word/empty.xml']).toEqual(new Uint8Array(0));
    });

    // Each directory entry is bounds-checked before the next is read, so a forged count costs one read, whatever it says.
    it('refuses a forged ZIP64 count of four billion entries at once', () => {
        // 102 bytes: a ZIP64 end of directory that says 0xffffffff entries, its locator, and the end of directory
        const data = new Uint8Array(56 + 20 + 22);
        const view = new DataView(data.buffer);
        view.setUint32(0, 0x06064b50, true);
        view.setUint32(32, 0xffffffff, true);
        view.setUint32(56, 0x07064b50, true);
        view.setUint32(56 + 8, 0, true);
        view.setUint32(76, END_OF_DIRECTORY, true);
        view.setUint16(76 + 10, 0xffff, true);
        expectDamaged(() => unpackOffice(data));
    });

    it('refuses more entries than a document has, and a count the directory does not hold', () => {
        const data = new Uint8Array(22);
        const view = new DataView(data.buffer);
        view.setUint32(0, END_OF_DIRECTORY, true);
        view.setUint16(10, MAX_ENTRIES + 1, true);
        expectDamaged(() => unpackOffice(data));
        view.setUint16(10, 50, true);
        expectDamaged(() => unpackOffice(data));
    });

    it('refuses an XML part that declares more than the limit, before inflating it', () => {
        const data = zipSync({ 'word/document.xml': strToU8('<w:document/>') });
        expectDamaged(() => unpackOffice(declareSize(data, 'word/document.xml', MAX_XML_PART_BYTES + 1)));
    });

    it('refuses a decompression bomb, whatever size it declares', () => {
        // 40 MiB of one letter packs into about 40 kB.
        const bomb = zipSync({ 'word/document.xml': new Uint8Array(40 * 1024 * 1024).fill(97) });
        expect(bomb.length).toBeLessThan(100_000);
        // Counted, not timed: a time limit fails on a busy CI runner.
        const push = vi.spyOn(Inflate.prototype, 'push');
        expectDamaged(() => unpackOffice(bomb));
        // Declared past the limit, nothing is inflated.
        expect(push).not.toHaveBeenCalled();
        // Declared smaller than its packed bytes, it is refused before inflating too.
        expectDamaged(() => unpackOffice(declareSize(bomb, 'word/document.xml', 1000)));
        expect(push).not.toHaveBeenCalled();
        // Declared small but plausible, it stops in the first of its three steps, as soon as the output passes that.
        expectDamaged(() => unpackOffice(declareSize(bomb, 'word/document.xml', 100_000)));
        expect(push).toHaveBeenCalledTimes(1);
        push.mockRestore();
    });

    it('refuses parts with a password', () => {
        const data = zipSync({ 'word/document.xml': strToU8('<w:document/>') });
        const copy = data.slice();
        const view = new DataView(copy.buffer);
        const entry = findEntry(copy, 'word/document.xml');
        view.setUint16(entry + 8, view.getUint16(entry + 8, true) | 1, true);
        expectDamaged(() => unpackOffice(copy));
    });

    it('refuses entries that share their packed bytes', () => {
        const data = zipSync({ 'word/a.xml': strToU8('<a/>'), 'word/b.xml': strToU8('<b/>') });
        const view = new DataView(data.buffer);
        const first = view.getUint32(findEntry(data, 'word/a.xml') + 42, true);
        view.setUint32(findEntry(data, 'word/b.xml') + 42, first, true);
        expectDamaged(() => unpackOffice(data));
    });

    it('refuses a name given twice, even in other capitals', () => {
        const data = zipSync({ 'word/a.xml': strToU8('<a/>'), 'word/b.xml': strToU8('<b/>') });
        data.set(strToU8('word/A.xml'), findEntry(data, 'word/b.xml') + 46);
        expectDamaged(() => unpackOffice(data));
    });

    it.each([
        'word/./document.xml',
        'word/a/../document.xml',
        '/word/document.xml',
        'word//document.xml',
        'word\\x.xml',
    ])('refuses the name %s, which another reader can take for another part', (name) => {
        expectDamaged(() => unpackOffice(zipSync({ [name]: strToU8('<w:document/>') })));
    });
});
