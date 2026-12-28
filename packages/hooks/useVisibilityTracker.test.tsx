import React, { type ReactNode, useRef } from 'react';

import { act, render } from '@testing-library/react';
import type { Mock } from 'vitest';

import { type VisibilityThreshold, type VisibilityTrackerOptions, useVisibilityTracker } from './useVisibilityTracker';

// ---------------------------------------------------------------------------
// IntersectionObserver mock
// ---------------------------------------------------------------------------

type IOCallback = (entries: Partial<IntersectionObserverEntry>[], observer: IntersectionObserver) => void;

interface MockObserverInstance {
    callback: IOCallback;
    options: IntersectionObserverInit | undefined;
    targets: Set<Element>;
    observe: Mock;
    unobserve: Mock;
    disconnect: Mock;
    trigger: (entries: Partial<IntersectionObserverEntry>[]) => void;
}

let observerInstances: MockObserverInstance[] = [];

function createMockIntersectionObserver() {
    observerInstances = [];

    const MockIO = vi.fn().mockImplementation(function (callback: IOCallback, options?: IntersectionObserverInit) {
        const instance: MockObserverInstance = {
            callback,
            options,
            targets: new Set<Element>(),
            observe: vi.fn((el: Element) => instance.targets.add(el)),
            unobserve: vi.fn((el: Element) => instance.targets.delete(el)),
            disconnect: vi.fn(() => instance.targets.clear()),
            trigger(entries) {
                callback(
                    entries.map((e) => ({
                        isIntersecting: false,
                        target: [...instance.targets][0],
                        ...e,
                    })),
                    instance as unknown as IntersectionObserver
                );
            },
        };
        observerInstances.push(instance);
        return instance;
    });

    Object.defineProperty(window, 'IntersectionObserver', {
        writable: true,
        configurable: true,
        value: MockIO,
    });

    return MockIO;
}

function latestObserver(): MockObserverInstance {
    return observerInstances[observerInstances.length - 1];
}

function HookWrapper({
    targetRef,
    options,
}: {
    targetRef: ReturnType<typeof React.createRef<HTMLDivElement>>;
    options: VisibilityTrackerOptions;
}) {
    useVisibilityTracker(targetRef, options);
    return <div ref={targetRef} data-testid="target" />;
}

function ObservedElement({ children, ...options }: VisibilityTrackerOptions & { children: ReactNode }) {
    const ref = useRef<HTMLDivElement>(null);
    useVisibilityTracker(ref, options);
    return <div ref={ref}>{children}</div>;
}

describe('useVisibilityTracker', () => {
    beforeEach(() => {
        createMockIntersectionObserver();
    });

    afterEach(() => {
        vi.clearAllMocks();
    });

    describe('observer lifecycle', () => {
        it('creates an IntersectionObserver on mount', () => {
            render(<ObservedElement>child</ObservedElement>);
            expect(window.IntersectionObserver).toHaveBeenCalledTimes(1);
        });

        it('calls observe on the wrapper element', () => {
            render(<ObservedElement>child</ObservedElement>);
            const obs = latestObserver();
            expect(obs.observe).toHaveBeenCalledTimes(1);
            expect(obs.targets.size).toBe(1);
        });

        it('disconnects the observer on unmount', () => {
            const { unmount } = render(<ObservedElement>child</ObservedElement>);
            const obs = latestObserver();
            unmount();
            expect(obs.disconnect).toHaveBeenCalledTimes(1);
        });

        it('re-creates the observer when `threshold` changes', () => {
            const { rerender } = render(<ObservedElement threshold="any">child</ObservedElement>);
            expect(observerInstances).toHaveLength(1);

            rerender(<ObservedElement threshold="full">child</ObservedElement>);
            expect(observerInstances).toHaveLength(2);
        });

        it('re-creates the observer when `marginAroundTarget` changes', () => {
            const { rerender } = render(<ObservedElement marginAroundTarget="0px">child</ObservedElement>);
            rerender(<ObservedElement marginAroundTarget="100px">child</ObservedElement>);
            expect(observerInstances).toHaveLength(2);
        });

        it('re-creates the observer when `once` changes', () => {
            const { rerender } = render(<ObservedElement once={true}>child</ObservedElement>);
            rerender(<ObservedElement once={false}>child</ObservedElement>);
            expect(observerInstances).toHaveLength(2);
        });

        it('does NOT re-create the observer when only callbacks change', () => {
            const { rerender } = render(<ObservedElement onEnter={vi.fn()}>child</ObservedElement>);
            rerender(<ObservedElement onEnter={vi.fn()}>child</ObservedElement>);
            expect(observerInstances).toHaveLength(1);
        });
    });

    describe('threshold mapping', () => {
        const cases: [VisibilityThreshold, number][] = [
            ['any', 0],
            ['half', 0.5],
            ['full', 1],
        ];

        it.each(cases)('passes numeric threshold %f to IntersectionObserver for "%s"', (label, numeric) => {
            render(<ObservedElement threshold={label}>child</ObservedElement>);
            expect(latestObserver().options?.threshold).toBe(numeric);
        });

        it('defaults to "half" (0.5) when no threshold is provided', () => {
            render(<ObservedElement>child</ObservedElement>);
            expect(latestObserver().options?.threshold).toBe(0.5);
        });
    });

    describe('marginAroundTarget', () => {
        it('passes marginAroundTarget to IntersectionObserver as rootMargin', () => {
            render(<ObservedElement marginAroundTarget="200px 0px">child</ObservedElement>);
            expect(latestObserver().options?.rootMargin).toBe('200px 0px');
        });

        it('observer rootMargin is undefined when marginAroundTarget is not provided', () => {
            render(<ObservedElement>child</ObservedElement>);
            expect(latestObserver().options?.rootMargin).toBeUndefined();
        });
    });

    describe('onEnter', () => {
        it('fires onEnter when the element becomes visible', () => {
            const onEnter = vi.fn();
            render(<ObservedElement onEnter={onEnter}>child</ObservedElement>);
            act(() => latestObserver().trigger([{ isIntersecting: true }]));
            expect(onEnter).toHaveBeenCalledTimes(1);
        });

        it('does NOT fire onEnter when the element is not intersecting', () => {
            const onEnter = vi.fn();
            render(<ObservedElement onEnter={onEnter}>child</ObservedElement>);
            act(() => latestObserver().trigger([{ isIntersecting: false }]));
            expect(onEnter).not.toHaveBeenCalled();
        });

        it('fires onEnter at most once in one-shot mode (once=true)', () => {
            const onEnter = vi.fn();
            render(
                <ObservedElement onEnter={onEnter} once={true}>
                    child
                </ObservedElement>
            );
            const obs = latestObserver();
            act(() => obs.trigger([{ isIntersecting: true }]));
            act(() => obs.trigger([{ isIntersecting: false }]));
            act(() => obs.trigger([{ isIntersecting: true }]));
            expect(onEnter).toHaveBeenCalledTimes(1);
        });

        it('fires onEnter multiple times when once=false', () => {
            const onEnter = vi.fn();
            render(
                <ObservedElement onEnter={onEnter} once={false}>
                    child
                </ObservedElement>
            );
            const obs = latestObserver();
            act(() => obs.trigger([{ isIntersecting: true }]));
            act(() => obs.trigger([{ isIntersecting: false }]));
            act(() => obs.trigger([{ isIntersecting: true }]));
            expect(onEnter).toHaveBeenCalledTimes(2);
        });

        it('uses the latest onEnter callback (stale-closure fix)', () => {
            const firstEnter = vi.fn();
            const secondEnter = vi.fn();

            const { rerender } = render(
                <ObservedElement onEnter={firstEnter} once={false}>
                    child
                </ObservedElement>
            );

            rerender(
                <ObservedElement onEnter={secondEnter} once={false}>
                    child
                </ObservedElement>
            );

            act(() => latestObserver().trigger([{ isIntersecting: true }]));

            expect(firstEnter).not.toHaveBeenCalled();
            expect(secondEnter).toHaveBeenCalledTimes(1);
        });

        it('does not throw when onEnter is not provided', () => {
            render(<ObservedElement>child</ObservedElement>);
            expect(() => act(() => latestObserver().trigger([{ isIntersecting: true }]))).not.toThrow();
        });
    });

    describe('onExit', () => {
        it('fires onExit after the element has entered and then left', () => {
            const onExit = vi.fn();
            render(<ObservedElement onExit={onExit}>child</ObservedElement>);
            const obs = latestObserver();
            act(() => obs.trigger([{ isIntersecting: true }]));
            act(() => obs.trigger([{ isIntersecting: false }]));
            expect(onExit).toHaveBeenCalledTimes(1);
        });

        it('does NOT fire onExit if the element has never entered', () => {
            const onExit = vi.fn();
            render(<ObservedElement onExit={onExit}>child</ObservedElement>);
            act(() => latestObserver().trigger([{ isIntersecting: false }]));
            expect(onExit).not.toHaveBeenCalled();
        });

        it('fires onExit at most once in one-shot mode (once=true)', () => {
            const onExit = vi.fn();
            render(
                <ObservedElement onExit={onExit} once={true}>
                    child
                </ObservedElement>
            );
            const obs = latestObserver();
            act(() => obs.trigger([{ isIntersecting: true }]));
            act(() => obs.trigger([{ isIntersecting: false }]));
            act(() => obs.trigger([{ isIntersecting: true }]));
            act(() => obs.trigger([{ isIntersecting: false }]));
            expect(onExit).toHaveBeenCalledTimes(1);
        });

        it('fires onExit multiple times when once=false', () => {
            const onExit = vi.fn();
            render(
                <ObservedElement onExit={onExit} once={false}>
                    child
                </ObservedElement>
            );
            const obs = latestObserver();
            act(() => obs.trigger([{ isIntersecting: true }]));
            act(() => obs.trigger([{ isIntersecting: false }]));
            act(() => obs.trigger([{ isIntersecting: true }]));
            act(() => obs.trigger([{ isIntersecting: false }]));
            expect(onExit).toHaveBeenCalledTimes(2);
        });

        it('uses the latest onExit callback (stale-closure fix)', () => {
            const firstExit = vi.fn();
            const secondExit = vi.fn();

            const { rerender } = render(
                <ObservedElement onExit={firstExit} once={false}>
                    child
                </ObservedElement>
            );

            act(() => latestObserver().trigger([{ isIntersecting: true }]));

            rerender(
                <ObservedElement onExit={secondExit} once={false}>
                    child
                </ObservedElement>
            );

            act(() => latestObserver().trigger([{ isIntersecting: false }]));

            expect(firstExit).not.toHaveBeenCalled();
            expect(secondExit).toHaveBeenCalledTimes(1);
        });

        it('does not throw when onExit is not provided', () => {
            render(<ObservedElement>child</ObservedElement>);
            const obs = latestObserver();
            act(() => obs.trigger([{ isIntersecting: true }]));
            expect(() => act(() => obs.trigger([{ isIntersecting: false }]))).not.toThrow();
        });
    });

    describe('one-shot mode (once=true)', () => {
        it('calls unobserve after both onEnter and onExit have fired', () => {
            render(
                <ObservedElement onEnter={vi.fn()} onExit={vi.fn()} once={true}>
                    child
                </ObservedElement>
            );
            const obs = latestObserver();
            act(() => obs.trigger([{ isIntersecting: true }]));
            expect(obs.unobserve).not.toHaveBeenCalled();
            act(() => obs.trigger([{ isIntersecting: false }]));
            expect(obs.unobserve).toHaveBeenCalledTimes(1);
        });

        it('does not call unobserve if only onEnter has fired (no exit yet)', () => {
            render(
                <ObservedElement onEnter={vi.fn()} onExit={vi.fn()} once={true}>
                    child
                </ObservedElement>
            );
            const obs = latestObserver();
            act(() => obs.trigger([{ isIntersecting: true }]));
            expect(obs.unobserve).not.toHaveBeenCalled();
        });

        it('resets one-shot flags when observer options change', () => {
            const onEnter = vi.fn();
            const { rerender } = render(
                <ObservedElement onEnter={onEnter} threshold="any" once={true}>
                    child
                </ObservedElement>
            );
            const obs1 = latestObserver();
            act(() => obs1.trigger([{ isIntersecting: true }]));
            expect(onEnter).toHaveBeenCalledTimes(1);

            rerender(
                <ObservedElement onEnter={onEnter} threshold="full" once={true}>
                    child
                </ObservedElement>
            );
            const obs2 = latestObserver();
            act(() => obs2.trigger([{ isIntersecting: true }]));
            expect(onEnter).toHaveBeenCalledTimes(2);
        });
    });

    describe('multiple entries in one callback', () => {
        it('processes all entries in a batch (once=false)', () => {
            const onEnter = vi.fn();
            const { container } = render(
                <ObservedElement onEnter={onEnter} once={false}>
                    child
                </ObservedElement>
            );
            const target = container.firstChild as Element;
            const obs = latestObserver();

            act(() =>
                obs.callback(
                    [
                        { isIntersecting: true, target },
                        { isIntersecting: false, target },
                        { isIntersecting: true, target },
                    ],
                    obs as unknown as IntersectionObserver
                )
            );

            expect(onEnter).toHaveBeenCalledTimes(2);
        });
    });

    describe('counts', () => {
        it('passes count=1 to onEnter on first entry (once=true)', () => {
            const onEnter = vi.fn();
            render(
                <ObservedElement onEnter={onEnter} once={true}>
                    child
                </ObservedElement>
            );
            act(() => latestObserver().trigger([{ isIntersecting: true }]));
            expect(onEnter).toHaveBeenCalledWith(1);
        });

        it('passes count=1 to onExit on first exit (once=true)', () => {
            const onExit = vi.fn();
            render(
                <ObservedElement onExit={onExit} once={true}>
                    child
                </ObservedElement>
            );
            const obs = latestObserver();
            act(() => obs.trigger([{ isIntersecting: true }]));
            act(() => obs.trigger([{ isIntersecting: false }]));
            expect(onExit).toHaveBeenCalledWith(1);
        });

        it('increments enter count on each entry (once=false)', () => {
            const onEnter = vi.fn();
            render(
                <ObservedElement onEnter={onEnter} once={false}>
                    child
                </ObservedElement>
            );
            const obs = latestObserver();
            act(() => obs.trigger([{ isIntersecting: true }]));
            act(() => obs.trigger([{ isIntersecting: false }]));
            act(() => obs.trigger([{ isIntersecting: true }]));
            act(() => obs.trigger([{ isIntersecting: false }]));
            act(() => obs.trigger([{ isIntersecting: true }]));
            expect(onEnter).toHaveBeenNthCalledWith(1, 1);
            expect(onEnter).toHaveBeenNthCalledWith(2, 2);
            expect(onEnter).toHaveBeenNthCalledWith(3, 3);
        });

        it('increments exit count on each exit (once=false)', () => {
            const onExit = vi.fn();
            render(
                <ObservedElement onExit={onExit} once={false}>
                    child
                </ObservedElement>
            );
            const obs = latestObserver();
            act(() => obs.trigger([{ isIntersecting: true }]));
            act(() => obs.trigger([{ isIntersecting: false }]));
            act(() => obs.trigger([{ isIntersecting: true }]));
            act(() => obs.trigger([{ isIntersecting: false }]));
            expect(onExit).toHaveBeenNthCalledWith(1, 1);
            expect(onExit).toHaveBeenNthCalledWith(2, 2);
        });

        it('enter and exit counts are tracked independently', () => {
            const onEnter = vi.fn();
            const onExit = vi.fn();
            render(
                <ObservedElement onEnter={onEnter} onExit={onExit} once={false}>
                    child
                </ObservedElement>
            );
            const obs = latestObserver();
            act(() => obs.trigger([{ isIntersecting: true }]));
            act(() => obs.trigger([{ isIntersecting: false }]));
            act(() => obs.trigger([{ isIntersecting: true }]));
            expect(onEnter).toHaveBeenLastCalledWith(2);
            expect(onExit).toHaveBeenLastCalledWith(1);
        });

        it('resets counts when observer is re-created (options change)', () => {
            const onEnter = vi.fn();
            const { rerender } = render(
                <ObservedElement onEnter={onEnter} once={false} threshold="any">
                    child
                </ObservedElement>
            );
            const obs1 = latestObserver();
            act(() => obs1.trigger([{ isIntersecting: true }]));
            act(() => obs1.trigger([{ isIntersecting: false }]));
            act(() => obs1.trigger([{ isIntersecting: true }]));
            expect(onEnter).toHaveBeenLastCalledWith(2);

            // Changing threshold re-creates the observer and resets counts
            rerender(
                <ObservedElement onEnter={onEnter} once={false} threshold="full">
                    child
                </ObservedElement>
            );
            const obs2 = latestObserver();
            act(() => obs2.trigger([{ isIntersecting: true }]));
            // Count restarts from 1, not 3
            expect(onEnter).toHaveBeenLastCalledWith(1);
        });
    });

    describe('useVisibilityTracker hook', () => {
        function renderHook(options: VisibilityTrackerOptions) {
            const ref = React.createRef<HTMLDivElement>();
            render(<HookWrapper targetRef={ref} options={options} />);
            return { obs: latestObserver() };
        }

        it('creates an IntersectionObserver', () => {
            renderHook({ onEnter: vi.fn() });
            expect(observerInstances).toHaveLength(1);
        });

        it('fires onEnter via the hook', () => {
            const onEnter = vi.fn();
            const { obs } = renderHook({ onEnter, once: false });
            act(() => obs.trigger([{ isIntersecting: true }]));
            expect(onEnter).toHaveBeenCalledTimes(1);
        });

        it('fires onExit via the hook after entering', () => {
            const onExit = vi.fn();
            const { obs } = renderHook({ onExit, once: false });
            act(() => obs.trigger([{ isIntersecting: true }]));
            act(() => obs.trigger([{ isIntersecting: false }]));
            expect(onExit).toHaveBeenCalledTimes(1);
        });

        it('does nothing when ref.current is null', () => {
            function NullRefHook() {
                const ref = useRef<HTMLDivElement>(null);
                useVisibilityTracker(ref, { onEnter: vi.fn() });
                return <div data-testid="no-ref" />;
            }

            expect(() => render(<NullRefHook />)).not.toThrow();
            expect(observerInstances.every((o) => o.observe.mock.calls.length === 0)).toBe(true);
        });

        it('applies default options when none are provided', () => {
            const ref = React.createRef<HTMLDivElement>();
            render(<HookWrapper targetRef={ref} options={{}} />);
            expect(latestObserver().options?.threshold).toBe(0.5);
        });
    });

    describe('integration', () => {
        it('handles all props simultaneously', () => {
            const onEnter = vi.fn();
            const onExit = vi.fn();

            render(
                <ObservedElement
                    threshold="full"
                    marginAroundTarget="50px"
                    once={false}
                    onEnter={onEnter}
                    onExit={onExit}
                >
                    <p>content</p>
                </ObservedElement>
            );

            const obs = latestObserver();
            expect(obs.options?.threshold).toBe(1);
            expect(obs.options?.rootMargin).toBe('50px');

            act(() => obs.trigger([{ isIntersecting: true }]));
            act(() => obs.trigger([{ isIntersecting: false }]));
            act(() => obs.trigger([{ isIntersecting: true }]));

            expect(onEnter).toHaveBeenCalledTimes(2);
            expect(onExit).toHaveBeenCalledTimes(1);
        });

        it('does not interfere between two independent instances', () => {
            const enterA = vi.fn();
            const enterB = vi.fn();

            render(
                <>
                    <ObservedElement onEnter={enterA} once={false}>
                        A
                    </ObservedElement>
                    <ObservedElement onEnter={enterB} once={false}>
                        B
                    </ObservedElement>
                </>
            );

            expect(observerInstances).toHaveLength(2);

            act(() => observerInstances[0].trigger([{ isIntersecting: true }]));
            expect(enterA).toHaveBeenCalledTimes(1);
            expect(enterB).not.toHaveBeenCalled();

            act(() => observerInstances[1].trigger([{ isIntersecting: true }]));
            expect(enterB).toHaveBeenCalledTimes(1);
        });
    });
});
