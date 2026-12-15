import { act, render, screen } from '@testing-library/react';

import { useMessageHeightMetrics } from './useMessageHeightMetrics';

type ReportResize = (entries: Pick<ResizeObserverEntry, 'target' | 'contentRect'>[]) => void;

/** Expose the derived metrics while using the same sample and column structure as the transcript. */
function HeightSample() {
    const { layout, sampleRef } = useMessageHeightMetrics(true);
    return (
        <div>
            <span ref={sampleRef} data-testid="sample">
                0
            </span>
            <output>{layout && `${layout.metrics.charactersPerLine} × ${layout.metrics.lineHeight}`}</output>
        </div>
    );
}

it('reads layout once on opening and publishes only the settled dimensions during a resize', () => {
    vi.useFakeTimers();
    let onResize: ReportResize | undefined;
    const observer = { observe: vi.fn(), disconnect: vi.fn(), unobserve: vi.fn() };
    vi.stubGlobal(
        'ResizeObserver',
        class {
            constructor(callback: ReportResize) {
                onResize = callback;
            }
            observe = observer.observe;
            disconnect = observer.disconnect;
            unobserve = observer.unobserve;
        }
    );
    const readSample = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 8, 20));
    const readColumn = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(576);

    try {
        const view = render(<HeightSample />);
        const sample = screen.getByTestId('sample');
        expect(screen.getByRole('status')).toHaveTextContent('72 × 20');

        act(() => {
            onResize?.([{ target: sample.parentElement!, contentRect: new DOMRect(0, 0, 400, 0) }]);
            vi.advanceTimersByTime(50);
            onResize?.([
                { target: sample.parentElement!, contentRect: new DOMRect(0, 0, 360, 0) },
                { target: sample, contentRect: new DOMRect(0, 0, 10, 24) },
            ]);
            vi.advanceTimersByTime(50);
        });
        expect(screen.getByRole('status')).toHaveTextContent('72 × 20');

        act(() => {
            vi.advanceTimersByTime(50);
        });
        expect(screen.getByRole('status')).toHaveTextContent('36 × 24');
        expect(readSample).toHaveBeenCalledTimes(1);
        expect(readColumn).toHaveBeenCalledTimes(1);
        view.unmount();
        expect(observer.disconnect).toHaveBeenCalledTimes(1);
    } finally {
        readSample.mockRestore();
        readColumn.mockRestore();
        vi.unstubAllGlobals();
        vi.useRealTimers();
    }
});
