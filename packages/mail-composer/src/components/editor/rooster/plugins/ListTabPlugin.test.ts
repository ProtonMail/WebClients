// @vitest-environment jsdom -- Rooster needs Range/Selection and iframe behaviour missing in happy-dom
import { EditPlugin } from 'roosterjs-content-model-plugins';
import { EditorAdapter } from 'roosterjs-editor-adapter';

import { editPluginOptions } from '../helpers/initRoosterEditorV9';
import ListTabPlugin from './ListTabPlugin';

describe('ListTabPlugin', () => {
    let element: HTMLDivElement;
    let editor: EditorAdapter;

    beforeEach(() => {
        element = document.createElement('div');
        element.tabIndex = 0;
        document.body.append(element);
        editor = new EditorAdapter(element, { plugins: [new ListTabPlugin(), new EditPlugin(editPluginOptions)] });
    });

    afterEach(() => {
        editor.dispose();
        element.remove();
    });

    const textNode = (text: string) => {
        const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
        while (walker.nextNode()) {
            if (walker.currentNode.textContent === text) {
                return walker.currentNode;
            }
        }
        throw new Error(`No text node "${text}"`);
    };

    const select = (start: Node, startOffset: number, end = start, endOffset = startOffset, isReverted = false) => {
        const range = document.createRange();
        range.setStart(start, startOffset);
        range.setEnd(end, endOffset);
        editor.setDOMSelection({ type: 'range', range, isReverted });
    };

    const pressTab = (shiftKey = false) => {
        const event = new KeyboardEvent('keydown', { key: 'Tab', shiftKey, bubbles: true, cancelable: true });
        element.dispatchEvent(event);
        return event;
    };

    const nestedItems = () => [...element.querySelectorAll('ul ul li')].map((li) => li.textContent);

    it('indents a list item with the caret at its end', () => {
        editor.setContent('<ul><li>Fruit</li><li>Apples</li></ul>');
        select(textNode('Apples'), 'Apples'.length);

        const event = pressTab();

        expect(event.defaultPrevented).toBe(true);
        expect(nestedItems()).toEqual(['Apples']);
        expect(element.textContent).toBe('FruitApples');
    });

    it('indents a list item with the caret in its middle', () => {
        editor.setContent('<ul><li>Fruit</li><li>Apples</li></ul>');
        select(textNode('Apples'), 3);

        pressTab();

        expect(nestedItems()).toEqual(['Apples']);
    });

    it('outdents a nested list item with Shift+Tab and the caret at its end', () => {
        editor.setContent('<ul><li>Fruit</li><ul><li>Apples</li></ul></ul>');
        select(textNode('Apples'), 'Apples'.length);

        pressTab(true);

        expect(nestedItems()).toEqual([]);
        expect([...element.querySelectorAll('li')].map((li) => li.textContent)).toEqual(['Fruit', 'Apples']);
    });

    it('leaves Tab outside a list to the browser', () => {
        editor.setContent('<div>Hello</div>');
        select(textNode('Hello'), 'Hello'.length);

        const event = pressTab();

        expect(event.defaultPrevented).toBe(false);
        expect(element.querySelector('ul')).toBeNull();
        expect(element.textContent).toBe('Hello');
    });

    it('indents every list item of a selection across several of them', () => {
        editor.setContent('<ul><li>Fruit</li><li>Apples</li><li>Pears</li></ul>');
        select(textNode('Apples'), 0, textNode('Pears'), 'Pears'.length);

        const event = pressTab();

        expect(event.defaultPrevented).toBe(true);
        expect(nestedItems()).toEqual(['Apples', 'Pears']);
    });

    it('outdents every list item of a selection across several of them with Shift+Tab', () => {
        editor.setContent('<ul><li>Fruit</li><ul><li>Apples</li><li>Pears</li></ul></ul>');
        select(textNode('Apples'), 0, textNode('Pears'), 'Pears'.length);

        pressTab(true);

        expect(nestedItems()).toEqual([]);
        expect([...element.querySelectorAll('li')].map((li) => li.textContent)).toEqual(['Fruit', 'Apples', 'Pears']);
    });

    it.each([
        ['Tab', false],
        ['Shift+Tab', true],
    ])('leaves %s on several selected paragraphs to the browser', (_, shiftKey) => {
        editor.setContent('<div>Hello</div><div>World</div>');
        select(textNode('Hello'), 0, textNode('World'), 'World'.length);

        const event = pressTab(shiftKey);

        expect(event.defaultPrevented).toBe(false);
        expect(element.innerHTML).toBe('<div>Hello</div><div>World</div>');
    });

    it('indents every selected block when the selection goes from a paragraph into a list item', () => {
        editor.setContent('<ul><li>Fruit</li></ul><div>Hello</div><ul><li>Apples</li></ul>');
        select(textNode('Hello'), 0, textNode('Apples'), 'Apples'.length);

        const event = pressTab();

        expect(event.defaultPrevented).toBe(true);
        expect(element.innerHTML).toBe(
            '<ul><li>Fruit</li></ul><div style="margin-left: 40px;">Hello</div><ul style="margin-left: 40px;"><li>Apples</li></ul>'
        );
    });

    it('indents every selected block when the selection goes back from a paragraph into a list item', () => {
        editor.setContent('<ul><li>Fruit</li><li>Apples</li></ul><div>Hello</div>');
        select(textNode('Apples'), 0, textNode('Hello'), 'Hello'.length, true);

        const event = pressTab();

        expect(event.defaultPrevented).toBe(true);
        expect(nestedItems()).toEqual(['Apples']);
    });

    it('leaves Tab on a selection that goes from a list item into a paragraph to the browser', () => {
        editor.setContent('<ul><li>Fruit</li><li>Apples</li></ul><div>Hello</div>');
        select(textNode('Apples'), 0, textNode('Hello'), 'Hello'.length);

        const event = pressTab();

        expect(event.defaultPrevented).toBe(false);
        expect(element.innerHTML).toBe('<ul><li>Fruit</li><li>Apples</li></ul><div>Hello</div>');
    });
});
