// To trigger the `onChange` handler and bypass the dedupe functionality which doesn't trigger it in react.
// Taken from https://github.com/facebook/react/issues/10135#issuecomment-314441175
const setNativeValue = (element: HTMLInputElement, value: string) => {
    const valueSetter = Object.getOwnPropertyDescriptor(element, 'value')?.set;
    const prototype = Object.getPrototypeOf(element);
    const prototypeValueSetter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set;
    if (valueSetter && valueSetter !== prototypeValueSetter) {
        prototypeValueSetter?.call(element, value);
    } else {
        valueSetter?.call(element, value);
    }
};

interface EventPayload {
    type: string;
    id?: string;
    value?: string;
    key?: string;
}

export const handleEvent = (renderEl: HTMLElement | undefined, eventPayload: EventPayload) => {
    if (!renderEl) {
        return;
    }
    const { type, id } = eventPayload;
    if (type === 'keydown' && id) {
        const inputEl = renderEl.querySelector<HTMLInputElement>(`#${id}`);
        if (inputEl) {
            inputEl.dispatchEvent(new KeyboardEvent('keydown', { key: eventPayload.key, bubbles: true }));
        }
    }
    if (type === 'input' && id) {
        const inputEl = renderEl.querySelector<HTMLInputElement>(`#${id}`);
        if (inputEl) {
            setNativeValue(inputEl, eventPayload.value || '');
            inputEl.dispatchEvent(new Event('input', { bubbles: true }));
            inputEl.dispatchEvent(new Event('change', { bubbles: true }));
        }
    }
    if (type === 'click' && id) {
        const targetEl = renderEl.querySelector(`#${id}`);
        if (targetEl) {
            targetEl.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        }
    }
};

export const getStyleSrcUrls = () => {
    return [...document.querySelectorAll<HTMLLinkElement>('link[rel=stylesheet]')].reduce<string[]>((acc, link) => {
        const url = new URL(link.href, window.location.origin);
        if (url.origin.startsWith(window.location.origin) && url.pathname.endsWith('.css')) {
            acc.push(url.toString());
        }
        return acc;
    }, []);
};

export const getStyleSrcsData = (styleSrcUrls: string[]) => {
    return Promise.all(
        styleSrcUrls.map(async (styleSrcUrls) => {
            const response = await fetch(styleSrcUrls);
            const text = await response.text();
            const trimmedText = text.replace(/^\s+/, '');
            if (!(response.status >= 200 && response.status < 300) || trimmedText[0] === '<') {
                throw new Error('Invalid asset loading');
            }
            return [...trimmedText.matchAll(/url\(\/(assets\/[^)]+)\)/g)]
                .map((matchArray) => {
                    const [all, match] = matchArray;
                    const newUrl = new URL(match, window.location.origin);
                    // Chrome uses the cached font response making CORS fail.
                    // Cache bust it by adding a query parameter.
                    newUrl.searchParams.set('t', `${Date.now()}`);
                    return {
                        all,
                        newUrl: newUrl.toString(),
                    };
                })
                .reduce((acc, cur) => {
                    return acc.replace(cur.all, `url(${cur.newUrl})`);
                }, trimmedText);
        })
    ).then((results) => {
        return results.join('');
    });
};

const COLOR_SCHEME_REGEX = /^(normal|(only\s+)?(light|dark)(\s+(light|dark))?)$/;

/**
 * Mirrors the parent's declared color scheme (`<meta name="color-scheme">`) into the frame.
 * When the frame's color scheme differs from the parent's, browsers paint an opaque canvas behind the
 * frame (white for light), which shows up as a light box on dark themes.
 */
export const getColorSchemeStyle = () => {
    const colorScheme = document
        .querySelector<HTMLMetaElement>('meta[name="color-scheme"]')
        ?.content.trim()
        .toLowerCase()
        .replace(/\s+/g, ' ');
    if (!colorScheme || !COLOR_SCHEME_REGEX.test(colorScheme)) {
        return '';
    }
    return `:root { color-scheme: ${colorScheme}; }`;
};
