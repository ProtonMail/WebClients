import { NodeType } from '../../../sdk';
import { getNodeTypeDescription } from './typeDescription';

describe('getNodeTypeDescription', () => {
    it('names folders and albums whatever their media type', () => {
        expect(getNodeTypeDescription(NodeType.Folder, 'application/pdf')).toBe('Folder');
        expect(getNodeTypeDescription(NodeType.Album)).toBe('Album');
    });

    it('names files and photos by their media type', () => {
        expect(getNodeTypeDescription(NodeType.File, 'application/pdf')).toBe('Adobe Portable Document Format (PDF)');
        expect(getNodeTypeDescription(NodeType.Photo, 'image/png')).toBe('Portable Network Graphics (PNG)');
    });

    it('names Proton Docs and Sheets by their app', () => {
        expect(getNodeTypeDescription(NodeType.File, 'application/vnd.proton.doc')).toBe('Proton Docs');
        expect(getNodeTypeDescription(NodeType.File, 'application/vnd.proton.sheet')).toBe('Proton Sheets');
    });

    it('falls back to the media type family, then to an unknown file', () => {
        expect(getNodeTypeDescription(NodeType.File, 'image/x-unknown')).toBe('Image');
        expect(getNodeTypeDescription(NodeType.File, 'application/x-unknown')).toBe('Unknown file');
        expect(getNodeTypeDescription(NodeType.File)).toBe('Unknown file');
    });
});
