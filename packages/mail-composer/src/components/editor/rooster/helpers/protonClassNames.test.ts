// @vitest-environment jsdom -- Rooster needs Range/Selection and iframe behaviour missing in happy-dom
import { toggleBold } from 'roosterjs-content-model-api';
import { formatContainerProcessor } from 'roosterjs-content-model-dom';
import { EditorAdapter } from 'roosterjs-editor-adapter';

import { getProtonClassNamesDomToModelOption, protonClassNamesModelToDomOption } from './protonClassNames';

const SIGNATURE =
    '<div class="protonmail_signature_block"><div class="protonmail_signature_block-user">Signature</div><div class="protonmail_signature_block-proton protonmail_signature_block-empty"></div></div>';
const QUOTE = '<div class="protonmail_quote"><blockquote class="protonmail_quote">Quote</blockquote></div>';
const IMAGE = '<img class="proton-embedded" src="https://example.test/a.png">';

describe('protonClassNames', () => {
    let element: HTMLDivElement;
    let editor: EditorAdapter;

    const createEditor = (initialContent: string, keepClassNames = true) => {
        editor = new EditorAdapter(element, {
            initialContent,
            ...(keepClassNames && {
                defaultDomToModelOptions: getProtonClassNamesDomToModelOption(formatContainerProcessor),
                defaultModelToDomOptions: protonClassNamesModelToDomOption,
            }),
        });
        editor.focus();
    };

    const getClassNames = () =>
        Array.from(element.querySelectorAll('[class]')).map((child) => child.getAttribute('class'));

    const EXPECTED_CLASS_NAMES = [
        'protonmail_signature_block',
        'protonmail_signature_block-user',
        'protonmail_signature_block-proton protonmail_signature_block-empty',
        'protonmail_quote',
        'protonmail_quote',
        'proton-embedded',
    ];

    beforeEach(() => {
        element = document.createElement('div');
        element.tabIndex = 0;
        document.body.append(element);
    });

    afterEach(() => {
        editor.dispose();
        element.remove();
    });

    it('should be needed, as roosterjs 9 drops the classes otherwise', () => {
        createEditor(`<div>Text</div>${SIGNATURE}${QUOTE}<div>${IMAGE}</div>`, false);
        editor.formatContentModel(() => true);

        expect(element.querySelector('.protonmail_signature_block, .proton-embedded')).toBeNull();
    });

    it('should keep the signature, quote and embedded image classes when the content is rewritten', () => {
        createEditor(`<div>Text</div>${SIGNATURE}${QUOTE}<div>${IMAGE}</div>`);
        editor.formatContentModel(() => true);

        expect(getClassNames()).toEqual(EXPECTED_CLASS_NAMES);
        expect(element.querySelector('.protonmail_signature_block > .protonmail_signature_block-user')).not.toBeNull();
    });

    it('should keep them through formatting the whole content', () => {
        createEditor(`<div>Text</div>${SIGNATURE}${QUOTE}<div>${IMAGE}</div>`);
        const range = document.createRange();
        range.selectNodeContents(element);
        editor.select(range);

        toggleBold(editor);

        expect(element.querySelector('b, [style*="font-weight"]')).not.toBeNull();
        expect(getClassNames()).toEqual(EXPECTED_CLASS_NAMES);
    });

    describe('original classes and mso styles', () => {
        const NEWSLETTER = [
            '<div class="wrapper" style="background-color: red; mso-line-height-rule: exactly">',
            '<table class="layout" style="mso-table-lspace: 0pt"><tbody><tr>',
            '<td class="header" style="padding: 10px; mso-padding-alt: 10px">',
            '<h1 class="title" style="mso-ansi-font-size: 24px">Title</h1>',
            '<p>Text <a class="button" href="https://example.test" style="mso-hide: all">Link</a></p>',
            '</td></tr></tbody></table></div>',
        ].join('');

        const selectAll = () => {
            const range = document.createRange();
            range.selectNodeContents(element);
            editor.select(range);
        };

        it('should be needed, as roosterjs 9 drops them otherwise', () => {
            createEditor(NEWSLETTER, false);
            editor.formatContentModel(() => true);

            expect(element.querySelector('.wrapper, .layout, .header, .title')).toBeNull();
            expect(element.innerHTML).not.toContain('mso-');
        });

        it('should keep them on containers, tables, cells, headings and links when the content is formatted', () => {
            createEditor(NEWSLETTER);
            selectAll();
            toggleBold(editor);

            expect(element.querySelector('b, [style*="font-weight"]')).not.toBeNull();
            expect(element.querySelector('div.wrapper')?.getAttribute('style')).toContain(
                'mso-line-height-rule: exactly'
            );
            expect(element.querySelector('table.layout')?.getAttribute('style')).toContain('mso-table-lspace: 0pt');
            expect(element.querySelector('td.header')?.getAttribute('style')).toContain('mso-padding-alt: 10px');
            expect(element.querySelector('h1.title')?.getAttribute('style')).toContain('mso-ansi-font-size: 24px');
            expect(element.querySelector('a.button')?.getAttribute('style')).toContain('mso-hide: all');
        });

        it('should not copy them to the blocks inside or to the text around a link', () => {
            createEditor(NEWSLETTER);
            selectAll();
            toggleBold(editor);

            expect(element.querySelectorAll('.wrapper')).toHaveLength(1);
            expect(element.querySelectorAll('.header')).toHaveLength(1);
            expect(element.querySelectorAll('.button')).toHaveLength(1);
            expect(element.querySelectorAll('[style*="mso-hide"]')).toHaveLength(1);
        });
    });

    describe('remote images', () => {
        const PROXY_URL = 'https://mail.proton.me/api/core/v4/images?Url=https%3A%2F%2Fexample.test%2Fa.png';
        const REMOTE_IMAGE = `<img src="${PROXY_URL}" proton-src="https://example.test/a.png" alt="Logo">`;

        const selectImage = () => {
            editor.setDOMSelection({ type: 'image', image: element.querySelector('img')! });
        };

        it('should be needed, as roosterjs 9 drops proton-src otherwise', () => {
            createEditor(`<div>Text ${REMOTE_IMAGE}</div>`, false);

            expect(element.querySelector('img')?.hasAttribute('proton-src')).toBe(false);
        });

        it('should keep the original URL when the image is selected and rendered again', () => {
            createEditor(`<div>Text ${REMOTE_IMAGE}</div>`);
            selectImage();
            editor.formatContentModel(() => true);

            const image = element.querySelector('img')!;
            expect(image.getAttribute('proton-src')).toBe('https://example.test/a.png');
            expect(image.getAttribute('src')).toBe(PROXY_URL);
            expect(image.getAttribute('alt')).toBe('Logo');
        });

        it('should keep the original URL when an inserted image is rendered again', () => {
            createEditor('<div>Text</div>');
            element.insertAdjacentHTML('beforeend', `<div>${REMOTE_IMAGE}</div>`);
            selectImage();
            editor.formatContentModel(() => true);

            expect(element.querySelector('img')?.getAttribute('proton-src')).toBe('https://example.test/a.png');
        });
    });
});
