import { readFileSync } from 'fs';
import { join } from 'path';

const code = readFileSync(join(import.meta.dirname, 'frame.js'), 'utf8');
const received: any[] = [];
let port: MessagePort;

const settle = () => new Promise((resolve) => setTimeout(resolve, 20));
const draw = async (html: string) => {
    port.postMessage({ type: 'pages', html });
    await settle();
};

const INJECTED = [
    '<style>@font-face { font-family: "Evil"; src: url(https://example.com/font.ttf); } .kept { color: red; }</style>',
    '<meta http-equiv="refresh" content="0;url=https://example.com/">',
    '<link rel="dns-prefetch" href="https://example.com/">',
    '<base href="https://example.com/">',
    '<map name="m"><area href="https://example.com/" shape="default"></map>',
    '<form action="https://example.com/"><button>Send</button></form>',
    '<iframe name="frame"></iframe><object data="https://example.com/"></object><embed src="https://example.com/">',
    '<script>parent.postMessage("ran", "*")</script>',
    '<p onclick="run()" style="background: url(https://example.com/b.png); color: red">Text<!-- a comment --></p>',
    '<img id="tracker" src="https://example.com/i.png"><img name="body" src="data:image/png;base64,AAAA">',
    '<a id="script" href="javascript:run()">Script</a><a id="web" href="https://example.com/" target="_top">Web</a>',
    '<svg><a id="slide" href="https://example.com/"><rect fill="url(#gradient)" filter="url(https://example.com/#f)"/></a>',
    '<use id="far" href="https://example.com/s.svg#x"/><use id="near" href="#near"/><image href="https://example.com/i.png"/></svg>',
    '<font>Kept text</font>',
    '<style>.through { background: var(--x, url(https://example.com/v.png)); }</style>',
    '<div id="through" style="background: var(--x, url(https://example.com/v.png))"></div>',
].join('');

describe('the Word frame', () => {
    beforeAll(async () => {
        const channel = new MessageChannel();
        port = channel.port1;
        port.onmessage = (event) => received.push(event.data);
        // The frame's own script, run as the frame runs it: it is plain JavaScript, served as it is.
        // eslint-disable-next-line @typescript-eslint/no-implied-eval
        new Function(code)();
        window.dispatchEvent(
            new MessageEvent('message', {
                source: window.parent,
                origin: window.location.origin,
                data: { type: 'port' },
                ports: [channel.port2],
            })
        );
        await draw(`<div class="docx-wrapper"><section class="docx">${INJECTED}</section></div>`);
    });
    afterAll(() => port.close());

    it('keeps only what pages are made of', () => {
        const page = document.querySelector('section.docx')!;
        expect(page).not.toBeNull();
        for (const name of ['meta', 'link', 'base', 'area', 'map', 'form', 'button', 'iframe', 'object', 'embed']) {
            expect(document.body.querySelector(name)).toBeNull();
        }
        expect(document.body.querySelector('script')).toBeNull();
        expect(document.body.innerHTML).not.toContain('<!--');
        expect(document.body.textContent).toContain('Kept text');
        expect(document.body.querySelector('font')).toBeNull();
    });

    it('keeps nothing that runs, loads or navigates', () => {
        const paragraph = document.querySelector('p')!;
        expect(paragraph.hasAttribute('onclick')).toBe(false);
        expect(paragraph.getAttribute('style')).not.toContain('example.com');
        expect(paragraph.getAttribute('style')).toContain('red');
        const [tracker, picture] = Array.from(document.querySelectorAll('img'));
        expect(tracker.hasAttribute('src')).toBe(false);
        expect(picture.getAttribute('src')).toBe('data:image/png;base64,AAAA');
        // A named picture would stand for `document.body`.
        expect(picture.hasAttribute('name')).toBe(false);
        expect(document.getElementById('script')!.hasAttribute('href')).toBe(false);
        expect(document.getElementById('web')!.getAttribute('href')).toBe('https://example.com/');
        expect(document.getElementById('web')!.hasAttribute('target')).toBe(false);
        expect(document.getElementById('far')!.hasAttribute('href')).toBe(false);
        expect(document.getElementById('near')!.getAttribute('href')).toBe('#near');
        expect(document.querySelector('svg image')!.hasAttribute('href')).toBe(false);
        const rect = document.querySelector('rect')!;
        expect(rect.getAttribute('fill')).toBe('url(#gradient)');
        expect(rect.hasAttribute('filter')).toBe(false);
        const styles = Array.from(document.querySelectorAll('style'), (style) => style.textContent).join('');
        expect(styles).not.toContain('example.com');
        expect(document.getElementById('through')!.getAttribute('style') ?? '').not.toContain('example.com');
    });

    it('opens no link itself: the app is asked, for links of pages and of slides', async () => {
        for (const id of ['web', 'slide']) {
            const click = new MouseEvent('click', { bubbles: true, cancelable: true });
            document.getElementById(id)!.dispatchEvent(click);
            expect(click.defaultPrevented).toBe(true);
        }
        await settle();
        expect(received.filter(({ type }) => type === 'link')).toEqual([
            { type: 'link', href: 'https://example.com/' },
            { type: 'link', href: 'https://example.com/' },
        ]);
        const click = new MouseEvent('click', { bubbles: true, cancelable: true });
        document.querySelector('p')!.dispatchEvent(click);
        expect(click.defaultPrevented).toBe(true);
    });

    it('drops @property inside a group such as @media too', async () => {
        // happy-dom drops @property as it reads a sheet: a sheet a browser would read stands in for it.
        class CSSPropertyRule {
            type = 0;
            cssText =
                '@property --y { syntax: "<image>"; inherits: true; initial-value: url(https://example.com/p.png); }';
        }
        const createGroup = (rules: object[]) => ({
            type: 4,
            cssRules: rules,
            deleteRule(index: number) {
                this.cssRules.splice(index, 1);
            },
            get cssText(): string {
                return `@media all { ${this.cssRules.map((rule) => (rule as { cssText: string }).cssText).join(' ')} }`;
            },
        });
        class BrowserSheet {
            cssRules = [createGroup([new CSSPropertyRule(), { type: 1, cssText: '.nested { color: red; }' }])];
            replaceSync() {}
            deleteRule(index: number) {
                this.cssRules.splice(index, 1);
            }
        }
        vi.stubGlobal('CSSStyleSheet', BrowserSheet);
        try {
            await draw(
                '<div class="docx-wrapper"><section class="docx"><style>.any {}</style><p>Text</p></section></div>'
            );
        } finally {
            vi.unstubAllGlobals();
        }
        const styles = Array.from(document.querySelectorAll('style'), (style) => style.textContent).join('');
        expect(styles).toContain('.nested { color: red; }');
        expect(styles).not.toContain('example.com');
    });

    it('finds the parts the app can change, and tells which one is picked', async () => {
        await draw(
            '<div class="docx-wrapper"><section class="docx">' +
                '<p id="first">The library opens at nine.</p><p id="second">It closes at six.</p></section></div>'
        );
        port.postMessage({
            type: 'editable',
            parts: [
                { index: 4, text: 'It closes at six.', isEdited: false, hasComment: false },
                { index: 3, text: 'The library opens at nine.', isEdited: true, hasComment: false },
                // Not on the pages, and found nowhere
                { index: 7, text: 'The reading room is quiet.', isEdited: false, hasComment: true },
            ],
            active: 4,
        });
        await settle();
        expect(document.getElementById('first')!.getAttribute('data-part')).toBe('3');
        expect(document.getElementById('second')!.getAttribute('data-part')).toBe('4');
        expect(document.querySelectorAll('[data-part]')).toHaveLength(2);

        received.length = 0;
        document.getElementById('second')!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
        document.querySelector('section')!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
        await settle();
        expect(received.flatMap(({ type, index }) => (type === 'pick' ? [index] : []))).toEqual([4, -1]);
    });

    it('takes no second port, and no messages from elsewhere', async () => {
        const other = new MessageChannel();
        window.dispatchEvent(
            new MessageEvent('message', {
                source: window.parent,
                origin: window.location.origin,
                data: { type: 'port' },
                ports: [other.port2],
            })
        );
        window.dispatchEvent(
            new MessageEvent('message', {
                source: window.parent,
                origin: window.location.origin,
                data: { type: 'pages', html: '<p id="sneaked">Sneaked</p>' },
            })
        );
        other.port1.postMessage({ type: 'pages', html: '<p id="sneaked">Sneaked</p>' });
        await settle();
        expect(document.getElementById('sneaked')).toBeNull();
        other.port1.close();
    });
});
