// @vitest-environment jsdom

import { fireEvent, render } from '@testing-library/react';

import { Pagination } from './Pagination';

describe('Pagination component', () => {
    const total = 100;
    const limit = 10;

    it('should render and setup Pagination properly', () => {
        const mockOnNext = vi.fn();
        const mockOnPrevious = vi.fn();
        const mockOnSelect = vi.fn();
        const { container, getByTitle } = render(
            <Pagination
                onNext={mockOnNext}
                onPrevious={mockOnPrevious}
                onSelect={mockOnSelect}
                page={1}
                total={total}
                limit={limit}
            />
        );
        const previousButtonNode = container.firstChild.querySelector('.previous-button');
        const pageButtonNode = getByTitle('Open pagination');
        const nextButtonNode = container.firstChild.querySelector('.next-button');

        expect(previousButtonNode).not.toBe(null);
        expect(nextButtonNode).not.toBe(null);

        expect(previousButtonNode.getAttribute('disabled')).not.toBe(null);
        fireEvent.click(previousButtonNode);
        expect(mockOnPrevious).toHaveBeenCalledTimes(0);

        expect(nextButtonNode.getAttribute('disabled')).toBe(null);
        fireEvent.click(nextButtonNode);
        expect(mockOnNext).toHaveBeenCalledTimes(1);

        fireEvent.click(pageButtonNode);
        const options = [].slice.call(document.querySelectorAll('body > .dropdown li'));
        expect(options.length).toBe(Math.ceil(total / limit));
        fireEvent.click(document.querySelector('body > .dropdown li:last-child button'));
        expect(mockOnSelect).toHaveBeenCalledExactlyOnceWith(10);
    });

    it('disables navigation and an already-open page picker while loading', () => {
        const onNext = vi.fn();
        const onPrevious = vi.fn();
        const onSelect = vi.fn();
        const props = { total, limit, page: 2, onNext, onPrevious, onSelect };
        const { getByTitle, getByRole, rerender } = render(<Pagination {...props} />);

        fireEvent.click(getByTitle('Open pagination'));
        const pageOption = getByRole('button', { name: '3', exact: true });

        rerender(<Pagination {...props} disabled />);

        for (const control of [getByTitle('Previous'), getByTitle('Next'), getByTitle('Open pagination'), pageOption]) {
            expect(control).toBeDisabled();
            fireEvent.click(control);
        }
        expect(onNext).not.toHaveBeenCalled();
        expect(onPrevious).not.toHaveBeenCalled();
        expect(onSelect).not.toHaveBeenCalled();

        rerender(<Pagination {...props} />);
        fireEvent.click(getByTitle('Next'));
        expect(onNext).toHaveBeenCalledTimes(1);
    });

    it.each([0, 10])('renders no controls for a total of %i items', (itemCount) => {
        const { container } = render(<Pagination total={itemCount} limit={limit} onSelect={vi.fn()} />);

        expect(container).toBeEmptyDOMElement();
    });

    it('should not render NEXT and PREVIOUS buttons', () => {
        const mockOnSelect = vi.fn();
        const { container } = render(
            <Pagination
                onSelect={mockOnSelect}
                page={1}
                total={total}
                limit={limit}
                hasPrevious={false}
                hasNext={false}
            />
        );
        const previousButtonNode = container.firstChild.querySelector('.previous-button');
        const nextButtonNode = container.firstChild.querySelector('.next-button');

        expect(previousButtonNode).toBe(null);
        expect(nextButtonNode).toBe(null);
    });
});
