import { heicTo } from 'heic-to/csp';

import { UnreadableHeicError, convertHeicToJpeg, isHeifFile, readHeifSize } from './heic';
import { TooLargeImageError } from './prepareImage';

vi.mock('heic-to/csp', () => ({ heicTo: vi.fn() }));
/** heic-to as the app calls it: for a bitmap */
const heicToBitmap = vi.mocked(heicTo as (args: { blob: Blob; type: 'bitmap' }) => Promise<ImageBitmap>);

const text = (value: string) => [...value].map((character) => character.charCodeAt(0));
const uint32 = (value: number) => [value >>> 24, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff];
/** A box of an ISO BMFF file: its size, its type, then its content */
const box = (type: string, ...content: number[][]) => {
    const body = content.flat();
    return [...uint32(8 + body.length), ...text(type), ...body];
};
/** A full box: a version and flags come before its content */
const fullBox = (type: string, ...content: number[][]) => box(type, [0, 0, 0, 0], ...content);
const ispe = (width: number, height: number) => fullBox('ispe', uint32(width), uint32(height));

/** The boxes of a HEIC photo, as far as its size goes: the photo, its thumbnail, and a property to skip */
const createHeic = (...sizes: number[][]) =>
    new Uint8Array([
        ...box('ftyp', text('heic'), uint32(0), text('mif1heic')),
        ...fullBox(
            'meta',
            fullBox('hdlr', uint32(0), text('pict'), uint32(0), uint32(0), uint32(0), [0]),
            box(
                'iprp',
                box('ipco', box('colr', text('nclx'), [0, 1, 0, 1, 0, 1, 0]), ...sizes.map(([w, h]) => ispe(w, h)))
            )
        ),
        ...box('mdat', [1, 2, 3, 4]),
    ]);

const heicFile = (bytes: Uint8Array<ArrayBuffer>, name = 'IMG_0042.HEIC') =>
    new File([bytes], name, { type: 'image/heic' });

describe('readHeifSize', () => {
    it('reads the largest size a HEIC photo declares', () => {
        expect(readHeifSize(createHeic([320, 240], [4032, 3024]))).toEqual({ width: 4032, height: 3024 });
    });

    it('reads nothing from what is not HEIF, or does not say', () => {
        expect(readHeifSize(new Uint8Array([0x89, ...text('PNG\r\n\x1a\n')]))).toBeUndefined();
        expect(readHeifSize(createHeic())).toBeUndefined();
        expect(readHeifSize(createHeic([4032, 3024]).slice(0, 40))).toBeUndefined();
    });
});

describe('isHeifFile', () => {
    it('knows a HEIF file by its brands, not its name', () => {
        expect(isHeifFile(createHeic([4032, 3024]))).toBe(true);
        expect(isHeifFile(new Uint8Array(box('ftyp', text('isom'), uint32(0), text('mp41'))))).toBe(false);
        expect(isHeifFile(new Uint8Array([0x89, ...text('PNG\r\n\x1a\n'), 0, 0, 0, 0]))).toBe(false);
    });
});

describe('convertHeicToJpeg', () => {
    const decode = vi.spyOn(HTMLImageElement.prototype, 'decode');
    const naturalWidth = vi.spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get');
    const naturalHeight = vi.spyOn(HTMLImageElement.prototype, 'naturalHeight', 'get');
    const drawImage = vi.fn();

    beforeEach(() => {
        heicToBitmap.mockReset();
        decode.mockReset();
        naturalWidth.mockReturnValue(0);
        naturalHeight.mockReturnValue(0);
        drawImage.mockReset();
        vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
            drawImage,
        } as unknown as CanvasRenderingContext2D);
        HTMLCanvasElement.prototype.toBlob = function (callback: BlobCallback, type?: string) {
            callback(new Blob([`${this.width}×${this.height}`], { type }));
        };
    });

    it('refuses a photo that declares more pixels than may be decoded, before decoding it', async () => {
        await expect(convertHeicToJpeg(heicFile(createHeic([16384, 16384])))).rejects.toBeInstanceOf(
            TooLargeImageError
        );
        expect(decode).not.toHaveBeenCalled();
        expect(heicToBitmap).not.toHaveBeenCalled();
    });

    it('lets a browser that shows HEIC decode it, without loading the decoder', async () => {
        decode.mockResolvedValue();
        naturalWidth.mockReturnValue(4032);
        naturalHeight.mockReturnValue(3024);

        const jpeg = await convertHeicToJpeg(heicFile(createHeic([4032, 3024])));

        expect(heicToBitmap).not.toHaveBeenCalled();
        expect(drawImage).toHaveBeenCalledWith(expect.any(HTMLImageElement), 0, 0);
        expect(jpeg).toMatchObject({ name: 'IMG_0042.jpg', type: 'image/jpeg' });
        expect(await jpeg.text()).toBe('4032×3024');
    });

    it('loads the decoder for a browser that can not show HEIC', async () => {
        decode.mockRejectedValue(new Error('EncodingError'));
        const bitmap = { width: 3024, height: 4032, close: vi.fn() };
        heicToBitmap.mockResolvedValue(bitmap as unknown as ImageBitmap);

        const jpeg = await convertHeicToJpeg(heicFile(createHeic([4032, 3024]), 'burst.heics'));

        expect(heicToBitmap).toHaveBeenCalledWith(expect.objectContaining({ type: 'bitmap' }));
        expect(drawImage).toHaveBeenCalledWith(bitmap, 0, 0);
        expect(bitmap.close).toHaveBeenCalled();
        expect(jpeg).toMatchObject({ name: 'burst.jpg', type: 'image/jpeg' });
        expect(await jpeg.text()).toBe('3024×4032');
    });

    it('refuses a photo that turns out larger than it declared once decoded', async () => {
        decode.mockRejectedValue(new Error('EncodingError'));
        const bitmap = { width: 16384, height: 16384, close: vi.fn() };
        heicToBitmap.mockResolvedValue(bitmap as unknown as ImageBitmap);

        await expect(convertHeicToJpeg(heicFile(createHeic([4032, 3024])))).rejects.toBeInstanceOf(TooLargeImageError);
        expect(drawImage).not.toHaveBeenCalled();
        expect(bitmap.close).toHaveBeenCalled();
    });

    it('decodes nothing that does not declare its size, or is no HEIF file whatever its name', async () => {
        const png = new Uint8Array([0x89, ...text('PNG\r\n\x1a\n'), 0, 0, 0, 13]);
        await expect(convertHeicToJpeg(heicFile(png))).rejects.toBeInstanceOf(UnreadableHeicError);
        await expect(convertHeicToJpeg(heicFile(createHeic()))).rejects.toBeInstanceOf(UnreadableHeicError);
        expect(decode).not.toHaveBeenCalled();
        expect(heicToBitmap).not.toHaveBeenCalled();
    });

    it('gives up on a decoder that never finishes', async () => {
        vi.useFakeTimers();
        try {
            decode.mockRejectedValue(new Error('EncodingError'));
            heicToBitmap.mockReturnValue(new Promise(() => {}));
            const converting = convertHeicToJpeg(heicFile(createHeic([4032, 3024])));
            const failed = expect(converting).rejects.toThrow('timed out');
            await vi.advanceTimersByTimeAsync(60_000);
            await failed;
        } finally {
            vi.useRealTimers();
        }
    });
});
