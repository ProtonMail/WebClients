import { TooLargeImageError, UnsupportedImageError, prepareImage } from './prepareImage';

/** The first bytes of a PNG that declares this size, and nothing else */
const createPng = (width: number, height: number) => {
    const view = new DataView(new ArrayBuffer(33));
    [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].forEach((byte, index) => view.setUint8(index, byte));
    view.setUint32(8, 13);
    [...'IHDR'].forEach((character, index) => view.setUint8(12 + index, character.charCodeAt(0)));
    view.setUint32(16, width);
    view.setUint32(20, height);
    return new Blob([view.buffer], { type: 'image/png' });
};

describe('prepareImage', () => {
    it('refuses an image that declares more pixels than may be decoded, before decoding it', async () => {
        const decode = vi.spyOn(HTMLImageElement.prototype, 'decode');
        await expect(prepareImage(createPng(16384, 16384))).rejects.toBeInstanceOf(TooLargeImageError);
        expect(decode).not.toHaveBeenCalled();
        decode.mockRestore();
    });

    it('refuses a format it does not accept', async () => {
        await expect(prepareImage(new Blob([''], { type: 'image/tiff' }))).rejects.toBeInstanceOf(
            UnsupportedImageError
        );
    });

    it('decodes no large file whose size its first bytes do not tell', async () => {
        const decode = vi.spyOn(HTMLImageElement.prototype, 'decode');
        const unreadable = new Blob([new Uint8Array(2 * 1024 * 1024)], { type: 'image/png' });
        await expect(prepareImage(unreadable)).rejects.toBeInstanceOf(UnsupportedImageError);
        expect(decode).not.toHaveBeenCalled();
        decode.mockRestore();
    });
});
