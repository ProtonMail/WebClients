import type { ReactElement } from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';

import { splitWords } from '../lib/words';
import { Words } from './Words';

const TEXT = Array.from({ length: 80 }, (_, index) => `word${index}`).join(' ');

const render = (element: ReactElement) => {
    const container = document.createElement('div');
    const root = createRoot(container);
    const rerender = (next: ReactElement) => act(() => root.render(next));
    rerender(element);
    return { container, rerender };
};

const getWords = (container: HTMLElement) => Array.from(container.querySelectorAll('.translate-word'));

describe('Words', () => {
    beforeAll(() => {
        vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    });
    afterAll(() => {
        vi.unstubAllGlobals();
    });

    it('shows the text with each word as its own element', () => {
        const { container } = render(<Words text={'One, two.\nThree'} language="en" />);

        expect(container.textContent).toBe('One, two.\nThree');
        expect(getWords(container).map((word) => word.textContent)).toEqual(['One', 'two', 'Three']);
    });

    it('shows a text that grows as the whole of it would be shown, and keeps the words it has', () => {
        const { container, rerender } = render(<Words text="" language="en" isWriting />);
        let before: Element[] = [];

        for (let length = 1; length <= TEXT.length; length += 3) {
            const text = TEXT.slice(0, length);
            rerender(<Words text={text} language="en" isWriting />);

            const words = getWords(container);
            expect(container.textContent).toBe(text);
            expect(words.map((word) => word.textContent)).toEqual(
                splitWords(text, 'en')
                    .filter((token) => token.isWord)
                    .map((token) => token.text)
            );
            expect(before.every((word, index) => words[index] === word)).toBe(true);
            before = words;
        }
    });

    it('fades in the words that appear while the text is written, and no others', () => {
        const { container, rerender } = render(<Words text="Already here" language="en" isWriting />);
        rerender(<Words text="Already here and" language="en" isWriting />);
        rerender(<Words text="Already here and more" language="en" />);

        expect(getWords(container).map((word) => word.classList.contains('translate-word--new'))).toEqual([
            // There from the start, while it was written
            true,
            true,
            // Written after
            true,
            // Came once the writing was over
            false,
        ]);
    });

    it('shows another text in place of the one before', () => {
        const { container, rerender } = render(<Words text={TEXT} language="en" />);
        rerender(<Words text="Something else entirely" language="en" />);
        expect(container.textContent).toBe('Something else entirely');

        rerender(<Words text="Something else" language="en" />);
        expect(container.textContent).toBe('Something else');
        expect(getWords(container)).toHaveLength(2);
    });
});
