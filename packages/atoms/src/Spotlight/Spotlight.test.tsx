import { createRef } from 'react';

import { act, fireEvent, render, screen } from '@testing-library/react';

import { Spotlight } from './Spotlight';

describe('Spotlight', () => {
    it('keeps the original child and ref when hidden', () => {
        const childRef = createRef<HTMLButtonElement>();
        const onDisplayed = vi.fn();

        render(
            <Spotlight show={false} content="Callout" onDisplayed={onDisplayed}>
                <button ref={childRef}>Target</button>
            </Spotlight>
        );

        expect(childRef.current).toBe(screen.getByRole('button', { name: 'Target' }));
        expect(childRef.current).not.toHaveAttribute('aria-describedby');
        expect(screen.queryByText('Callout')).not.toBeInTheDocument();
        expect(onDisplayed).not.toHaveBeenCalled();
    });

    it('preserves anchor focus on display and removes the callout after its exit animation', async () => {
        const onDisplayed = vi.fn();
        const onClose = vi.fn();
        const { rerender, container } = render(
            <Spotlight show={false} content="Callout" onDisplayed={onDisplayed} onClose={onClose}>
                <button>Target</button>
            </Spotlight>
        );

        const target = screen.getByRole('button', { name: 'Target' });
        target.focus();

        rerender(
            <Spotlight show content="Callout" onDisplayed={onDisplayed} onClose={onClose}>
                <button>Target</button>
            </Spotlight>
        );

        const callout = document.getElementById(target.getAttribute('aria-describedby') ?? '');
        expect(callout).toContainElement(screen.getByText('Callout'));
        expect(container).not.toContainElement(callout);
        expect(target).toHaveFocus();
        expect(onDisplayed).toHaveBeenCalledTimes(1);

        fireEvent.click(screen.getByRole('button', { name: 'Close' }));
        expect(onClose).toHaveBeenCalledTimes(1);
        expect(callout).toHaveClass('is-spotlight-out');

        await act(async () => {
            fireEvent(
                callout!,
                new AnimationEvent('animationend', { animationName: 'anime-spotlight-out', bubbles: true })
            );
        });

        expect(screen.queryByText('Callout')).not.toBeInTheDocument();
        expect(target).not.toHaveAttribute('aria-describedby');
    });

    it('shows its illustration and footer without a dismissal button when requested', () => {
        render(
            <Spotlight show type="discover" content="Callout" footer="More details" hasClose={false}>
                <button>Target</button>
            </Spotlight>
        );

        expect(screen.getByTestId('spotlight-inner').querySelector('img')).toHaveAttribute('alt', '');
        expect(screen.getByTestId('spotlight-footer')).toHaveTextContent('More details');
        expect(screen.queryByRole('button', { name: 'Close' })).not.toBeInTheDocument();
    });
});
