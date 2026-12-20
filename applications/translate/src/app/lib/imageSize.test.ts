import { readImageSize } from './imageSize';

const bytes = (...parts: (string | number[])[]) =>
    new Uint8Array(parts.flatMap((part) => (typeof part === 'string' ? [...part].map((c) => c.charCodeAt(0)) : part)));
const be16 = (value: number) => [value >> 8, value & 255];
const be32 = (value: number) => [...be16(value >>> 16), ...be16(value & 0xffff)];
const le16 = (value: number) => [value & 255, value >> 8];

/** A JPEG with an EXIF segment that sets `orientation`, then the frame header */
const createJpeg = (width: number, height: number, orientation?: number) => {
    const exif = orientation
        ? bytes('Exif\0\0', 'MM', [0, 42], be32(8), be16(1), be16(0x0112), be16(3), be32(1), be16(orientation), [0, 0])
        : bytes();
    return bytes(
        [0xff, 0xd8],
        ...(orientation ? [[0xff, 0xe1], be16(exif.length + 2), [...exif]] : []),
        [0xff, 0xdb],
        be16(4),
        [0, 0],
        [0xff, 0xc0],
        be16(17),
        [8],
        be16(height),
        be16(width),
        [3]
    );
};

describe('readImageSize', () => {
    it('reads a PNG', () => {
        const png = bytes('\x89PNG\r\n\x1a\n', be32(13), 'IHDR', be32(16384), be32(16384));
        expect(readImageSize(png)).toEqual({ width: 16384, height: 16384, isTurned: false });
    });

    it('reads a GIF', () => {
        expect(readImageSize(bytes('GIF89a', le16(640), le16(480)))).toEqual({
            width: 640,
            height: 480,
            isTurned: false,
        });
    });

    it('reads a JPEG, and whether EXIF data turns it', () => {
        expect(readImageSize(createJpeg(4000, 3000))).toEqual({ width: 4000, height: 3000, isTurned: false });
        expect(readImageSize(createJpeg(4000, 3000, 6))).toEqual({ width: 4000, height: 3000, isTurned: true });
        expect(readImageSize(createJpeg(4000, 3000, 1))).toEqual({ width: 4000, height: 3000, isTurned: false });
    });

    it('reads the three kinds of WebP', () => {
        const riff = (chunk: string, ...rest: (string | number[])[]) =>
            bytes('RIFF', [0, 0, 0, 0], 'WEBP', chunk, ...rest);
        expect(readImageSize(riff('VP8 ', new Array(10).fill(0), le16(800), le16(600)))).toMatchObject({
            width: 800,
            height: 600,
        });
        const bits = (800 - 1) | ((600 - 1) << 14);
        expect(
            readImageSize(
                riff('VP8L', [0, 0, 0, 0, 0x2f], [bits & 255, (bits >> 8) & 255, (bits >> 16) & 255, bits >>> 24])
            )
        ).toMatchObject({
            width: 800,
            height: 600,
        });
        expect(readImageSize(riff('VP8X', [0, 0, 0, 0, 8, 0, 0, 0], [31, 3, 0], [87, 2, 0]))).toEqual({
            width: 800,
            height: 600,
            isTurned: true,
        });
    });

    it('gives nothing for what it cannot read', () => {
        expect(readImageSize(bytes('not an image'))).toBeUndefined();
        expect(readImageSize(bytes([0xff, 0xd8, 0xff, 0xda]))).toBeUndefined();
        expect(readImageSize(createJpeg(10, 10).subarray(0, 12))).toBeUndefined();
    });
});
