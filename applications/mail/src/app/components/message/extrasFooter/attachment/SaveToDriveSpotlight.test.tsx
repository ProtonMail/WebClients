import { useRef } from 'react';

import { act, fireEvent, render, screen } from '@testing-library/react';

import SaveToDriveSpotlight from './SaveToDriveSpotlight';
import { useSaveToDriveSpotlight } from './useSaveToDriveSpotlight';

vi.mock('./useSaveToDriveSpotlight', () => ({ useSaveToDriveSpotlight: vi.fn() }));
const mockedUseSaveToDriveSpotlight = vi.mocked(useSaveToDriveSpotlight);
const mockOnDisplayed = vi.fn();
const mockOnClose = vi.fn();
const mockSpotlight = (shouldShowSpotlight: boolean) => {
    mockedUseSaveToDriveSpotlight.mockReturnValue({
        shouldShowSpotlight,
        onDisplayed: mockOnDisplayed,
        onClose: mockOnClose,
    });
};

type IOCallback = (entries: Partial<IntersectionObserverEntry>[], observer: IntersectionObserver) => void;

let observerCallback: IOCallback | undefined;
let observerOptions: IntersectionObserverInit | undefined;
let observedElement: Element | undefined;

const triggerObserver = (entry: Partial<IntersectionObserverEntry>) => {
    act(() => {
        observerCallback?.([entry], {} as IntersectionObserver);
    });
};

interface HarnessProps {
    isBodyReady?: boolean;
    isDismissed?: boolean;
    onShownChange?: (isShown: boolean) => void;
}

const Harness = ({ isBodyReady = true, isDismissed = false, onShownChange = vi.fn() }: HarnessProps) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const driveButtonRef = useRef<HTMLButtonElement>(null);

    return (
        <div ref={containerRef} data-testid="attachment-container">
            <SaveToDriveSpotlight
                containerRef={containerRef}
                anchorRef={driveButtonRef}
                isBodyReady={isBodyReady}
                isDismissed={isDismissed}
                onShownChange={onShownChange}
            >
                <button type="button" ref={driveButtonRef}>
                    Drive
                </button>
                <button type="button">Download</button>
            </SaveToDriveSpotlight>
        </div>
    );
};

const getLastHookProps = () => {
    return mockedUseSaveToDriveSpotlight.mock.lastCall?.[0];
};

describe('SaveToDriveSpotlight', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        observerCallback = undefined;
        observerOptions = undefined;
        observedElement = undefined;
        Object.defineProperty(window, 'IntersectionObserver', {
            writable: true,
            configurable: true,
            value: vi.fn().mockImplementation(function (callback: IOCallback, options: IntersectionObserverInit) {
                observerCallback = callback;
                observerOptions = options;
                return {
                    observe: vi.fn((element: Element) => {
                        observedElement = element;
                    }),
                    unobserve: vi.fn(),
                    disconnect: vi.fn(),
                };
            }),
        });
        mockSpotlight(false);
    });

    it('tells the hook whether the attachment is in view, counting any part of it, each time that changes', () => {
        render(<Harness />);
        expect(observedElement).toBe(screen.getByTestId('attachment-container'));
        expect(observerOptions?.threshold).toBe(0);
        expect(getLastHookProps()?.isInView).toBe(false);

        triggerObserver({ isIntersecting: true });
        expect(getLastHookProps()?.isInView).toBe(true);

        triggerObserver({ isIntersecting: false });
        expect(getLastHookProps()?.isInView).toBe(false);

        triggerObserver({ isIntersecting: true });
        expect(getLastHookProps()?.isInView).toBe(true);
    });

    it('passes the body-ready and dismissed props on to the hook', () => {
        render(<Harness isBodyReady={false} isDismissed />);

        expect(getLastHookProps()).toEqual(expect.objectContaining({ isBodyReady: false, isDismissed: true }));
    });

    it('shows the title and the inline logo named Save to Proton Drive', () => {
        mockSpotlight(true);
        render(<Harness />);

        expect(screen.getByText('New: save attachments to Proton Drive')).toBeInTheDocument();
        expect(screen.getByRole('img', { name: 'Save to Proton Drive' })).toBeInTheDocument();
    });

    it('tells the attachment whether it shows', () => {
        const onShownChange = vi.fn();
        const { rerender } = render(<Harness onShownChange={onShownChange} />);
        expect(onShownChange).toHaveBeenLastCalledWith(false);

        mockSpotlight(true);
        rerender(<Harness onShownChange={onShownChange} />);
        expect(onShownChange).toHaveBeenLastCalledWith(true);

        mockSpotlight(false);
        rerender(<Harness onShownChange={onShownChange} />);
        expect(onShownChange).toHaveBeenLastCalledWith(false);
    });

    it('reports the spotlight as displayed', () => {
        mockSpotlight(true);
        render(<Harness />);

        expect(mockOnDisplayed).toHaveBeenCalledTimes(1);
    });

    it('closes from its close button', () => {
        mockSpotlight(true);
        render(<Harness />);

        fireEvent.click(screen.getByTestId('spotlight-inner-close-button'));

        expect(mockOnClose).toHaveBeenCalledTimes(1);
    });
});
