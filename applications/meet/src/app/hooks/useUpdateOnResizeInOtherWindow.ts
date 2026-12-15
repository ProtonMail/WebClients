import { useEffect } from 'react';

interface Props {
    floatingElement: HTMLElement | null;
    referenceElement?: Element | null;
    update: () => void;
}

// floating-ui's autoUpdate measures size with this window's ResizeObserver, which only reports during this window's
// rendering steps, so it misses size changes of elements in another window, such as a Document Picture-in-Picture one.
export const useUpdateOnResizeInOtherWindow = ({ floatingElement, referenceElement, update }: Props) => {
    useEffect(() => {
        if (!floatingElement) {
            return;
        }

        const elementWindow = floatingElement.ownerDocument.defaultView;
        if (!elementWindow || elementWindow === window) {
            return;
        }

        const resizeObserver = new elementWindow.ResizeObserver(update);
        resizeObserver.observe(floatingElement);
        if (referenceElement) {
            resizeObserver.observe(referenceElement);
        }

        return () => resizeObserver.disconnect();
    }, [floatingElement, referenceElement, update]);
};
