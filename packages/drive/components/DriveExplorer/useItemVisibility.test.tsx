import { render } from '@testing-library/react';

import { useItemVisibility } from './useItemVisibility';

type ObserverCallback = (entries: Partial<IntersectionObserverEntry>[]) => void;

const observers = vi.hoisted(() => [] as { callback: ObserverCallback; observe: ReturnType<typeof vi.fn> }[]);

const Row = ({ uid, onItemRender }: { uid: string; onItemRender: (uid: string) => void }) => {
    const { observeElement } = useItemVisibility({ onItemRender });
    return <div ref={(element) => observeElement(element, uid)} />;
};

describe('useItemVisibility', () => {
    beforeEach(() => {
        observers.length = 0;
        vi.stubGlobal(
            'IntersectionObserver',
            class {
                observe = vi.fn();
                disconnect = vi.fn();
                constructor(callback: ObserverCallback) {
                    observers.push({ callback, observe: this.observe });
                }
            }
        );
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('keeps its observer when the callback changes, and calls the latest callback', () => {
        const first = vi.fn();
        const second = vi.fn();
        const { rerender, container } = render(<Row uid="a" onItemRender={first} />);
        rerender(<Row uid="a" onItemRender={second} />);

        expect(observers).toHaveLength(1);

        observers[0].callback([{ isIntersecting: true, target: container.firstElementChild as Element }]);

        expect(first).not.toHaveBeenCalled();
        expect(second).toHaveBeenCalledWith('a');
    });
});
