import {
    LogoValidationError,
    MAX_UPLOAD_BYTES,
    getDataUrlByteSize,
    getDownscaleSizes,
    processLogo,
} from './processLogo';

describe('getDataUrlByteSize', () => {
    it('returns the decoded size of the base64 payload', () => {
        expect(getDataUrlByteSize(`data:image/png;base64,${btoa('abc')}`)).toBe(3);
        expect(getDataUrlByteSize(`data:image/png;base64,${btoa('abcd')}`)).toBe(4);
        expect(getDataUrlByteSize(`data:image/png;base64,${btoa('abcde')}`)).toBe(5);
    });
});

describe('getDownscaleSizes', () => {
    it('halves down to the target size', () => {
        expect(getDownscaleSizes(1024)).toEqual([512, 256, 128]);
        expect(getDownscaleSizes(300)).toEqual([150, 128]);
    });

    it('draws once when the image is the target size or smaller', () => {
        expect(getDownscaleSizes(128)).toEqual([128]);
        expect(getDownscaleSizes(200)).toEqual([128]);
        expect(getDownscaleSizes(32)).toEqual([128]);
    });

    it('skips intermediate steps larger than 2048 pixels', () => {
        expect(getDownscaleSizes(10000)).toEqual([1250, 625, 312, 156, 128]);
    });
});

describe('processLogo', () => {
    it('rejects formats other than PNG and JPEG', async () => {
        const file = new File(['gif'], 'logo.gif', { type: 'image/gif' });

        await expect(processLogo(file)).rejects.toThrow(LogoValidationError);
    });

    it('rejects files larger than 10 MB', async () => {
        const file = new File([new Uint8Array(MAX_UPLOAD_BYTES + 1)], 'logo.png', { type: 'image/png' });

        await expect(processLogo(file)).rejects.toThrow(LogoValidationError);
    });
});
