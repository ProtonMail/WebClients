import type { Engine, Expression, QueryOptions, ResultSet } from '@proton/proton-foundation-search';
import { SearchEventKind } from '@proton/proton-foundation-search';

import type { OpenBlobTransaction } from '../../crypto/EncryptedBlobTransaction';
import { SearchLoop } from './SearchLoop';

const fakeSet = () => {
    return { free: vi.fn(), len: () => 0 } as unknown as ResultSet & { free: ReturnType<typeof vi.fn> };
};

const resultsEvent = (set: ResultSet) => {
    return {
        kind: () => {
            return SearchEventKind.Results;
        },
        results: () => {
            return set;
        },
    };
};

/** an engine whose query run reports `events`, then ends */
const fakeEngine = (events: unknown[]) => {
    const queue = [...events];
    const run = {
        next: () => {
            return queue.shift();
        },
        free: vi.fn(),
    };
    const query = {
        withStructuredExpression: () => {
            return query;
        },
        withOptions: () => {
            return query;
        },
        run: () => {
            return run;
        },
    };
    return {
        query: () => {
            return query;
        },
    } as unknown as Engine;
};

const runBucket = (engine: Engine) => {
    const loop = new SearchLoop(
        engine,
        {} as OpenBlobTransaction,
        {} as Expression,
        { setRangeLookup: vi.fn() } as unknown as QueryOptions
    );
    return loop.runBucketedSearch({ low: 0n, high: 1n }, new AbortController().signal);
};

describe('SearchLoop', () => {
    it("hands back the run's result set", async () => {
        const set = fakeSet();

        expect(await runBucket(fakeEngine([resultsEvent(set)]))).toBe(set);
        expect(set.free).not.toHaveBeenCalled();
    });

    it('keeps the first result set and frees any later one, as a run reports one', async () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const first = fakeSet();
        const second = fakeSet();

        const results = await runBucket(fakeEngine([resultsEvent(first), resultsEvent(second)]));

        expect(results).toBe(first);
        expect(first.free).not.toHaveBeenCalled();
        expect(second.free).toHaveBeenCalled();
        expect(warn).toHaveBeenCalledTimes(1);
        warn.mockRestore();
    });
});
