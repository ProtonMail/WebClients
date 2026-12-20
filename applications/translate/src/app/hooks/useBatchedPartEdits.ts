import { useEffect, useRef, useState } from 'react';

/** A signal that aborts when the component goes away, the same one for its whole life. */
export const useUnmountSignal = () => {
    const controllerRef = useRef<AbortController>(undefined);
    controllerRef.current ??= new AbortController();
    useEffect(() => () => controllerRef.current?.abort(), []);
    return controllerRef.current.signal;
};

/**
 * Gathers the reader's changes to parts, by part id, and sends them to `edit` together once they stop for `delay`
 * milliseconds. Each batch waits for the one before, so each is made with all the changes so far.
 */
export const useBatchedPartEdits = (edit: (changes: Record<string, string>) => Promise<void>, delay: number) => {
    const signal = useUnmountSignal();
    const [isUpdating, setUpdating] = useState(false);
    const [hasError, setError] = useState(false);
    const editRef = useRef(edit);
    editRef.current = edit;
    const stateRef = useRef<{
        pending: Record<string, string>;
        timer?: ReturnType<typeof setTimeout>;
        running: Promise<void>;
    }>(undefined);
    stateRef.current ??= { pending: {}, running: Promise.resolve() };
    useEffect(() => () => clearTimeout(stateRef.current?.timer), []);

    const queue = (id: string, text: string) => {
        const state = stateRef.current!;
        state.pending[id] = text;
        setUpdating(true);
        clearTimeout(state.timer);
        state.timer = setTimeout(() => {
            const changes = state.pending;
            state.pending = {};
            // `.catch` keeps the chain going: one failed batch doesn't stop the next.
            state.running = state.running
                .then(() => editRef.current(changes))
                .then(() => setError(false))
                .catch(() => setError(true))
                .finally(() => {
                    if (!Object.keys(state.pending).length) {
                        setUpdating(false);
                    }
                });
        }, delay);
    };

    return { signal, isUpdating, hasError, queue };
};
