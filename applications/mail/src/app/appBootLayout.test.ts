import { BOOT_LAYOUT_KEY, getBootLayout } from './appBootLayout';

describe('getBootLayout', () => {
    afterEach(() => {
        window.localStorage.clear();
    });

    it('returns nothing when no layout is saved', () => {
        expect(getBootLayout()).toEqual({});
    });

    it('returns the saved layout', () => {
        window.localStorage.setItem(BOOT_LAYOUT_KEY, JSON.stringify({ layout: 'column', tabs: true }));
        expect(getBootLayout()).toEqual({ layout: 'column', tabs: true });
    });

    it.each(['not json', 'null', '"column"', '5'])('ignores the unreadable value %s', (value) => {
        window.localStorage.setItem(BOOT_LAYOUT_KEY, value);
        expect(getBootLayout()).toEqual({ layout: undefined, tabs: undefined });
    });

    it('drops fields of the wrong type', () => {
        window.localStorage.setItem(BOOT_LAYOUT_KEY, JSON.stringify({ layout: 'grid', tabs: 'true' }));
        expect(getBootLayout()).toEqual({ layout: undefined, tabs: undefined });
    });
});
