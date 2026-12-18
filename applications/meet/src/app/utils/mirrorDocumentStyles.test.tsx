import { MutationObserver as HappyDOMMutationObserver, PropertySymbol } from 'happy-dom';

import { mirrorDocumentStyles } from './mirrorDocumentStyles';

const addStyle = (css: string, before?: Node, parent: Node = document.head) => {
    const style = document.createElement('style');
    style.textContent = css;
    parent.insertBefore(style, before ?? null);
    return style;
};

const flushMutations = () => new Promise((resolve) => setTimeout(resolve, 0));

const selectors = (target: Document) =>
    Array.from(target.head.querySelectorAll('style'), (style) => style.textContent?.split(' ')[0]);

describe('mirrorDocumentStyles', () => {
    let close: (() => void) | undefined;

    beforeAll(() => {
        // vitest.setup.ts replaces MutationObserver with a no-op. Rebuild happy-dom's own, bound as happy-dom binds it
        // to the document's window (the test global is a copy of that window, not the window itself).
        class RealMutationObserver extends HappyDOMMutationObserver {}
        Object.assign(RealMutationObserver.prototype, {
            [PropertySymbol.window]: (document as unknown as Record<symbol, unknown>)[PropertySymbol.window],
        });
        vi.stubGlobal('MutationObserver', RealMutationObserver);
    });

    afterAll(() => {
        vi.unstubAllGlobals();
    });

    const mirror = () => {
        const target = document.implementation.createHTMLDocument('picture-in-picture');
        const targetWindow = Object.assign(new EventTarget(), { document: target });
        mirrorDocumentStyles(targetWindow as unknown as Window);
        close = () => targetWindow.dispatchEvent(new Event('pagehide'));
        return { target };
    };

    afterEach(() => {
        close?.();
        close = undefined;
        document.head.innerHTML = '';
        document.body.innerHTML = '';
        document.documentElement.className = '';
        document.documentElement.removeAttribute('data-theme-mode');
        document.body.className = '';
    });

    it('copies the rules of the page into the window, so the window needs no stylesheet download', () => {
        addStyle('.picture-in-picture-controls { block-size: 4.5rem; }');

        const { target } = mirror();

        expect(target.querySelectorAll('link')).toHaveLength(0);
        expect(target.head.textContent).toContain('.picture-in-picture-controls');
        expect(target.head.textContent).toContain('4.5rem');
    });

    it('copies the theme of the page', () => {
        document.documentElement.className = 'isDarkMode';
        document.documentElement.setAttribute('data-theme-mode', 'dark');
        document.body.className = 'meet-body';

        const { target } = mirror();

        expect(target.documentElement.className).toBe('isDarkMode');
        expect(target.documentElement.getAttribute('data-theme-mode')).toBe('dark');
        expect(target.body.className).toBe('meet-body');
    });

    it('adds a stylesheet the page loads later in the page order, and drops one the page removes', async () => {
        const first = addStyle('.first { color: red; }');
        const last = addStyle('.last { color: blue; }');
        const { target } = mirror();

        addStyle('.lazy-chunk { color: green; }', last);
        await flushMutations();

        expect(selectors(target)).toEqual(['.first', '.lazy-chunk', '.last']);

        first.remove();
        await flushMutations();

        expect(selectors(target)).toEqual(['.lazy-chunk', '.last']);
    });

    it('keeps the page order when the page inserts and moves stylesheets in one task', async () => {
        const x = addStyle('.x { color: red; }');
        addStyle('.a { color: red; }');
        const b = addStyle('.b { color: red; }');
        const { target } = mirror();

        addStyle('.m { color: red; }', b);
        document.head.insertBefore(x, b);
        await flushMutations();

        expect(selectors(target)).toEqual(['.a', '.m', '.x', '.b']);
    });

    it('follows a stylesheet whose text the page replaces', async () => {
        const style = addStyle('.controls { color: red; }');
        const { target } = mirror();

        style.textContent = '.controls { color: blue; }';
        await flushMutations();

        expect(selectors(target)).toHaveLength(1);
        expect(target.head.textContent).toContain('blue');
        expect(target.head.textContent).not.toContain('red');
    });

    it('follows the theme style rendered in the body when the theme changes', async () => {
        const themeRoot = addStyle('.ui-standard { --background-norm: black; }', undefined, document.body);
        const { target } = mirror();

        themeRoot.firstChild!.nodeValue = '.ui-standard { --background-norm: white; }';
        await flushMutations();

        expect(target.head.textContent).toContain('white');
        expect(target.head.textContent).not.toContain('black');
    });

    it('follows theme changes on the root, and removes root attributes the page drops', async () => {
        document.documentElement.setAttribute('data-theme-mode', 'dark');
        const { target } = mirror();

        document.documentElement.className = 'isLightMode';
        document.documentElement.removeAttribute('data-theme-mode');
        await flushMutations();

        expect(target.documentElement.className).toBe('isLightMode');
        expect(target.documentElement.hasAttribute('data-theme-mode')).toBe(false);
    });

    it('follows a change of the body class alone', async () => {
        const { target } = mirror();

        document.body.className = 'meet-body--light';
        await flushMutations();

        expect(target.body.className).toBe('meet-body--light');
    });

    it('stops following the page once the window closes', async () => {
        const { target } = mirror();
        close?.();

        addStyle('.after-close { color: red; }');
        document.documentElement.className = 'isLightMode';
        await flushMutations();

        expect(target.head.textContent).not.toContain('.after-close');
        expect(target.documentElement.className).toBe('');
    });
});
