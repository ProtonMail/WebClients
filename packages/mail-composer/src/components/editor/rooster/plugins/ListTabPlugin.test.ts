// @vitest-environment jsdom -- Rooster needs Range/Selection and iframe behaviour missing in happy-dom
import { EditPlugin } from 'roosterjs-content-model-plugins';
import { EditorAdapter } from 'roosterjs-editor-adapter';

import ListTabPlugin from './ListTabPlugin';

describe('ListTabPlugin', () => {
    let element: HTMLDivElement;
    let editor: EditorAdapter;

    beforeEach(() => {
        element = document.createElement('div');
        element.tabIndex = 0;
        document.body.append(element);
        editor = new EditorAdapter(element, { plugins: [new ListTabPlugin(), new EditPlugin()] });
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

    const select = (start: Node, startOffset: number, end = start, endOffset = startOffset) => {
        const range = document.createRange();
        range.setStart(start, startOffset);
        range.setEnd(end, endOffset);
        editor.select(range);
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

    it('leaves Tab outside a list to EditPlugin', () => {
        editor.setContent('<div>Hello</div>');
        select(textNode('Hello'), 'Hello'.length);

        pressTab();

        expect(element.querySelector('ul')).toBeNull();
        expect(element.textContent).toMatch(/^Hello\s{4}$/);
    });

    it('leaves a selection across several list items to EditPlugin, which indents them all', () => {
        editor.setContent('<ul><li>Fruit</li><li>Apples</li><li>Pears</li></ul>');
        select(textNode('Apples'), 0, textNode('Pears'), 'Pears'.length);

        pressTab();

        expect(nestedItems()).toEqual(['Apples', 'Pears']);
    });
});
