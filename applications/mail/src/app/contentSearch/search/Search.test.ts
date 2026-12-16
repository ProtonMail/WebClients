import type * as Comlink from 'comlink';
import type { Mock } from 'vitest';

import type { NormalizedSearchParams } from '@proton/encrypted-search/models/mail';

import { TabLocalDatabaseLock } from '../coordination/TabLocalDatabaseLock';
import { openContentSearchDB } from '../db/open';
import type { MessageCacheEntry } from '../indexation/MessageCache';
import type { ExpressionUpdates, ExpressionUpdatesListener } from '../indexation/OpenSearchSubscriptions';
import { type Logger, LoggerProxy } from '../utils/logger';
import { Search } from './Search';
import type { HighlightOutcome, HighlightRequest, ResultHighlights } from './highlights';
import type SearchWorker from './worker/SearchWorker';

type SearchResult = MessageCacheEntry;

const userId = 'user1';

// Search opens the DB itself and builds a MessageCache on it to resolve the hit ids, so both are
// stubbed here: no IndexedDB, no crypto.
const openDBMock = vi.mocked(openContentSearchDB);
const messageCacheMock = { readMessages: vi.fn() };
vi.mock('../db/open', () => ({ openContentSearchDB: vi.fn() }));
vi.mock('../indexation/MessageCache', () => ({
    MessageCache: vi.fn().mockImplementation(function () {
        return messageCacheMock;
    }),
}));

const params = (over: Partial<NormalizedSearchParams> = {}): NormalizedSearchParams =>
    ({
        labelIDs: [],
        sort: { sort: 'Time', desc: true },
        filter: { Unread: 1 },
        search: { keyword: 'hello' },
        normalizedKeywords: undefined,
        ...over,
    }) as unknown as NormalizedSearchParams;

const message = (ID: string, Unread: number): SearchResult => ({ ID, Unread }) as unknown as SearchResult;

/**
 * Builds a Search whose worker returns `ids` and whose message cache resolves those ids into
 * `messages`, then runs the initial search so the filtered results are populated by the time it
 * resolves.
 */
const startedSearch = async (initial: NormalizedSearchParams, messages: SearchResult[]) => {
    const workerSearch = vi.fn(async (_searchId, _params, callback, _options?) => {
        const ids = messages.map((m) => m.ID);
        await callback({ ids });
    });
    const worker = {
        search: workerSearch,
        releaseSearch: vi.fn(async () => {}),
    } as unknown as Comlink.Remote<SearchWorker>;
    messageCacheMock.readMessages.mockImplementation(
        async (ids: string[]) => new Map(ids.map((id) => [id, messages.find((m) => m.ID === id)]))
    );
    const close = vi.fn();
    openDBMock.mockResolvedValue({ close } as unknown as Awaited<ReturnType<typeof openContentSearchDB>>);

    const deps = Promise.resolve({
        worker,
        indexKey: {} as CryptoKey,
        useV2Indexing: true,
        userKeys: undefined,
    });

    const search = new Search(initial, new TabLocalDatabaseLock(), deps, userId, new LoggerProxy(undefined));
    const onResults = vi.fn();

    search.onResults.subscribe(onResults);

    const firstResults = new Promise<SearchResult[]>((resolve, reject) => {
        const unsubscribe = search.onResults.subscribe((results) => {
            unsubscribe();
            resolve(results);
        });
        search.onError.subscribe(reject);
        void search.done.then((outcome) => {
            if (outcome !== 'completed') {
                reject(new Error(`search ended with ${outcome}`));
            }
        });
    });
    search.start();
    await firstResults;

    return { search, onResults, workerSearch, readMessages: messageCacheMock.readMessages };
};

describe('Search.canServe', () => {
    const unread = message('unread', 1);
    const read = message('read', 0);

    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('returns true and does not re-run the search when the new params are identical', async () => {
        const { search, onResults, workerSearch } = await startedSearch(params(), [unread, read]);
        onResults.mockClear();

        expect(search.canServe(params())).toBe(true);
        // the Unread filter did not change, so the in-memory results are left untouched
        expect(onResults).not.toHaveBeenCalled();
        // and no second worker round-trip: canServe never re-executes the query
        expect(workerSearch).toHaveBeenCalledTimes(1);
    });

    it('returns false when a non-Unread field differs', async () => {
        const { search, onResults } = await startedSearch(params(), [unread, read]);
        onResults.mockClear();

        expect(search.canServe(params({ search: { keyword: 'different' } as any }))).toBe(false);
        expect(onResults).not.toHaveBeenCalled();
    });

    it('keeps the same results when only Unread changes', async () => {
        // start with "unread only", switch to "read only"
        const { search, onResults, workerSearch } = await startedSearch(params({ filter: { Unread: 1 } }), [
            unread,
            read,
        ]);
        onResults.mockClear();

        expect(search.canServe(params({ filter: { Unread: 0 } }))).toBe(true);

        // the element list applies the Unread filter itself, so neither a new query nor new results
        expect(workerSearch).toHaveBeenCalledTimes(1);
        expect(onResults).not.toHaveBeenCalled();
        expect(search.containsMessage('read')).toBe(true);
        expect(search.containsMessage('unread')).toBe(true);
    });

    it('does not filter results on Unread', async () => {
        const { search } = await startedSearch(params({ filter: { Unread: 1 } }), [unread, read]);

        expect(search.results).toEqual([unread, read]);
    });

    it('returns true without notifying when results have not loaded yet', () => {
        // worker promise never resolves, so execute() never populates unfilteredResults
        const search = new Search(
            params({ filter: { Unread: 1 } }),
            new TabLocalDatabaseLock(),
            new Promise(() => {}),
            userId,
            new LoggerProxy(undefined)
        );
        const onResults = vi.fn();
        search.onResults.subscribe(onResults);

        expect(search.canServe(params({ filter: { Unread: 0 } }))).toBe(true);
        expect(onResults).not.toHaveBeenCalled();
    });

    // Regression guard: the no-unread-filter shape (produced when no unread filter is active) has no
    // Unread key at all. canServe() must still treat two such identical params as equal, even though
    // lodash isEqual treats { Unread: undefined } and {} as unequal.
    it('returns true for identical params when neither carries an Unread key', async () => {
        const noUnread = () => params({ filter: {} });
        const { search, onResults, workerSearch } = await startedSearch(noUnread(), [unread, read]);
        onResults.mockClear();

        expect(search.canServe(noUnread())).toBe(true);
        expect(onResults).not.toHaveBeenCalled();
        expect(workerSearch).toHaveBeenCalledTimes(1);
    });
});

describe('Search results order', () => {
    const timed = (ID: string, Time: number, Order = 0) =>
        ({ ID, Unread: 1, Time, Order, ConversationID: `conversation-${ID}` }) as unknown as SearchResult;
    const ids = (results: SearchResult[]) => results.map(({ ID }) => ID);

    it('sorts the results most recent first', async () => {
        const { search } = await startedSearch(params({ filter: {} }), [timed('a', 1), timed('c', 3), timed('b', 2)]);

        expect(ids(search.results!)).toEqual(['c', 'b', 'a']);
    });

    it('sorts the results oldest first for an ascending sort', async () => {
        const { search } = await startedSearch(params({ filter: {}, sort: { sort: 'Time', desc: false } }), [
            timed('b', 2),
            timed('a', 1),
            timed('c', 3),
        ]);

        expect(ids(search.results!)).toEqual(['a', 'b', 'c']);
    });

    it('breaks ties on Order', async () => {
        const { search } = await startedSearch(params({ filter: {} }), [timed('first', 1, 1), timed('second', 1, 2)]);

        expect(ids(search.results!)).toEqual(['second', 'first']);
    });
});

describe('Search updates', () => {
    const timed = (ID: string, Time: number, Subject = '') =>
        ({ ID, Unread: 1, Time, Order: 0, Subject, ConversationID: `conversation-${ID}` }) as unknown as SearchResult;
    const ids = (results: SearchResult[] | undefined) => (results ?? []).map(({ ID }) => ID);

    /**
     * A search whose worker finds `initial`, with `cache` as the message cache, that holds the listener it
     * subscribes with. The initial search only completes once `finishInitialSearch` is called.
     */
    const searchWithUpdates = (
        initial: SearchResult[],
        cache: Map<string, SearchResult>,
        {
            subscribeFails = false,
            highlightResults = vi.fn(async () => {
                return [];
            }),
            addToResultSet = vi.fn(async () => {}),
            logger = new LoggerProxy(undefined),
            dbLock = new TabLocalDatabaseLock(),
        }: {
            subscribeFails?: boolean;
            highlightResults?: Mock;
            addToResultSet?: Mock;
            logger?: Logger;
            dbLock?: TabLocalDatabaseLock;
        } = {}
    ) => {
        let finishInitialSearch = () => {};
        const initialSearchFinished = new Promise<void>((resolve) => {
            finishInitialSearch = resolve;
        });
        const order: string[] = [];
        /** what the index holds: the ids the worker finds */
        const index = { ids: ids(initial) };
        const workerSearch = vi.fn(async (_searchId, _params, callback, _options?) => {
            order.push('search');
            await callback({ ids: index.ids });
            await initialSearchFinished;
        });
        const releaseSearch = vi.fn(async () => {});
        const worker = {
            search: workerSearch,
            releaseSearch,
            highlightResults,
            addToResultSet,
            getExpression: vi.fn(async () => {
                return 'hello';
            }),
        } as unknown as Comlink.Remote<SearchWorker>;
        messageCacheMock.readMessages.mockImplementation(async (requested: string[]) => {
            return new Map(
                requested.flatMap((id) => {
                    const message = cache.get(id);
                    return message ? [[id, message]] : [];
                })
            );
        });
        openDBMock.mockResolvedValue({ close: vi.fn() } as unknown as Awaited<ReturnType<typeof openContentSearchDB>>);
        const unsubscribe = vi.fn();
        let listener: ExpressionUpdatesListener | undefined;
        const subscribe = vi.fn(async (_expression: string, l: ExpressionUpdatesListener) => {
            order.push('subscribe');
            listener = l;
            // the leader sees the search a little later
            await new Promise((resolve) => setTimeout(resolve, 0));
            if (subscribeFails) {
                throw new Error('the lock request was rejected');
            }
            order.push('subscribed');
            return unsubscribe;
        });
        const search = new Search(
            params({ filter: {} }),
            dbLock,
            Promise.resolve({ worker, indexKey: {} as CryptoKey, useV2Indexing: true, userKeys: undefined }),
            userId,
            logger,
            subscribe
        );
        const onResults = vi.fn();
        search.onResults.subscribe(onResults);
        search.start();
        const update = (updates: Partial<ExpressionUpdates>) => {
            listener!.onUpdates({ matched: [], unmatched: [], removed: [], ...updates });
        };
        const reportMissedUpdates = () => {
            listener!.onMissedUpdates();
        };
        return {
            search,
            onResults,
            subscribe,
            unsubscribe,
            update,
            reportMissedUpdates,
            finishInitialSearch,
            order,
            cache,
            index,
            workerSearch,
            releaseSearch,
        };
    };

    const settle = () => {
        return new Promise((resolve) => setTimeout(resolve, 0));
    };

    /** the message cache holds the initial results, the test changes it as the index would */
    const started = async (initial: SearchResult[], options?: Parameters<typeof searchWithUpdates>[2]) => {
        const setup = searchWithUpdates(initial, new Map(initial.map((m) => [m.ID, m])), options);
        setup.finishInitialSearch();
        await setup.search.done;
        return setup;
    };

    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('still runs, without updates, when it cannot subscribe', async () => {
        const { search, finishInitialSearch, order } = searchWithUpdates(
            [timed('a', 1)],
            new Map([['a', timed('a', 1)]]),
            { subscribeFails: true }
        );
        finishInitialSearch();

        expect(await search.done).toBe('completed');
        expect(ids(search.results)).toEqual(['a']);
        expect(order).toEqual(['subscribe', 'search']);
    });

    it('runs the initial search only once the leader sees its expression', async () => {
        const { subscribe, order } = await started([timed('a', 1)]);

        expect(subscribe).toHaveBeenCalledWith('hello', expect.any(Object));
        expect(order).toEqual(['subscribe', 'subscribed', 'search']);
    });

    it('applies the updates received during the initial search once it is done', async () => {
        const { search, update, finishInitialSearch } = searchWithUpdates(
            [timed('a', 1), timed('b', 2)],
            new Map([
                ['a', timed('a', 1)],
                ['b', timed('b', 2)],
                ['c', timed('c', 3)],
            ])
        );
        await settle();

        update({ removed: ['a'] });
        update({ matched: ['c'] });
        await settle();
        expect(ids(search.results)).toEqual(['b', 'a']);

        finishInitialSearch();
        await search.done;
        await settle();
        expect(ids(search.results)).toEqual(['c', 'b']);
    });

    it('drops a deleted result', async () => {
        const { search, update, onResults } = await started([timed('a', 1), timed('b', 2)]);
        onResults.mockClear();

        update({ removed: ['a', 'not-a-result'] });
        await settle();

        expect(ids(search.results)).toEqual(['b']);
        expect(onResults).toHaveBeenCalledTimes(1);
        expect(search.containsMessage('a')).toBe(false);
    });

    it('drops a result that does not match anymore, and ignores what never matched', async () => {
        const { search, update } = await started([timed('a', 1), timed('b', 2)]);

        update({ unmatched: ['a', 'never-matched'] });
        await settle();

        expect(ids(search.results)).toEqual(['b']);
    });

    it('adds a new match where it sorts', async () => {
        const { search, update, cache } = await started([timed('a', 1), timed('c', 3)]);
        cache.set('b', timed('b', 2));

        update({ matched: ['b'] });
        await settle();

        expect(ids(search.results)).toEqual(['c', 'b', 'a']);
    });

    it('replaces an updated result, and keeps its copy when the cache misses it', async () => {
        const { search, update, cache } = await started([timed('a', 1, 'old subject'), timed('b', 2)]);
        cache.set('a', timed('a', 1, 'updated subject'));
        cache.delete('b');

        update({ matched: ['a', 'b'] });
        await settle();

        expect(search.results).toEqual([timed('b', 2), timed('a', 1, 'updated subject')]);
    });

    it('does not notify for an update that changes nothing', async () => {
        const { update, onResults } = await started([timed('a', 1)]);
        onResults.mockClear();

        update({ unmatched: ['never-matched'], removed: [] });
        await settle();

        expect(onResults).not.toHaveBeenCalled();
    });

    it('unsubscribes once disposed, and applies nothing after', async () => {
        const { search, update, unsubscribe, onResults } = await started([timed('a', 1)]);
        onResults.mockClear();

        search.dispose();
        update({ removed: ['a'] });
        await settle();

        expect(unsubscribe).toHaveBeenCalledTimes(1);
        expect(ids(search.results)).toEqual(['a']);
        expect(onResults).not.toHaveBeenCalled();
    });

    it('unsubscribes at once when disposed while subscribing', async () => {
        const { search, unsubscribe, finishInitialSearch } = searchWithUpdates([], new Map());
        await new Promise((resolve) => setTimeout(resolve, 0));

        search.dispose();
        finishInitialSearch();
        await search.done;
        await settle();

        expect(unsubscribe).toHaveBeenCalledTimes(1);
    });

    it('does not subscribe when disposed before it got its expression', async () => {
        const { search, subscribe, finishInitialSearch } = searchWithUpdates([], new Map());

        search.dispose();
        finishInitialSearch();
        await search.done;

        expect(subscribe).not.toHaveBeenCalled();
    });

    describe('when it may have missed updates', () => {
        it('runs again and replaces its results with what the index holds now', async () => {
            const { search, reportMissedUpdates, index, cache, workerSearch, onResults } = await started([
                timed('a', 1),
                timed('b', 2),
            ]);
            cache.set('c', timed('c', 3));
            index.ids = ['a', 'c'];
            onResults.mockClear();

            reportMissedUpdates();
            await settle();

            expect(workerSearch).toHaveBeenCalledTimes(2);
            expect(ids(search.results)).toEqual(['c', 'a']);
            expect(onResults).toHaveBeenCalledTimes(1);
        });

        it('runs again once for reports that come in before it started, and applies later updates after it', async () => {
            const { search, reportMissedUpdates, update, index, cache, workerSearch } = await started([timed('a', 1)]);
            cache.set('b', timed('b', 2));
            cache.set('c', timed('c', 3));
            index.ids = ['a', 'b'];

            reportMissedUpdates();
            reportMissedUpdates();
            update({ matched: ['c'] });
            await settle();
            await settle();

            expect(workerSearch).toHaveBeenCalledTimes(2);
            expect(ids(search.results)).toEqual(['c', 'b', 'a']);
        });

        it('runs again under the same id, keeping its result set to highlight', async () => {
            const { reportMissedUpdates, workerSearch } = await started([timed('a', 1)]);

            reportMissedUpdates();
            await settle();

            expect(workerSearch).toHaveBeenCalledTimes(2);
            const [first, second] = workerSearch.mock.calls;
            expect(second[0]).toBe(first[0]);
            expect(first[3]).toEqual({ keepForHighlighting: true });
            expect(second[3]).toEqual({ keepForHighlighting: true });
        });

        it('does not run again once disposed', async () => {
            const { search, reportMissedUpdates, workerSearch } = await started([timed('a', 1)]);

            search.dispose();
            reportMissedUpdates();
            await settle();

            expect(workerSearch).toHaveBeenCalledTimes(1);
        });
    });

    describe('the result set the worker keeps', () => {
        it('is released when the search is disposed', async () => {
            const { search, workerSearch, releaseSearch } = await started([timed('a', 1)]);

            search.dispose();
            await settle();

            expect(releaseSearch).toHaveBeenCalledWith(workerSearch.mock.calls[0][0]);
        });

        it('is released once when the search is disposed twice', async () => {
            const { search, releaseSearch } = await started([timed('a', 1)]);

            search.dispose();
            search.dispose();
            await settle();

            expect(releaseSearch).toHaveBeenCalledTimes(1);
        });

        it('is released again when the search was disposed while running, as the worker kept it after', async () => {
            const { search, workerSearch, releaseSearch, finishInitialSearch } = searchWithUpdates(
                [timed('a', 1)],
                new Map([['a', timed('a', 1)]])
            );
            await settle();
            await settle();

            search.dispose();
            await settle();
            expect(releaseSearch).toHaveBeenCalledTimes(1);

            finishInitialSearch();
            await search.done;
            await settle();
            expect(releaseSearch).toHaveBeenCalledTimes(2);
            expect(releaseSearch).toHaveBeenLastCalledWith(workerSearch.mock.calls[0][0]);
        });
    });

    describe('highlights', () => {
        const highlightsFor = (id: string, version = 1): ResultHighlights => {
            return { terms: { subject: [`${id}-${version}`], body: [], addresses: [] } };
        };

        /** a worker that highlights every message it is asked for, with `version` */
        const highlighting = (version = 1) => {
            return vi.fn(async (_searchId: string, requests: HighlightRequest[]): Promise<HighlightOutcome[]> => {
                return requests.map(({ id }) => {
                    return { id, kind: 'highlighted', highlights: highlightsFor(id, version) };
                });
            });
        };

        const many = (count: number) => {
            return Array.from({ length: count }, (_, index) => {
                return timed(`m${index}`, count - index);
            });
        };

        const requestedIds = (highlightResults: Mock) => {
            return highlightResults.mock.calls.map(([, requests]) => {
                return (requests as HighlightRequest[]).map(({ id }) => {
                    return id;
                });
            });
        };

        const settleAll = async () => {
            for (let i = 0; i < 20; i++) {
                await settle();
            }
        };

        it('highlights the first page of results before publishing them', async () => {
            const results = many(250);
            const highlightResults = highlighting();
            const { search, onResults, finishInitialSearch, workerSearch } = searchWithUpdates(
                results,
                new Map(results.map((m) => [m.ID, m])),
                { highlightResults }
            );
            const highlightedWhenPublished: number[] = [];
            search.onResults.subscribe((published) => {
                highlightedWhenPublished.push(
                    published.filter(({ ID }) => {
                        return search.highlightsOf(ID) !== undefined;
                    }).length
                );
            });
            await settle();
            await settle();

            expect(onResults).toHaveBeenCalledTimes(1);
            expect(highlightedWhenPublished).toEqual([200]);
            expect(requestedIds(highlightResults)).toEqual([ids(results.slice(0, 200))]);
            expect(highlightResults.mock.calls[0][0]).toBe(workerSearch.mock.calls[0][0]);
            expect(search.highlightsOf('m0')).toEqual(highlightsFor('m0'));

            finishInitialSearch();
            await search.done;
        });

        it('preloads the rest in order, by chunks, up to the cap, and tells each chunk', async () => {
            const results = many(700);
            const highlightResults = highlighting();
            const { search } = await started(results, { highlightResults });
            const onHighlightsChange = vi.fn();
            search.onHighlightsChange.subscribe(onHighlightsChange);
            await settleAll();

            const requests = requestedIds(highlightResults);
            expect(requests[0]).toEqual(ids(results.slice(0, 200)));
            expect(requests.slice(1)).toEqual(
                [0, 1, 2, 3, 4, 5].map((chunk) => {
                    return ids(results.slice(200 + chunk * 50, 250 + chunk * 50));
                })
            );
            expect(onHighlightsChange.mock.calls).toEqual(requests.slice(1).map((chunk) => [chunk]));
            expect(search.highlightsOf('m499')).toBeDefined();
            expect(search.highlightsOf('m500')).toBeUndefined();
        });

        describe('of the page the list shows', () => {
            it('highlights it right away past the cap, with half a page on each side, and tells', async () => {
                const results = many(700);
                const highlightResults = highlighting();
                const { search } = await started(results, { highlightResults });
                await settleAll();
                const onHighlightsChange = vi.fn();
                search.onHighlightsChange.subscribe(onHighlightsChange);

                search.showPage(12, 50);
                await settleAll();

                expect(requestedIds(highlightResults).at(-1)).toEqual(ids(results.slice(575, 675)));
                expect(onHighlightsChange).toHaveBeenCalledWith(ids(results.slice(575, 675)));
                expect(search.highlightsOf('m574')).toBeUndefined();
                expect(search.highlightsOf('m674')).toBeDefined();
                expect(search.highlightsOf('m675')).toBeUndefined();
            });

            it('highlights a page shown before the search completes with the first results, before publishing', async () => {
                const results = many(500);
                const highlightResults = highlighting();
                const { search, finishInitialSearch } = searchWithUpdates(
                    results,
                    new Map(results.map((m) => [m.ID, m])),
                    { highlightResults }
                );
                let pageHighlightedWhenPublished: boolean[] = [];
                search.onResults.subscribe(() => {
                    pageHighlightedWhenPublished = ['m275', 'm374'].map((id) => {
                        return search.highlightsOf(id) !== undefined;
                    });
                });

                search.showPage(6, 50);
                await settle();
                await settle();

                expect(requestedIds(highlightResults)).toEqual([
                    [...ids(results.slice(275, 375)), ...ids(results.slice(0, 200))],
                ]);
                expect(pageHighlightedWhenPublished).toEqual([true, true]);
                expect(search.highlightsOf('m375')).toBeUndefined();

                finishInitialSearch();
                await search.done;
            });

            it('lets the preload go on with the rest, asking for no result twice', async () => {
                const results = many(700);
                const highlightResults = highlighting();
                const { search } = await started(results, { highlightResults });

                search.showPage(12, 50);
                search.showPage(12, 50);
                await settleAll();

                const requested = requestedIds(highlightResults).flat();
                expect(new Set(requested).size).toBe(requested.length);
                expect(requested).toEqual(expect.arrayContaining(ids(results.slice(200, 400))));
                expect(search.highlightsOf('m399')).toBeDefined();
                expect(search.highlightsOf('m600')).toBeDefined();
            });
        });

        it('highlights updated and added results again before publishing them', async () => {
            const highlightResults = highlighting();
            const { search, update, cache, onResults } = await started([timed('a', 1), timed('b', 2)], {
                highlightResults,
            });
            await settleAll();
            const onHighlightsChange = vi.fn();
            search.onHighlightsChange.subscribe(onHighlightsChange);
            highlightResults.mockImplementation(highlighting(2));
            cache.set('c', timed('c', 3));
            let whenPublished: (ResultHighlights | undefined)[] = [];
            onResults.mockImplementation(() => {
                whenPublished = ['a', 'b', 'c'].map((id) => {
                    return search.highlightsOf(id);
                });
            });

            update({ matched: ['a', 'c'] });
            await settleAll();

            expect(requestedIds(highlightResults).at(-1)).toEqual(['a', 'c']);
            expect(whenPublished).toEqual([highlightsFor('a', 2), highlightsFor('b', 1), highlightsFor('c', 2)]);
            expect(onHighlightsChange).toHaveBeenCalledWith(['a']);
        });

        it('drops the highlights of a removed result, and tells', async () => {
            const { search, update } = await started([timed('a', 1), timed('b', 2)], {
                highlightResults: highlighting(),
            });
            await settleAll();
            const onHighlightsChange = vi.fn();
            search.onHighlightsChange.subscribe(onHighlightsChange);

            update({ removed: ['a'] });
            await settleAll();

            expect(search.highlightsOf('a')).toBeUndefined();
            expect(search.highlightsOf('b')).toBeDefined();
            expect(onHighlightsChange).toHaveBeenCalledWith(['a']);
        });

        it('drops every highlight when it runs again, and highlights the new results before publishing', async () => {
            const highlightResults = highlighting();
            const { search, reportMissedUpdates, index, cache, onResults } = await started(
                [timed('a', 1), timed('b', 2)],
                { highlightResults }
            );
            await settleAll();
            const onHighlightsChange = vi.fn();
            search.onHighlightsChange.subscribe(onHighlightsChange);
            highlightResults.mockImplementation(highlighting(2));
            cache.set('c', timed('c', 3));
            index.ids = ['a', 'c'];
            let whenPublished: (ResultHighlights | undefined)[] = [];
            onResults.mockImplementation(() => {
                whenPublished = ['a', 'b', 'c'].map((id) => {
                    return search.highlightsOf(id);
                });
            });

            reportMissedUpdates();
            await settleAll();

            expect(whenPublished).toEqual([highlightsFor('a', 2), undefined, highlightsFor('c', 2)]);
            expect(onHighlightsChange.mock.calls[0][0].sort()).toEqual(['a', 'b']);
        });

        it('stops preloading and drops everything once disposed', async () => {
            const results = many(300);
            const highlightResults = highlighting();
            let resumePreload = () => {};
            const { search, finishInitialSearch } = searchWithUpdates(results, new Map(results.map((m) => [m.ID, m])), {
                highlightResults,
            });
            await settle();
            await settle();
            highlightResults.mockImplementationOnce(async (searchId: string, requests: HighlightRequest[]) => {
                await new Promise<void>((resolve) => {
                    resumePreload = resolve;
                });
                return highlighting()(searchId, requests);
            });
            const onHighlightsChange = vi.fn();
            search.onHighlightsChange.subscribe(onHighlightsChange);
            finishInitialSearch();
            await search.done;
            await settle();
            const calls = highlightResults.mock.calls.length;

            search.dispose();
            resumePreload();
            await settleAll();

            expect(highlightResults.mock.calls.length).toBe(calls);
            expect(search.highlightsOf('m0')).toBeUndefined();
            expect(search.highlightsOf('m200')).toBeUndefined();
            expect(onHighlightsChange).not.toHaveBeenCalled();
        });

        it('does not keep a reply requested before its result was invalidated', async () => {
            const results = many(201);
            const highlightResults = highlighting();
            let resumePreload = () => {};
            const { search, update, finishInitialSearch } = searchWithUpdates(
                results,
                new Map(results.map((m) => [m.ID, m])),
                { highlightResults }
            );
            await settle();
            await settle();
            highlightResults.mockImplementationOnce(async (searchId: string, requests: HighlightRequest[]) => {
                await new Promise<void>((resolve) => {
                    resumePreload = resolve;
                });
                return highlighting(1)(searchId, requests);
            });
            finishInitialSearch();
            await search.done;
            await settle();
            expect(requestedIds(highlightResults).at(-1)).toEqual(['m200']);

            highlightResults.mockImplementation(highlighting(2));
            update({ matched: ['m200'] });
            await settleAll();
            expect(search.highlightsOf('m200')).toEqual(highlightsFor('m200', 2));

            resumePreload();
            await settleAll();
            expect(search.highlightsOf('m200')).toEqual(highlightsFor('m200', 2));
        });

        it('keeps no highlights when the worker fails or has none, and still completes', async () => {
            const logger: Logger = {
                trace: vi.fn(),
                debug: vi.fn(),
                info: vi.fn(),
                warn: vi.fn(),
                error: vi.fn(),
                log: vi.fn(),
            };
            const highlightResults = vi.fn(async (): Promise<HighlightOutcome[]> => {
                throw new Error('no result set kept for this search');
            });
            const { search } = await started([timed('a', 1)], { highlightResults, logger });

            expect(await search.done).toBe('completed');
            expect(ids(search.results)).toEqual(['a']);
            expect(search.highlightsOf('a')).toBeUndefined();
            expect(logger.error).toHaveBeenCalled();
        });

        it('keeps no highlights for a result the worker has nothing for, and does not ask again', async () => {
            const highlightResults = vi.fn(async (_searchId: string, requests: HighlightRequest[]) => {
                return requests.map(({ id }): HighlightOutcome => {
                    return { id, kind: 'not-in-cache' };
                });
            });
            const { search } = await started([timed('a', 1)], { highlightResults });
            await settleAll();

            expect(search.highlightsOf('a')).toBeUndefined();
            expect(highlightResults).toHaveBeenCalledTimes(1);
        });

        it('keeps no highlights for a result the search holds no entry for, and does not add it or ask again', async () => {
            const addToResultSet = vi.fn(async () => {});
            const highlightResults = vi.fn(async (_searchId: string, requests: HighlightRequest[]) => {
                return requests.map(({ id }): HighlightOutcome => {
                    return { id, kind: 'no-entry' };
                });
            });
            const { search } = await started([timed('a', 1)], { highlightResults, addToResultSet });
            await settleAll();

            expect(search.highlightsOf('a')).toBeUndefined();
            expect(highlightResults).toHaveBeenCalledTimes(1);
            expect(addToResultSet).not.toHaveBeenCalled();
        });

        describe('of a message a live update added', () => {
            /** a worker that has no entry for `c` until it is added to the result set */
            const liveAdded = () => {
                let added = false;
                const dbLock = new TabLocalDatabaseLock();
                const runSearch = dbLock.runSearch.bind(dbLock);
                let lockHeld = false;
                vi.spyOn(dbLock, 'runSearch').mockImplementation(async (callback) => {
                    return runSearch(async () => {
                        lockHeld = true;
                        try {
                            await callback();
                        } finally {
                            lockHeld = false;
                        }
                    });
                });
                const addedUnderLock: boolean[] = [];
                const addToResultSet = vi.fn(async () => {
                    addedUnderLock.push(lockHeld);
                    added = true;
                });
                const highlightResults = vi.fn(async (_searchId: string, requests: HighlightRequest[]) => {
                    return requests.map(({ id }): HighlightOutcome => {
                        if (id === 'c' && !added) {
                            return { id, kind: 'no-entry' };
                        }
                        return { id, kind: 'highlighted', highlights: highlightsFor(id) };
                    });
                });
                return { dbLock, addToResultSet, addedUnderLock, highlightResults };
            };

            it('adds it to the result set under the search lock before highlighting, then publishes', async () => {
                const { dbLock, addToResultSet, addedUnderLock, highlightResults } = liveAdded();
                const { search, update, cache, onResults, workerSearch } = await started(
                    [timed('a', 1), timed('b', 2)],
                    { highlightResults, addToResultSet, dbLock }
                );
                await settleAll();
                const highlightCalls = highlightResults.mock.calls.length;
                cache.set('c', timed('c', 3));
                let whenPublished: ResultHighlights | undefined;
                onResults.mockImplementation(() => {
                    whenPublished = search.highlightsOf('c');
                });

                update({ matched: ['a', 'c'] });
                await settleAll();

                expect(addToResultSet).toHaveBeenCalledTimes(1);
                expect(addToResultSet).toHaveBeenCalledWith(workerSearch.mock.calls[0][0], [{ id: 'c', time: 3 }]);
                expect(addedUnderLock).toEqual([true]);
                expect(requestedIds(highlightResults).slice(highlightCalls)).toEqual([['a', 'c']]);
                expect(addToResultSet.mock.invocationCallOrder[0]).toBeLessThan(
                    highlightResults.mock.invocationCallOrder[highlightCalls]
                );
                expect(whenPublished).toEqual(highlightsFor('c'));
            });

            it('does not add a message an update only changed', async () => {
                const { dbLock, addToResultSet, highlightResults } = liveAdded();
                const { update } = await started([timed('a', 1)], { highlightResults, addToResultSet, dbLock });
                await settleAll();

                update({ matched: ['a'] });
                await settleAll();

                expect(addToResultSet).not.toHaveBeenCalled();
                expect(requestedIds(highlightResults).at(-1)).toEqual(['a']);
            });

            it('logs a failure to add it, and still highlights and publishes the update', async () => {
                const logger: Logger = {
                    trace: vi.fn(),
                    debug: vi.fn(),
                    info: vi.fn(),
                    warn: vi.fn(),
                    error: vi.fn(),
                    log: vi.fn(),
                };
                const { dbLock, highlightResults } = liveAdded();
                const addToResultSet = vi.fn(async () => {
                    throw new Error('no result set kept for this search');
                });
                const { search, update, cache, onResults } = await started([timed('a', 1)], {
                    highlightResults,
                    addToResultSet,
                    dbLock,
                    logger,
                });
                await settleAll();
                cache.set('c', timed('c', 3));
                onResults.mockClear();

                update({ matched: ['a', 'c'] });
                await settleAll();

                expect(logger.error).toHaveBeenCalledTimes(1);
                expect(onResults).toHaveBeenCalledTimes(1);
                expect(ids(search.results)).toEqual(['c', 'a']);
                expect(search.highlightsOf('a')).toEqual(highlightsFor('a'));
                expect(search.highlightsOf('c')).toBeUndefined();
            });
        });
    });
});
