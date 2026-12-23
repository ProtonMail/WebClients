import { useCallback, useEffect, useRef } from 'react';

import { wait } from '@proton/shared/lib/helpers/promise';

export const maxPollingSteps = 5;
export const interval = 5000;

/**
 * Calls `cb` up to `counter` times, `interval` apart, until it returns true. Use `usePollCondition` in components.
 * @returns a promise that resolves to true if the data has changed, or false if it hasn't.
 */
export const pollCondition = async (
    counter: number,
    cb: () => Promise<boolean>,
    signal?: AbortSignal
): Promise<boolean> => {
    if (signal?.aborted) {
        return false;
    }
    if (counter <= 0) {
        return false;
    }
    const result = await cb();
    if (result) {
        return true;
    }
    if (signal?.aborted) {
        return false;
    }
    await wait(interval);
    return pollCondition(counter - 1, cb, signal);
};

/**
 * After the Chargebee migration, certain objects aren't immediately updated.
 * For example, it takes a few seconds for updated Subscription object to appear.
 * This time isn't predictable due to async nature of the backend system, so we need to poll for the updated data.
 * */
export const usePollCondition = () => {
    const abortController = useRef<AbortController>(undefined);
    useEffect(() => {
        return () => {
            abortController.current?.abort();
        };
    }, []);
    return useCallback((cb: () => Promise<boolean>) => {
        abortController.current?.abort();
        abortController.current = new AbortController();
        return pollCondition(maxPollingSteps, cb, abortController.current.signal);
    }, []);
};
