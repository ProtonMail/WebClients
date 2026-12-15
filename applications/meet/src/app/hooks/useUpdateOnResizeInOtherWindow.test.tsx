import { useState } from 'react';

import { act, render } from '@testing-library/react';

import { usePopper } from '@proton/atoms/Popper/usePopper';
import useCombinedRefs from '@proton/hooks/useCombinedRefs';

import { useUpdateOnResizeInOtherWindow } from './useUpdateOnResizeInOtherWindow';

const Popover = ({ floatingWidth }: { floatingWidth: string }) => {
    const [referenceElement, setReferenceElement] = useState<HTMLDivElement | null>(null);
    const [floatingElement, setFloatingElement] = useState<HTMLDivElement | null>(null);
    const { floating, position, update } = usePopper({
        isOpen: true,
        originalPlacement: 'top-end',
        offset: 0,
        reference: { mode: 'element', value: referenceElement },
    });
    useUpdateOnResizeInOtherWindow({ floatingElement, referenceElement, update });
    const setFloatingRef = useCombinedRefs<HTMLDivElement>(floating, setFloatingElement);

    return (
        <div>
            <div ref={setReferenceElement} style={{ top: '10px', left: '10px', width: '10px', height: '10px' }} />
            <div
                ref={setFloatingRef}
                data-testid="floating"
                style={{ ...position, width: floatingWidth, height: '1px' }}
            />
        </div>
    );
};

describe('useUpdateOnResizeInOtherWindow', () => {
    it('repositions a popover that resizes in another window, such as a picture-in-picture one', async () => {
        const otherWindow = window.open('', '_blank') as Window & typeof globalThis;
        Object.defineProperties(otherWindow.HTMLElement.prototype, {
            getBoundingClientRect: {
                value: function (this: HTMLElement) {
                    return {
                        width: parseFloat(this.style.width) || 0,
                        height: parseFloat(this.style.height) || 0,
                        top: parseFloat(this.style.top) || 0,
                        left: parseFloat(this.style.left) || 0,
                    };
                },
            },
            offsetWidth: {
                get: function (this: HTMLElement) {
                    return parseFloat(this.style.width) || 0;
                },
            },
            clientHeight: { get: () => 100 },
            clientWidth: { get: () => 100 },
        });
        const resizeCallbacks: (() => void)[] = [];
        otherWindow.ResizeObserver = class {
            constructor(callback: ResizeObserverCallback) {
                resizeCallbacks.push(() => callback([], this));
            }
            observe() {}
            unobserve() {}
            disconnect() {}
        };
        const container = otherWindow.document.body.appendChild(otherWindow.document.createElement('div'));
        const getFloating = () => container.querySelector<HTMLElement>('[data-testid="floating"]')!;

        const { rerender, unmount } = render(<Popover floatingWidth="1px" />, { container });
        await act(async () => {});
        expect(getFloating().style.left).toBe('19px');

        rerender(<Popover floatingWidth="5px" />);
        await act(async () => {
            resizeCallbacks.forEach((callback) => callback());
        });
        expect(getFloating().style.left).toBe('15px');

        unmount();
        otherWindow.close();
    });
});
