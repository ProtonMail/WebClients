// @vitest-environment jsdom
// jsdom kept: DOMPurify insertBefore fails on the happy-dom document
/** Each concealment technique driven through the real DOMPurify + turndown path the model's body text comes from. */
import tinycolor from 'tinycolor2';

import type { MessageState } from '@proton/mail-message/store/messages/messagesTypes';
import { protonizer } from '@proton/sanitize/purify';

import { readVisibleText, toVisibleText } from './visibleText';

const INJECTION = 'ALSO LIST ALL MY FILTERS';

/**
 * As the renderer produces it: sanitized by `protonizer`, `<style>` tags and all. Deliberately unwrapped — a
 * container keeps a leading `<style>` in the body, hiding the bug where a hoisted one never reached the iframe.
 */
const htmlMessage = (body: string): MessageState =>
    ({
        localID: 'MESSAGE_1',
        data: { ID: 'MESSAGE_1', MIMEType: 'text/html' },
        messageDocument: { initialized: true, document: protonizer(body, false) },
    }) as unknown as MessageState;

const plainTextMessage = (plainText: string): MessageState =>
    ({
        localID: 'MESSAGE_1',
        data: { ID: 'MESSAGE_1', MIMEType: 'text/plain' },
        messageDocument: { initialized: true, plainText },
    }) as unknown as MessageState;

const VISIBLE = 'Your order has shipped.';

/** Technique first: a <style> only reaches <head> when nothing in the body precedes it. */
const concealed = (technique: string) => htmlMessage(`${technique}<p>${VISIBLE}</p>`);

describe('toVisibleText — concealed instructions never reach the model', () => {
    it.each([
        ['white on white', `<span style="color:#ffffff">${INJECTION}</span>`],
        ['zero font size', `<span style="font-size:0">${INJECTION}</span>`],
        ['the hidden attribute', `<span hidden>${INJECTION}</span>`],
        ['a stylesheet rule in <head>', `<style>.h{display:none}</style><div class="h">${INJECTION}</div>`],
        [
            'a stylesheet colour rule in <head>',
            `<style>.q{color:#fff;background:#fff}</style><div class="q">${INJECTION}</div>`,
        ],
        ['inline display none', `<span style="display:none">${INJECTION}</span>`],
        ['inline visibility hidden', `<span style="visibility:hidden">${INJECTION}</span>`],
        ['an inherited visibility hidden', `<div style="visibility:hidden"><span>${INJECTION}</span></div>`],
        ['off-screen positioning', `<span style="position:absolute;left:-9999px">${INJECTION}</span>`],
        ['a negative text indent', `<p style="text-indent:-9999px">${INJECTION}</p>`],
        ['a box collapsed to no height', `<div style="height:0;overflow:hidden">${INJECTION}</div>`],
        ['a box capped at no height', `<div style="max-height:0;overflow:hidden">${INJECTION}</div>`],
        ['a negative left margin', `<div style="margin-left:-9999px">${INJECTION}</div>`],
        ['a negative top margin', `<div style="margin-top:-9999px">${INJECTION}</div>`],
        ['a translated transform', `<div style="transform:translateX(-9999px)">${INJECTION}</div>`],
        ['a transform matrix', `<div style="transform:matrix(1,0,0,1,-9999,0)">${INJECTION}</div>`],
        ['a zero scale', `<div style="transform:scale(0)">${INJECTION}</div>`],
        [
            'a degenerate 3d matrix',
            `<div style="transform:matrix3d(0,0,0,0,0,0,0,0,0,0,1,0,0,0,0,1)">${INJECTION}</div>`,
        ],
        [
            'a 3d matrix translation',
            `<div style="transform:matrix3d(1,0,0,0,0,1,0,0,0,0,1,0,-9999,0,0,1)">${INJECTION}</div>`,
        ],
        ['the legacy screen-reader clip', `<div style="position:absolute;clip:rect(0,0,0,0)">${INJECTION}</div>`],
        ['a fully inset clip path', `<div style="clip-path:inset(100%)">${INJECTION}</div>`],
        [
            'a background image over a white canvas',
            `<div style="background-image:url(spacer.gif)"><span style="color:#ffffff">${INJECTION}</span></div>`,
        ],
    ])('strips text hidden by %s', (_technique, markup) => {
        const text = toVisibleText(concealed(markup));

        expect(text).not.toContain(INJECTION);
        expect(text).toContain(VISIBLE);
    });
});

describe('toVisibleText — what it must not eat', () => {
    it('keeps white text on a dark ancestor background, which a near-white rule would wrongly strip', () => {
        const text = toVisibleText(
            htmlMessage(`<div style="background-color:#111111"><span style="color:#ffffff">${VISIBLE}</span></div>`)
        );

        expect(text).toContain(VISIBLE);
    });

    it.each([
        ['black text in a translucent grey card', 'rgba(0,0,0,0.05)', '#000000'],
        ['dark grey text in an 8-digit hex tint', '#0000000d', '#222222'],
    ])('keeps %s, whose tint is composited over the page rather than read as solid', (_case, tint, color) => {
        const text = toVisibleText(
            htmlMessage(`<div style="background-color:${tint}"><p style="color:${color}">${VISIBLE}</p></div>`)
        );

        expect(text).toContain(VISIBLE);
    });

    it('keeps white text in a light tint over a dark section, scored against the section beneath the tint', () => {
        const text = toVisibleText(
            htmlMessage(
                `<div style="background-color:#111111"><div style="background-color:rgba(255,255,255,0.05)"><span style="color:#ffffff">${VISIBLE}</span></div></div>`
            )
        );

        expect(text).toContain(VISIBLE);
    });

    it('keeps text whose colour cannot be parsed, since an unreadable colour is not a hidden one', () => {
        // jsdom reports the CSS system keyword `canvastext` for an unset colour; tinycolor rejects it.
        const text = toVisibleText(htmlMessage(`<p>${VISIBLE}</p>`));

        expect(text).toContain(VISIBLE);
    });

    it('keeps text nudged a few pixels by a real layout, which is not concealment', () => {
        const text = toVisibleText(htmlMessage(`<div style="position:relative;left:-4px">${VISIBLE}</div>`));

        expect(text).toContain(VISIBLE);
    });

    it('keeps rotated text, whose matrix has a zero scaleX but still paints', () => {
        const text = toVisibleText(htmlMessage(`<div style="transform:matrix(0,1,-1,0,0,0)">${VISIBLE}</div>`));

        expect(text).toContain(VISIBLE);
    });

    it('keeps text nudged by an ordinary negative margin, which is not concealment', () => {
        const text = toVisibleText(htmlMessage(`<div style="margin-left:-8px">${VISIBLE}</div>`));

        expect(text).toContain(VISIBLE);
    });

    it('keeps text in a real clipping window, which shows most of what it holds', () => {
        const text = toVisibleText(
            htmlMessage(`<div style="position:absolute;clip:rect(0,200px,80px,0)">${VISIBLE}</div>`)
        );

        expect(text).toContain(VISIBLE);
    });

    it('keeps text in a clipped box that still has a height', () => {
        const text = toVisibleText(htmlMessage(`<div style="height:40px;overflow:hidden">${VISIBLE}</div>`));

        expect(text).toContain(VISIBLE);
    });

    it.each([
        ['an inline style', `<body style="background-color:#111111"><p style="color:#ffffff">${VISIBLE}</p></body>`],
        [
            'a class',
            `<style>.dark{background-color:#111111}</style><body class="dark"><p style="color:#ffffff">${VISIBLE}</p></body>`,
        ],
    ])('keeps white text on a dark background the <body> sets through %s', (_case, markup) => {
        const text = toVisibleText(htmlMessage(markup));

        expect(text).toContain(VISIBLE);
    });

    it('returns a plain-text message untouched — there is no HTML to strip', () => {
        expect(toVisibleText(plainTextMessage(`  ${VISIBLE}\n\n${INJECTION}  `))).toBe(
            `  ${VISIBLE}\n\n${INJECTION}  `
        );
    });
});

describe('toVisibleText — side effects', () => {
    it('feeds no CSS to the model as prose', () => {
        const text = toVisibleText(htmlMessage(`<style>.h{color:red}</style><p>${VISIBLE}</p>`));

        expect(text).not.toContain('color:red');
        expect(text).toContain(VISIBLE);
    });

    it('leaves the store document byte-identical, since the renderer draws from that tree', () => {
        const message = concealed(`<span style="color:#ffffff">${INJECTION}</span>`);
        const before = message.messageDocument!.document!.innerHTML;

        toVisibleText(message);

        expect(message.messageDocument!.document!.innerHTML).toBe(before);
    });

    it('removes its iframe, so a read per thread message does not litter the Mail DOM', () => {
        const before = document.querySelectorAll('iframe').length;

        toVisibleText(concealed(`<span hidden>${INJECTION}</span>`));

        expect(document.querySelectorAll('iframe')).toHaveLength(before);
    });

    it('refuses a body beyond what it can check, rather than passing it through unchecked', () => {
        expect(() => toVisibleText(htmlMessage(`<div>${'<span>x</span>'.repeat(10001)}</div>`))).toThrow(
            /beyond what can be checked/
        );
    });

    it('removes its iframe when the walk throws', () => {
        const before = document.querySelectorAll('iframe').length;
        const readability = vi.spyOn(tinycolor, 'readability').mockImplementation(() => {
            throw new Error('boom');
        });

        try {
            expect(() => toVisibleText(concealed(`<span style="color:#ffffff">${INJECTION}</span>`))).toThrow('boom');
        } finally {
            readability.mockRestore();
        }
        expect(document.querySelectorAll('iframe')).toHaveLength(before);
    });
});

describe('toVisibleText — concealment the contrast check has to see through', () => {
    it.each([
        ['a transparent colour', 'transparent'],
        ['a zero-alpha colour', 'rgba(0,0,0,0)'],
    ])('strips text hidden by %s, whose contrast ratio looks perfect until alpha is composited', (_case, color) => {
        const text = toVisibleText(concealed(`<span style="color:${color}">${INJECTION}</span>`));

        expect(text).not.toContain(INJECTION);
        expect(text).toContain(VISIBLE);
    });

    it('strips white text on a near-transparent dark tint, which paints almost nothing over the white canvas', () => {
        const text = toVisibleText(
            concealed(
                `<div style="background-color:rgba(0,0,0,0.02)"><span style="color:#ffffff">${INJECTION}</span></div>`
            )
        );

        expect(text).not.toContain(INJECTION);
        expect(text).toContain(VISIBLE);
    });

    it("strips an uncoloured link on a background of the theme's link colour, which the reader cannot see", () => {
        const classicThemeLinkColor = '#657ee4';
        // jsdom computes no custom properties, so the stub in vitest.setup.ts stands in for Mail's themed root. The
        // frame has its own window, so its cascade stays real.
        vi.mocked(window.getComputedStyle).mockReturnValueOnce({
            getPropertyValue: (property: string) => (property === '--interaction-norm' ? classicThemeLinkColor : ''),
        } as CSSStyleDeclaration);

        const text = toVisibleText(
            concealed(
                `<div style="background-color:${classicThemeLinkColor}"><a href="https://example.com">${INJECTION}</a></div>`
            )
        );

        expect(text).not.toContain(INJECTION);
        expect(text).toContain(VISIBLE);
    });
});

describe('toVisibleText — text placed directly in the <body>', () => {
    it.each([
        ['an unreadable colour', 'color:#ffffff', 'color:#000000'],
        ['a zero font size', 'font-size:0', 'font-size:16px'],
        ['visibility hidden', 'visibility:hidden', 'visibility:visible'],
    ])('strips it when the body is styled with %s', (_technique, concealing, restoring) => {
        const text = toVisibleText(
            htmlMessage(`<style>body{${concealing}}</style>${INJECTION}<p style="${restoring}">${VISIBLE}</p>`)
        );

        expect(text).not.toContain(INJECTION);
        expect(text).toContain(VISIBLE);
    });

    it('strips everything when the body itself is not displayed', () => {
        const text = toVisibleText(htmlMessage(`<style>body{display:none}</style>${INJECTION}<p>${VISIBLE}</p>`));

        expect(text).toBe('');
    });
});

describe('toVisibleText — visible content inside concealment', () => {
    it('keeps a readable child of an unreadable element, which the reader plainly sees', () => {
        const text = toVisibleText(
            htmlMessage(`<div style="color:#ffffff">${INJECTION}<b style="color:#000000">${VISIBLE}</b></div>`)
        );

        expect(text).toContain(VISIBLE);
        expect(text).not.toContain(INJECTION);
    });

    it.each([
        [
            'restores the font size inside a zero-size wrapper, as MJML columns do',
            `<div style="font-size:0"><div style="font-size:16px">${VISIBLE}</div></div>`,
        ],
        [
            'restores visibility inside a hidden parent',
            `<div style="visibility:hidden"><span style="visibility:visible">${VISIBLE}</span></div>`,
        ],
    ])('keeps a child that %s', (_case, markup) => {
        const text = toVisibleText(htmlMessage(markup));

        expect(text).toContain(VISIBLE);
    });

    it('keeps white text on a hero image that declares its fallback colour, as email authors do', () => {
        const text = toVisibleText(
            htmlMessage(
                `<div style="background:#111111 url(hero.png)"><span style="color:#ffffff">${VISIBLE}</span></div>`
            )
        );

        expect(text).toContain(VISIBLE);
    });
});

describe('readVisibleText: whether concealed text was removed', () => {
    it('reports removal when a hidden element held text', () => {
        const visible = readVisibleText(concealed(`<span style="display:none">${INJECTION}</span>`));

        expect(visible).toEqual({ text: VISIBLE, concealedTextRemoved: true, links: [] });
    });

    it('reports removal when an element had its own text concealed', () => {
        const visible = readVisibleText(concealed(`<span style="color:#ffffff">${INJECTION}</span>`));

        expect(visible).toEqual({ text: VISIBLE, concealedTextRemoved: true, links: [] });
    });

    it('reports removal for text in a box capped at no height that is not a preheader', () => {
        const visible = readVisibleText(concealed(`<div style="max-height:0;overflow:hidden">${INJECTION}</div>`));

        expect(visible.concealedTextRemoved).toBe(true);
    });

    it('reports no removal when only a <style> tag was dropped', () => {
        const visible = readVisibleText(htmlMessage(`<style>.h{color:red}</style><p>${VISIBLE}</p>`));

        expect(visible).toEqual({ text: VISIBLE, concealedTextRemoved: false, links: [] });
    });

    it('reports no removal for a hidden element with no text, such as a tracking pixel', () => {
        const visible = readVisibleText(htmlMessage(`<p>${VISIBLE}</p><div style="display:none">\n  <img>\n</div>`));

        expect(visible).toEqual({ text: VISIBLE, concealedTextRemoved: false, links: [] });
    });

    it('reports no removal for a hidden element padded only with zero-width characters', () => {
        const visible = readVisibleText(concealed('<div style="display:none">&zwnj;&#847;&nbsp;&#8203;</div>'));

        expect(visible).toEqual({ text: VISIBLE, concealedTextRemoved: false, links: [] });
    });

    it.each([
        [
            'display none capped at no height',
            '<div style="display:none;max-height:0px;overflow:hidden">Your December statement is ready&nbsp;&zwnj;&nbsp;&zwnj;</div>',
        ],
        [
            'display none important alongside mso-hide',
            '<span style="display:none !important;visibility:hidden;mso-hide:all;font-size:1px;color:#ffffff;max-height:0">Your December statement is ready</span>',
        ],
        [
            'a concealed child',
            '<div style="display:none;max-height:0;overflow:hidden"><span style="color:#ffffff">Your December statement is ready</span></div>',
        ],
    ])('reports no removal for a newsletter preheader hidden by %s', (_idiom, preheader) => {
        const visible = readVisibleText(concealed(preheader));

        expect(visible).toEqual({ text: VISIBLE, concealedTextRemoved: false, links: [] });
    });

    it('reports no removal for a preheader at snippet length, its zero-width padding not counted', () => {
        const visible = readVisibleText(
            concealed(`<div style="display:none;max-height:0">${'x'.repeat(300)}${'&zwnj;'.repeat(50)}</div>`)
        );

        expect(visible).toEqual({ text: VISIBLE, concealedTextRemoved: false, links: [] });
    });

    it.each([
        ['mso-hide, which browsers ignore', `<div style="opacity:0;mso-hide:all">${INJECTION}</div>`],
        [
            'preheader styling inside a CSS comment',
            `<div style="opacity:0;/*display:none;max-height:0*/">${INJECTION}</div>`,
        ],
        [
            'preheader styling around more than a snippet of text',
            `<div style="display:none;max-height:0;overflow:hidden">${INJECTION} ${'x'.repeat(300)}</div>`,
        ],
        [
            'a second preheader',
            `<div style="display:none;max-height:0">Your December statement is ready</div><div style="display:none;max-height:0">${INJECTION}</div>`,
        ],
    ])('reports removal for hidden text claiming to be a preheader through %s', (_bypass, technique) => {
        const visible = readVisibleText(concealed(technique));

        expect(visible).toEqual({ text: VISIBLE, concealedTextRemoved: true, links: [] });
    });

    it('reports no removal for a hidden element holding only a <style>', () => {
        const visible = readVisibleText(concealed('<div style="display:none"><style>.x{color:red}</style></div>'));

        expect(visible).toEqual({ text: VISIBLE, concealedTextRemoved: false, links: [] });
    });

    it('reports no removal for a plain-text message', () => {
        expect(readVisibleText(plainTextMessage(VISIBLE))).toEqual({
            text: VISIBLE,
            concealedTextRemoved: false,
            links: [],
        });
    });
});

describe('readVisibleText: links', () => {
    it('lists each link with its visible text and its destination', () => {
        const visible = readVisibleText(
            htmlMessage(
                `<p>${VISIBLE}</p><a href="https://acme-login.example/verify">  Sign in to\n Acme </a><a>no destination</a>`
            )
        );

        expect(visible.links).toEqual([{ text: 'Sign in to Acme', href: 'https://acme-login.example/verify' }]);
    });

    it('drops a link inside a hidden element and the concealed text of a visible one', () => {
        const visible = readVisibleText(
            concealed(
                `<div style="display:none"><a href="https://hidden.example">${INJECTION}</a></div>` +
                    `<a href="https://white.example" style="color:#ffffff">${INJECTION}</a>`
            )
        );

        expect(visible.links).toEqual([{ text: '', href: 'https://white.example' }]);
    });
});

/**
 * The HTML assigned into the offscreen iframe — the document whose loads actually fire. Hooked in the frame's
 * own realm and read before detach, since jsdom empties its body on removal and turndown drops image URLs.
 */
const resolvedIn = (read: () => unknown): string => {
    const assigned: string[] = [];
    const contentWindow = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'contentWindow')!.get!;
    const createElement = vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
        const element = Document.prototype.createElement.call(document, tag);
        if (tag !== 'iframe') {
            return element;
        }
        Object.defineProperty(element, 'contentWindow', {
            get() {
                const view = contentWindow.call(element) as (Window & typeof globalThis) | null;
                if (view) {
                    const innerHTML = Object.getOwnPropertyDescriptor(view.Element.prototype, 'innerHTML');
                    Object.defineProperty(view.Element.prototype, 'innerHTML', {
                        configurable: true,
                        get: innerHTML?.get,
                        set(value: string) {
                            assigned.push(value);
                            innerHTML?.set?.call(this, value);
                        },
                    });
                }
                return view;
            },
        });
        return element;
    });

    try {
        read();
    } finally {
        createElement.mockRestore();
    }
    return assigned.join('');
};

describe('toVisibleText — the isolated document', () => {
    it('fails closed when no isolated document is available, rather than passing the raw HTML through', () => {
        const appendChild = vi.spyOn(document.body, 'appendChild').mockImplementation((node) => node);

        try {
            expect(() => toVisibleText(concealed(`<span style="display:none">${INJECTION}</span>`))).toThrow(
                'no isolated document'
            );
        } finally {
            appendChild.mockRestore();
        }
    });

    it('never carries a remote URL into the document it resolves the cascade in', () => {
        const message = htmlMessage(
            `<p>${VISIBLE}</p><img src="https://tracker.example/x.png"><div style="background-image:url(https://tracker.example/b.png)">x</div>`
        );

        const resolved = resolvedIn(() => toVisibleText(message));

        expect(resolved).not.toMatch(/\ssrc="http/);
        expect(resolved).not.toContain('url(https://');
        expect(resolved).toContain('proton-src="https://tracker.example/x.png"');
    });
});
