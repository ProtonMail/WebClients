import { removeNotListed } from './removeNotListed';

describe('removeNotListed', () => {
    it('removes what was shown before and is not listed anymore', () => {
        const remove = vi.fn();

        removeNotListed({ before: ['a', 'b', 'c'], listed: new Set(['b']), remove });

        expect(remove).toHaveBeenCalledTimes(1);
        expect(remove).toHaveBeenCalledWith(['a', 'c']);
    });

    it('keeps what was listed or added meanwhile', () => {
        const remove = vi.fn();

        removeNotListed({ before: ['a'], listed: new Set(['a', 'new']), remove });

        expect(remove).not.toHaveBeenCalled();
    });

    it('removes nothing when nothing was shown before', () => {
        const remove = vi.fn();

        removeNotListed({ before: new Set<string>(), listed: new Set(), remove });

        expect(remove).not.toHaveBeenCalled();
    });

    it('keeps an item not listed when it should not be removed', () => {
        const remove = vi.fn();
        const shouldRemove = vi.fn((uid: string) => uid !== 'moved');

        removeNotListed({ before: ['moved', 'removed', 'listed'], listed: new Set(['listed']), remove, shouldRemove });

        expect(remove).toHaveBeenCalledWith(['removed']);
        expect(shouldRemove).not.toHaveBeenCalledWith('listed');
    });
});
