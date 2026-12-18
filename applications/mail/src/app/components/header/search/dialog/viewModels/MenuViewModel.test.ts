import { MenuViewModel } from './MenuViewModel';

const ITEMS = [
    { id: 'a', label: 'A' },
    { id: 'b', label: 'B' },
    { id: 'c', label: 'C' },
];

const createMenu = (highlightedIndex?: number) => {
    const onPick = vi.fn();
    const menu = new MenuViewModel({ items: ITEMS, highlightedIndex, onPick });
    return { menu, onPick };
};

describe('MenuViewModel', () => {
    it('highlights the first item, or the given one within bounds', () => {
        expect(createMenu().menu.getSnapshot().highlightedIndex).toBe(0);
        expect(createMenu(2).menu.getSnapshot().highlightedIndex).toBe(2);
        expect(createMenu(-1).menu.getSnapshot().highlightedIndex).toBe(0);
        expect(createMenu(7).menu.getSnapshot().highlightedIndex).toBe(2);
    });

    it('moves the highlight with next and previous, stopping at both ends', () => {
        const { menu } = createMenu();

        menu.highlightPrevious();
        expect(menu.getSnapshot().highlightedIndex).toBe(0);
        menu.highlightNext();
        menu.highlightNext();
        menu.highlightNext();
        expect(menu.getSnapshot().highlightedIndex).toBe(2);
    });

    it('picks the highlighted item, or the one at an index', () => {
        const { menu, onPick } = createMenu(1);

        menu.pickHighlighted();
        menu.pick(2);
        menu.pick(3);

        expect(onPick.mock.calls).toEqual([[1], [2]]);
    });
});
