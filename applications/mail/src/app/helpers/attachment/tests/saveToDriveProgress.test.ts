import { getUploadPercentage } from '../saveToDriveProgress';

describe('getUploadPercentage', () => {
    it('rounds down to a whole percentage of the file size', () => {
        expect(getUploadPercentage(255, 1000)).toBe(25);
    });

    it('is held at 99 once the bytes sent reach or pass the file size', () => {
        expect(getUploadPercentage(1000, 1000)).toBe(99);
        expect(getUploadPercentage(1300, 1000)).toBe(99);
    });

    it('is undefined for an empty file', () => {
        expect(getUploadPercentage(16, 0)).toBeUndefined();
    });
});
