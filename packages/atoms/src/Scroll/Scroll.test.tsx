import { act, render, screen } from '@testing-library/react';

import { Scroll } from './Scroll';

/** Gives every element these scroll and client sizes, as jsdom has no layout. */
const setSizes = ({ scroll, client }: { scroll: number; client: number }) => {
    for (const [property, value] of Object.entries({
        scrollHeight: scroll,
        scrollWidth: scroll,
        clientHeight: client,
        clientWidth: client,
    })) {
        Object.defineProperty(HTMLElement.prototype, property, { configurable: true, value });
    }
    // tabbable ignores elements without client rects, which is every element in jsdom
    Object.defineProperty(HTMLElement.prototype, 'getClientRects', {
        configurable: true,
        value(this: HTMLElement) {
            return this.closest('[style*="display: none"]') ? [] : [{}];
        },
    });
};

let notifyResize: () => void;

beforeEach(() => {
    vi.stubGlobal(
        'ResizeObserver',
        class {
            constructor(callback: () => void) {
                notifyResize = callback;
            }
            observe() {}
            disconnect() {}
        }
    );
});

afterEach(() => {
    vi.unstubAllGlobals();
    for (const property of ['scrollHeight', 'scrollWidth', 'clientHeight', 'clientWidth', 'getClientRects']) {
        delete (HTMLElement.prototype as any)[property];
    }
});

const getScrollable = (container: HTMLElement) => container.querySelector('.scroll-inner') as HTMLElement;

describe('<Scroll />', () => {
    it.each([false, true])('is focusable while its content overflows (horizontal: %s)', (horizontal) => {
        setSizes({ scroll: 500, client: 100 });
        const { container } = render(<Scroll horizontal={horizontal}>Content</Scroll>);

        act(() => notifyResize());

        expect(getScrollable(container)).toHaveAttribute('tabindex', '0');
    });

    it('is not focusable when its content fits', () => {
        setSizes({ scroll: 100, client: 100 });
        const { container } = render(<Scroll>Content</Scroll>);

        act(() => notifyResize());

        expect(getScrollable(container)).not.toHaveAttribute('tabindex');
    });

    it.each([
        ['a link', <a href="/somewhere">Read more about invoices</a>],
        ['a button', <button type="button">Button</button>],
        ['an input', <input aria-label="Name" />],
    ])('is not focusable when its overflowing content has %s', (_, focusable) => {
        setSizes({ scroll: 500, client: 100 });
        const { container } = render(<Scroll>{focusable}</Scroll>);

        act(() => notifyResize());

        expect(getScrollable(container)).not.toHaveAttribute('tabindex');
    });

    it('is focusable when its overflowing content only has disabled or unreachable elements', () => {
        setSizes({ scroll: 500, client: 100 });
        const { container } = render(
            <Scroll>
                <button type="button" disabled>
                    Disabled
                </button>
                <div tabIndex={-1}>Programmatic focus only</div>
            </Scroll>
        );

        act(() => notifyResize());

        expect(getScrollable(container)).toHaveAttribute('tabindex', '0');
    });

    it('is focusable when its overflowing content only has hidden elements', () => {
        setSizes({ scroll: 500, client: 100 });
        const { container } = render(
            <Scroll>
                <input type="hidden" name="token" />
                <a href="/somewhere" style={{ display: 'none' }}>
                    Hidden link
                </a>
            </Scroll>
        );

        act(() => notifyResize());

        expect(getScrollable(container)).toHaveAttribute('tabindex', '0');
    });

    it('stops being focusable when its content no longer overflows', () => {
        setSizes({ scroll: 500, client: 100 });
        const { container } = render(<Scroll>Content</Scroll>);
        act(() => notifyResize());

        setSizes({ scroll: 100, client: 100 });
        act(() => notifyResize());

        expect(getScrollable(container)).not.toHaveAttribute('tabindex');
    });

    it('is a named region when given a label', () => {
        render(<Scroll scrollLabel="Invoices">Content</Scroll>);

        expect(screen.getByRole('region', { name: 'Invoices' })).toHaveClass('scroll-inner');
    });

    it('is not a region without a label', () => {
        render(<Scroll>Content</Scroll>);

        expect(screen.queryByRole('region')).not.toBeInTheDocument();
    });

    it('is a named group while it is focusable without a label, so it is not read out', () => {
        setSizes({ scroll: 500, client: 100 });
        const { container } = render(<Scroll>Content</Scroll>);

        act(() => notifyResize());

        expect(screen.getByRole('group', { name: 'Scrollable content' })).toBe(getScrollable(container));
        expect(screen.queryByRole('region')).not.toBeInTheDocument();
    });

    it('has no role without a label when its content fits', () => {
        setSizes({ scroll: 100, client: 100 });
        render(<Scroll>Content</Scroll>);

        act(() => notifyResize());

        expect(screen.queryByRole('group')).not.toBeInTheDocument();
    });
});
