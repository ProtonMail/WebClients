import { getDriveFileType } from './fileType';

describe('getDriveFileType', () => {
    it('keeps the type the file was uploaded with', () => {
        expect(getDriveFileType('scan.jpg', 'image/png')).toBe('image/png');
    });

    it('reads the type from the name of a file without one', () => {
        expect(getDriveFileType('Menu.JPG')).toBe('image/jpeg');
        expect(getDriveFileType('contract.docx', '')).toBe(
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
        );
    });

    it('gives none for a name it does not know', () => {
        expect(getDriveFileType('notes.srt')).toBe('');
    });
});
