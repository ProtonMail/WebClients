import { getColorSchemeStyle } from './challengeHelper';

const setMeta = (content?: string) => {
    document.head.querySelectorAll('meta[name="color-scheme"]').forEach((el) => el.remove());
    if (content === undefined) {
        return;
    }
    const meta = document.createElement('meta');
    meta.name = 'color-scheme';
    meta.content = content;
    document.head.appendChild(meta);
};

describe('getColorSchemeStyle', () => {
    afterEach(() => setMeta());

    it('returns nothing when the parent declares no color scheme', () => {
        expect(getColorSchemeStyle()).toBe('');
    });

    it.each(['only dark', 'only light', 'dark', 'light dark', 'normal'])('mirrors "%s"', (value) => {
        setMeta(value);
        expect(getColorSchemeStyle()).toBe(`:root { color-scheme: ${value}; }`);
    });

    it('normalizes whitespace and case', () => {
        setMeta('  Only   DARK ');
        expect(getColorSchemeStyle()).toBe(':root { color-scheme: only dark; }');
    });

    it('ignores unexpected values', () => {
        setMeta('dark; } body { display: none');
        expect(getColorSchemeStyle()).toBe('');
    });
});
