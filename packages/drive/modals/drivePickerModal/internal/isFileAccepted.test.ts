import { isFileAccepted } from './isFileAccepted';

const file = (name: string, mediaType?: string) => ({ name, mediaType });

describe('isFileAccepted', () => {
    it('accepts everything when no list is given', () => {
        expect(isFileAccepted(file('a.zip', 'application/zip'), undefined)).toBe(true);
        expect(isFileAccepted(file('a'), [])).toBe(true);
    });

    it('matches exact types, ignoring case and spaces', () => {
        expect(isFileAccepted(file('a.pdf', 'application/pdf'), [' Application/PDF '])).toBe(true);
        expect(isFileAccepted(file('a.zip', 'application/zip'), ['application/pdf'])).toBe(false);
    });

    it('matches wildcards', () => {
        expect(isFileAccepted(file('a.png', 'image/png'), ['image/*'])).toBe(true);
        expect(isFileAccepted(file('a.mp4', 'video/mp4'), ['image/*'])).toBe(false);
        expect(isFileAccepted(file('a.mp4', 'video/mp4'), ['*/*'])).toBe(true);
    });

    it('matches extensions, even without a mime type', () => {
        expect(isFileAccepted(file('Notes.MD'), ['.md'])).toBe(true);
        expect(isFileAccepted(file('notes.md', 'text/plain'), ['.pdf'])).toBe(false);
    });

    it('rejects a file without a mime type when only types are given', () => {
        expect(isFileAccepted(file('photo'), ['image/*'])).toBe(false);
    });

    it('never accepts Proton Docs and Sheets documents, whatever the list says', () => {
        const doc = file('Notes', 'application/vnd.proton.doc');
        const sheet = file('Budget', 'application/vnd.proton.sheet');

        expect(isFileAccepted(doc, undefined)).toBe(false);
        expect(isFileAccepted(sheet, ['*/*'])).toBe(false);
        expect(isFileAccepted(doc, ['application/*'])).toBe(false);
        expect(isFileAccepted(sheet, ['application/vnd.proton.sheet'])).toBe(false);
    });
});
