// @vitest-environment jsdom -- Rooster needs Range/Selection and iframe behaviour missing in happy-dom
import { Editor } from 'roosterjs';
import { EditorAdapter } from 'roosterjs-editor-adapter';
import type { IEditor } from 'roosterjs-editor-types';

import { DIRECTION } from '@proton/shared/lib/mail/mailSettings';

import { loadRoosterV8FormatApi, loadRoosterV9FormatApi } from './roosterFormatApi';

describe.each([
    {
        version: 'roosterjs 8',
        createEditor: (element: HTMLDivElement) => new Editor(element),
        load: loadRoosterV8FormatApi,
    },
    {
        version: 'roosterjs 9',
        createEditor: (element: HTMLDivElement) => new EditorAdapter(element),
        load: loadRoosterV9FormatApi,
    },
])('roosterFormatApi with $version', ({ createEditor, load }) => {
    let element: HTMLDivElement;
    let editor: IEditor;

    beforeEach(() => {
        element = document.createElement('div');
        element.tabIndex = 0;
        document.body.append(element);
        editor = createEditor(element);
    });

    afterEach(() => {
        editor.dispose();
        element.remove();
    });

    const selectStartOf = (node: Node) => {
        const range = document.createRange();
        range.setStart(node, 0);
        editor.select(range);
    };

    it('sets the direction of the first line when nothing is selected', async () => {
        const api = await load();
        editor.setContent('<div><br></div><div><br></div><div class="protonmail_signature_block">Signature</div>');

        api.setDirection(editor, DIRECTION.RIGHT_TO_LEFT);

        const [firstLine] = element.querySelectorAll('div');
        expect(getComputedStyle(firstLine).direction).toBe('rtl');
    });

    it('keeps the previous quote when quoting and then unquoting the next paragraph', async () => {
        // roosterjs 9 merges quotes with the same format, so both quotes must come from the toolbar
        const api = await load();
        editor.setContent('<div>Stays quoted</div><div>Gets unquoted</div>');
        const selectParagraph = (text: string) =>
            selectStartOf([...element.querySelectorAll('div')].find((div) => div.textContent === text)!.firstChild!);

        selectParagraph('Stays quoted');
        api.toggleBlockQuote(editor);
        selectParagraph('Gets unquoted');
        api.toggleBlockQuote(editor);
        selectParagraph('Gets unquoted');
        api.toggleBlockQuote(editor);

        const quotes = [...element.querySelectorAll('blockquote')].map((quote) => quote.textContent);
        expect(quotes).toEqual(['Stays quoted']);
        expect(element.textContent).toBe('Stays quotedGets unquoted');
    });

    it('quotes an unquoted paragraph', async () => {
        const api = await load();
        editor.setContent('<div>Plain</div>');
        selectStartOf(element.querySelector('div')!.firstChild!);

        api.toggleBlockQuote(editor);

        expect(element.querySelector('blockquote')?.textContent).toBe('Plain');
    });

    describe('createLink with the caret inside a link', () => {
        const caretInLink = (offset: number) => {
            editor.setContent('<div>hello <a href="https://proton.me">world</a></div>');
            const range = document.createRange();
            range.setStart(element.querySelector('a')!.firstChild!, offset);
            editor.select(range);
        };
        const links = () => [...element.querySelectorAll('a')].map((a) => [a.textContent, a.getAttribute('href')]);

        it('changes the URL of the whole link', async () => {
            const api = await load();
            caretInLink(2);

            api.createLink(editor, 'https://proton.me/mail', undefined, 'world');

            expect(links()).toEqual([['world', 'https://proton.me/mail']]);
            expect(element.textContent).toBe('hello world');
        });

        it('replaces the text of the whole link when the text to display changes', async () => {
            const api = await load();
            caretInLink(2);

            api.createLink(editor, 'https://proton.me/mail', undefined, 'Proton Mail');

            expect(links()).toEqual([['Proton Mail', 'https://proton.me/mail']]);
            expect(element.textContent).toBe('hello Proton Mail');
        });
    });
});

describe('roosterFormatApi with roosterjs 9', () => {
    it('unquotes the selected paragraph of a quote and keeps the paragraphs around it quoted', async () => {
        const element = document.createElement('div');
        document.body.append(element);
        const editor = new EditorAdapter(element);
        const api = await loadRoosterV9FormatApi();
        editor.setContent('<blockquote><div>First</div><div>Middle</div><div>Last</div></blockquote>');
        const range = document.createRange();
        range.setStart(element.querySelectorAll('blockquote > div')[1].firstChild!, 0);
        editor.select(range);

        api.toggleBlockQuote(editor);

        const quotes = [...element.querySelectorAll('blockquote')].map((quote) => quote.textContent);
        expect(quotes).toEqual(['First', 'Last']);
        expect(element.textContent).toBe('FirstMiddleLast');
        editor.dispose();
        element.remove();
    });

    it('keeps the selection after a background color, so the next format applies to the same word', async () => {
        const element = document.createElement('div');
        document.body.append(element);
        const editor = new EditorAdapter(element);
        const api = await loadRoosterV9FormatApi();
        editor.setContent('<div>Only this word is styled</div>');
        const text = element.querySelector('div')!.firstChild!;
        const range = document.createRange();
        range.setStart(text, 'Only this '.length);
        range.setEnd(text, 'Only this word'.length);
        editor.select(range);

        api.setBackgroundColor(editor, '#FDF84E');
        api.setFontName(editor, 'Georgia');

        const georgia = [...element.querySelectorAll<HTMLElement>('span')].filter(
            (span) => span.style.fontFamily === 'Georgia'
        );
        expect(georgia.map((span) => span.textContent)).toEqual(['word']);
        expect(georgia[0].style.backgroundColor).toBe('rgb(253, 248, 78)');
        editor.dispose();
        element.remove();
    });

    describe('clearFormat on a line whose color roosterjs 9 moved up to the paragraph', () => {
        let element: HTMLDivElement;
        let editor: EditorAdapter;

        const selectText = (start = 0, end = 'colour test'.length) => {
            const text = document.createTreeWalker(element, NodeFilter.SHOW_TEXT).nextNode()!;
            const range = document.createRange();
            range.setStart(text, start);
            range.setEnd(text, end);
            editor.select(range);
        };
        const redTexts = () =>
            [...element.querySelectorAll<HTMLElement>('[style*="color"]')]
                .filter((node) => node.style.color === 'rgb(237, 65, 57)')
                .map((node) => node.textContent);

        beforeEach(async () => {
            element = document.createElement('div');
            document.body.append(element);
            editor = new EditorAdapter(element);
            const api = await loadRoosterV9FormatApi();
            editor.setContent('<div>colour test</div>');
            selectText();
            api.setTextColor(editor, '#ED4139');
            // A clear with only the caret in the line normalizes the paragraph, which moves the color up to it
            selectText('colour test'.length);
            api.clearFormat(editor);
        });

        afterEach(() => {
            editor.dispose();
            element.remove();
        });

        it('removes the color from the selected line', async () => {
            const api = await loadRoosterV9FormatApi();
            selectText();

            api.clearFormat(editor);

            expect(redTexts()).toEqual([]);
            expect(element.textContent).toBe('colour test');
        });

        it('keeps the color of the text outside the selection', async () => {
            const api = await loadRoosterV9FormatApi();
            selectText('colour '.length);

            api.clearFormat(editor);

            expect(redTexts()).toEqual(['colour ']);
        });

        it('brings the color back with one undo', async () => {
            const api = await loadRoosterV9FormatApi();
            selectText();
            api.clearFormat(editor);

            editor.undo();

            expect(redTexts()).toEqual(['colour test']);
        });
    });
});
