import { serializePages } from './pages';

/** A font named so that its name, written unescaped into a style, would end the style and add an element */
const FONT = '</style><meta http-equiv="refresh" content="0;url=https://example.com/">';

describe('serializePages', () => {
    it('writes styles and comments so that strings of the file stay text when read again', () => {
        // As docx-preview builds them: the name in the text of a style, and in a comment
        const container = document.createElement('div');
        const style = document.createElement('style');
        style.textContent = `@font-face { font-family: '${FONT}'; }`;
        container.append(
            document.createComment(`docxjs --><meta http-equiv="refresh" content="0"> font`),
            style,
            document.createElement('section')
        );
        const html = serializePages(container);
        const parsed = new DOMParser().parseFromString(`<!doctype html><body>${html}`, 'text/html');
        expect(parsed.querySelector('meta')).toBeNull();
        expect(parsed.body.children).toHaveLength(2);
        // CSS reads `<\/` as `</`: the font keeps its name.
        expect(parsed.querySelector('style')?.textContent).toContain('<\\/style><meta http-equiv=');
    });
});
