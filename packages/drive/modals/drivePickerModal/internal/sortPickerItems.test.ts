import { NodeType } from '../../../sdk';
import { sortPickerItems } from './sortPickerItems';
import type { FilePickerItem } from './types';

const item = (name: string, type: FilePickerItem['type'], day: number, size?: number): FilePickerItem => ({
    uid: name,
    name,
    type,
    size,
    modificationTime: new Date(2026, 10, day),
    hasSignatureIssues: false,
});

const items = [
    item('b.pdf', NodeType.File, 3, 300),
    item('Projects', NodeType.Folder, 1),
    item('a10.txt', NodeType.File, 2, 100),
    item('a2.txt', NodeType.File, 1, 200),
    item('Archive', NodeType.Folder, 5),
];

const names = (sorted: FilePickerItem[]) => sorted.map(({ name }) => name);

describe('sortPickerItems', () => {
    it('puts folders first, then sorts names naturally', () => {
        expect(names(sortPickerItems(items, { field: 'name', direction: 'asc' }))).toEqual([
            'Archive',
            'Projects',
            'a2.txt',
            'a10.txt',
            'b.pdf',
        ]);
    });

    it('keeps folders first when sorting descending', () => {
        expect(names(sortPickerItems(items, { field: 'name', direction: 'desc' }))).toEqual([
            'Projects',
            'Archive',
            'b.pdf',
            'a10.txt',
            'a2.txt',
        ]);
    });

    it('sorts by modification time and by size', () => {
        expect(names(sortPickerItems(items, { field: 'modificationTime', direction: 'desc' }))).toEqual([
            'Archive',
            'Projects',
            'b.pdf',
            'a10.txt',
            'a2.txt',
        ]);
        expect(names(sortPickerItems(items, { field: 'size', direction: 'asc' }))).toEqual([
            'Archive',
            'Projects',
            'a10.txt',
            'a2.txt',
            'b.pdf',
        ]);
    });

    it('does not change the input', () => {
        const copy = [...items];
        sortPickerItems(items, { field: 'name', direction: 'asc' });
        expect(items).toEqual(copy);
    });
});
