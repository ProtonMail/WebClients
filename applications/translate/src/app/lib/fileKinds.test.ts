import { getFileMode, isHeicFile } from './fileKinds';

describe('getFileMode', () => {
    it('sends images to the images', () => {
        expect(getFileMode({ name: 'menu.JPG', type: 'image/jpeg' })).toBe('image');
        expect(getFileMode({ name: 'sign.webp', type: 'image/webp' })).toBe('image');
        expect(getFileMode({ name: 'scan.png', type: '' })).toBe('image');
    });

    it('sends HEIC photos to the images', () => {
        expect(getFileMode({ name: 'IMG_0042.HEIC', type: 'image/heic' })).toBe('image');
        expect(getFileMode({ name: 'photo.heif', type: 'image/heif' })).toBe('image');
        // Windows doesn't know HEIC's media type, and some browsers give it a generic one
        expect(getFileMode({ name: 'IMG_0042.heic', type: '' })).toBe('image');
        expect(getFileMode({ name: 'IMG_0042.heic', type: 'application/octet-stream' })).toBe('image');
    });

    it('sends PDFs, Office files and text to the documents', () => {
        expect(getFileMode({ name: 'report.pdf', type: 'application/pdf' })).toBe('document');
        expect(getFileMode({ name: 'Letter.DOCX', type: '' })).toBe('document');
        expect(getFileMode({ name: 'slides.pptx', type: '' })).toBe('document');
        expect(getFileMode({ name: 'film.srt', type: 'application/x-subrip' })).toBe('document');
        expect(getFileMode({ name: 'notes.md', type: 'text/markdown' })).toBe('document');
    });

    it('sends nowhere what neither takes', () => {
        expect(getFileMode({ name: 'photo.tiff', type: 'image/tiff' })).toBeUndefined();
        expect(getFileMode({ name: 'old.doc', type: 'application/msword' })).toBeUndefined();
        expect(getFileMode({ name: 'archive.zip', type: 'application/zip' })).toBeUndefined();
    });
});

describe('isHeicFile', () => {
    it('knows HEIC photos by their media type, or by their name when the type is unknown', () => {
        expect(isHeicFile({ name: 'burst.heics', type: 'image/heic-sequence' })).toBe(true);
        expect(isHeicFile({ name: 'IMG_0042.HEIF', type: '' })).toBe(true);
        expect(isHeicFile({ name: 'IMG_0042.jpg', type: 'image/jpeg' })).toBe(false);
        // A name doesn't override a media type the browser knows
        expect(isHeicFile({ name: 'renamed.heic', type: 'image/png' })).toBe(false);
    });
});
