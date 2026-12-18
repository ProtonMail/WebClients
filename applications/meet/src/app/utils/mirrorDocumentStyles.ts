const STYLE_NODES = 'link[rel="stylesheet"], style';

type StyleNode = HTMLLinkElement | HTMLStyleElement;

const isStyleNode = (node: Node): node is StyleNode => node instanceof Element && node.matches(STYLE_NODES);

const readRules = (node: StyleNode) => {
    try {
        return node.sheet ? Array.from(node.sheet.cssRules, (rule) => rule.cssText).join('\n') : undefined;
    } catch {
        // A cross-origin sheet hides its rules.
        return undefined;
    }
};

const copyStyleNode = (node: StyleNode, target: Document) => {
    const rules = readRules(node);

    if (rules === undefined && node instanceof HTMLLinkElement) {
        // The rules cannot be read, because the sheet is still loading or cross-origin, so the target loads it.
        const link = target.createElement('link');
        link.rel = 'stylesheet';
        link.href = node.href;
        return link;
    }

    const style = target.createElement('style');
    style.textContent = rules ?? node.textContent;
    return style;
};

const copyStyles = (target: Document) => {
    target.head.querySelectorAll(STYLE_NODES).forEach((node) => node.remove());
    target.head.append(
        ...Array.from(document.querySelectorAll<StyleNode>(STYLE_NODES), (node) => copyStyleNode(node, target))
    );
};

const syncRoot = (target: Document) => {
    const source = document.documentElement;

    for (const { name } of Array.from(target.documentElement.attributes)) {
        if (!source.hasAttribute(name)) {
            target.documentElement.removeAttribute(name);
        }
    }
    for (const { name, value } of Array.from(source.attributes)) {
        target.documentElement.setAttribute(name, value);
    }

    target.body.className = document.body.className;
};

/**
 * Gives `targetWindow` (a picture-in-picture or popup window) the page's styles and theme, and keeps them in step
 * until it closes: a stylesheet the page adds or removes later, such as a lazily loaded chunk's, a change to a
 * `<style>`'s text, such as the theme's when the system switches between light and dark, and a change to the root's
 * attributes or the body's class. Readable rules are copied inline, so the window renders styled at once and
 * recopying downloads nothing.
 */
export const mirrorDocumentStyles = (targetWindow: Window) => {
    const target = targetWindow.document;

    copyStyles(target);
    syncRoot(target);

    const styleObserver = new MutationObserver((records) => {
        const changed = records.some(
            ({ target: node, addedNodes, removedNodes }) =>
                isStyleNode(node) ||
                (node.parentElement !== null && isStyleNode(node.parentElement)) ||
                [...addedNodes, ...removedNodes].some(isStyleNode)
        );
        if (changed) {
            copyStyles(target);
        }
    });
    styleObserver.observe(document.head, { childList: true, subtree: true, characterData: true });
    // The theme's styles (ThemeProvider's theme-root, App's meet-dark-theme) render in the body, where only they are
    // watched: watching the whole body would wake on every render. A style added to the body later is not followed.
    document.body.querySelectorAll<StyleNode>(STYLE_NODES).forEach((node) => {
        styleObserver.observe(node, { childList: true, subtree: true, characterData: true });
    });

    const rootObserver = new MutationObserver(() => syncRoot(target));
    rootObserver.observe(document.documentElement, { attributes: true });
    rootObserver.observe(document.body, { attributes: true, attributeFilter: ['class'] });

    targetWindow.addEventListener(
        'pagehide',
        () => {
            styleObserver.disconnect();
            rootObserver.disconnect();
        },
        { once: true }
    );
};
