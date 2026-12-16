import initText2HtmlWasm from '@protontech/mail-html-to-text-fast-wasm';
import type { Mock } from 'vitest';

import type { NormalizedSearchParams } from '@proton/encrypted-search/models/mail';
import type { Expression, ResultSet } from '@proton/proton-foundation-search';

import { initWasm } from '../../init';
import { IndexReader } from './IndexReader';
import { SearchSession } from './SearchSession';
import SearchWorker from './SearchWorker';
import { buildQuery } from './query';

vi.mock('../../init', () => ({ initWasm: vi.fn() }));
vi.mock('@protontech/mail-html-to-text-fast-wasm', () => {
    return { default: vi.fn() };
});
vi.mock('../../db/open', () => ({ openContentSearchDB: vi.fn() }));
vi.mock('../../engine/create', () => ({
    createMailSearchEngine: vi.fn(() => {
        return {
            free: vi.fn(),
            resultSet: vi.fn(() => {
                return { free: vi.fn() };
            }),
        };
    }),
}));
vi.mock('./SearchSession', () => ({
    SearchSession: vi.fn(function (this: { free: Mock; extend: Mock }) {
        this.free = vi.fn();
        this.extend = vi.fn();
    }),
}));
vi.mock('./query', () => ({ buildQuery: vi.fn() }));
vi.mock('./IndexReader', () => ({ IndexReader: vi.fn() }));

const IndexReaderMock = vi.mocked(IndexReader);

const startWorker = async (readerSearch: Mock) => {
    IndexReaderMock.mockImplementation(function () {
        return { search: readerSearch } as unknown as IndexReader;
    });
    const worker = new SearchWorker();
    await worker.init('user1', {} as CryptoKey, vi.fn());
    return worker;
};

const SearchSessionMock = vi.mocked(SearchSession);

/** the expressions `buildQuery` returns, and their clones, all to be freed */
const mockExpressions = () => {
    const expressions: { free: Mock }[] = [];
    const makeExpression = (): Expression => {
        const expression = {
            free: vi.fn(),
            clone: vi.fn(() => {
                return makeExpression();
            }),
        };
        expressions.push(expression);
        return expression as unknown as Expression;
    };
    vi.mocked(buildQuery).mockImplementation(makeExpression);
    return expressions;
};

const params = { sort: { sort: 'Time', desc: true } } as NormalizedSearchParams;

const flush = () => {
    return new Promise((resolve) => setTimeout(resolve, 0));
};

describe('SearchWorker.init', () => {
    it('loads the wasm of the engine and of html-to-text, which highlighting stages bodies with', async () => {
        await startWorker(vi.fn());

        expect(initWasm).toHaveBeenCalled();
        expect(initText2HtmlWasm).toHaveBeenCalled();
    });
});

describe('SearchWorker.getExpression', () => {
    it('returns the query of the params as a string, and frees it', () => {
        const free = vi.fn();
        vi.mocked(buildQuery).mockReturnValue({
            toString: () => 'hello AND labelId=L1',
            free,
        } as unknown as Expression);

        expect(new SearchWorker().getExpression(params)).toBe('hello AND labelId=L1');
        expect(buildQuery).toHaveBeenCalledWith(params);
        expect(free).toHaveBeenCalled();
    });
});

describe('SearchWorker.search', () => {
    it('resolves only once every result batch was delivered to the main thread', async () => {
        const worker = await startWorker(
            vi.fn(async (_exp, resultCallback: (results: string[]) => void) => {
                resultCallback(['a']);
                resultCallback(['b']);
            })
        );
        const deliveries: (() => void)[] = [];
        const resultCallback = vi.fn((_batch: { ids: string[] }) => {
            return new Promise<void>((resolve) => {
                deliveries.push(resolve);
            });
        });

        let isDone = false;
        const search = worker.search('search-1', params, resultCallback).then(() => {
            isDone = true;
        });
        await flush();

        expect(resultCallback.mock.calls).toEqual([[{ ids: ['a'] }], [{ ids: ['b'] }]]);
        expect(isDone).toBe(false);

        deliveries[0]();
        await flush();
        expect(isDone).toBe(false);

        deliveries[1]();
        await search;
        expect(isDone).toBe(true);
    });

    it('waits for the batches it already sent when a newer search aborts it', async () => {
        const readerSearch: Mock = vi.fn(async () => {});
        readerSearch.mockImplementationOnce(
            async (_exp: unknown, resultCallback: (results: string[]) => void, abortSignal: AbortSignal) => {
                resultCallback(['a']);
                await new Promise<void>((_resolve, reject) => {
                    abortSignal.addEventListener('abort', () => {
                        const error = new Error('aborted');
                        error.name = 'AbortError';
                        reject(error);
                    });
                });
            }
        );
        const worker = await startWorker(readerSearch);
        let resolveDelivery: () => void = () => {};
        const resultCallback = vi.fn((_batch: { ids: string[] }) => {
            return new Promise<void>((resolve) => {
                resolveDelivery = resolve;
            });
        });

        let isDone = false;
        const abortedSearch = worker.search('search-1', params, resultCallback).then(() => {
            isDone = true;
        });
        await flush();
        await worker.search('search-2', params, vi.fn());
        await flush();

        expect(resultCallback.mock.calls).toEqual([[{ ids: ['a'] }]]);
        expect(isDone).toBe(false);

        resolveDelivery();
        await abortedSearch;
        expect(isDone).toBe(true);
    });
});

describe('SearchWorker search sessions', () => {
    beforeEach(() => {
        SearchSessionMock.mockClear();
    });

    type KeptSession = { free: Mock; extend: Mock };

    const keptSession = (index: number) => {
        return SearchSessionMock.mock.instances[index] as unknown as KeptSession;
    };

    type Keep = ((results: ResultSet) => void) | undefined;

    const abortError = () => {
        const error = new Error('aborted');
        error.name = 'AbortError';
        return error;
    };

    /** a reader search that hands one bucket to `keep`, then waits until aborted */
    const waitsForAbort = async (
        _exp: unknown,
        _cb: unknown,
        abortSignal: AbortSignal,
        { keep }: { keep: Keep } = { keep: undefined }
    ) => {
        keep?.({ free: vi.fn() } as unknown as ResultSet);
        await new Promise<void>((_resolve, reject) => {
            abortSignal.addEventListener('abort', () => {
                reject(abortError());
            });
        });
    };

    it('keeps an empty result set with a copy of the query from the start, and frees it on release', async () => {
        const expressions = mockExpressions();
        let sessionsWhileRunning = 0;
        const readerSearch = vi.fn(async () => {
            sessionsWhileRunning = SearchSessionMock.mock.instances.length;
        });
        const worker = await startWorker(readerSearch);

        await worker.search('search-1', params, vi.fn(), { keepForHighlighting: true });

        expect(readerSearch).toHaveBeenCalledWith(expect.anything(), expect.any(Function), expect.any(AbortSignal), {
            oldestFirst: false,
            keep: expect.any(Function),
        });
        expect(sessionsWhileRunning).toBe(1);
        expect(SearchSessionMock).toHaveBeenCalledWith({ free: expect.any(Function) }, expressions[1]);
        expect(expressions[1].free).not.toHaveBeenCalled();

        worker.releaseSearch('search-1');
        expect(keptSession(0).free).toHaveBeenCalledTimes(1);
        worker.releaseSearch('search-1');
        expect(keptSession(0).free).toHaveBeenCalledTimes(1);
    });

    it('grows the kept set with each batch while the search runs', async () => {
        mockExpressions();
        const first = { free: vi.fn() } as unknown as ResultSet;
        let finish = () => {};
        const readerSearch = vi.fn(async (_exp, cb: (ids: string[]) => void, _signal, { keep }: { keep: Keep }) => {
            cb(['a']);
            keep?.(first);
            await new Promise<void>((resolve) => {
                finish = resolve;
            });
        });
        const worker = await startWorker(readerSearch);

        const search = worker.search(
            'search-1',
            params,
            vi.fn(async () => {}),
            { keepForHighlighting: true }
        );
        await flush();

        expect(keptSession(0).extend).toHaveBeenCalledWith(first);
        expect(keptSession(0).free).not.toHaveBeenCalled();

        finish();
        await search;
        expect(keptSession(0).free).not.toHaveBeenCalled();
    });

    it('frees the batches found after the search was released while running', async () => {
        mockExpressions();
        const later = { free: vi.fn() };
        let findMore = () => {};
        const readerSearch = vi.fn(async (_exp, _cb, _signal, { keep }: { keep: Keep }) => {
            await new Promise<void>((resolve) => {
                findMore = resolve;
            });
            keep?.(later as unknown as ResultSet);
        });
        const worker = await startWorker(readerSearch);

        const search = worker.search('search-1', params, vi.fn(), { keepForHighlighting: true });
        await flush();
        worker.releaseSearch('search-1');
        findMore();
        await search;

        expect(keptSession(0).free).toHaveBeenCalledTimes(1);
        expect(keptSession(0).extend).not.toHaveBeenCalled();
        expect(later.free).toHaveBeenCalled();
    });

    it('keeps nothing without keepForHighlighting', async () => {
        const expressions = mockExpressions();
        const readerSearch = vi.fn(async () => {});
        const worker = await startWorker(readerSearch);

        await worker.search('search-1', params, vi.fn());

        expect(readerSearch.mock.calls[0]).toContainEqual({ oldestFirst: false, keep: undefined });
        expect(SearchSessionMock).not.toHaveBeenCalled();
        expect(expressions).toHaveLength(1);
    });

    it('frees and forgets what an aborted search kept', async () => {
        const expressions = mockExpressions();
        const readerSearch: Mock = vi.fn(async () => {});
        readerSearch.mockImplementationOnce(waitsForAbort);
        const worker = await startWorker(readerSearch);

        const aborted = worker.search('search-1', params, vi.fn(), { keepForHighlighting: true });
        await flush();
        await worker.search('search-2', params, vi.fn(), { keepForHighlighting: true });
        await aborted;

        expect(SearchSessionMock).toHaveBeenCalledTimes(2);
        expect(SearchSessionMock.mock.calls[0][1]).toBe(expressions[1]);
        expect(keptSession(0).free).toHaveBeenCalledTimes(1);
        expect(keptSession(1).free).not.toHaveBeenCalled();
        worker.releaseSearch('search-1');
        expect(keptSession(0).free).toHaveBeenCalledTimes(1);
    });

    it('frees and forgets what a failed search kept, and throws', async () => {
        mockExpressions();
        const worker = await startWorker(
            vi.fn(async () => {
                throw new Error('the index changed');
            })
        );

        await expect(worker.search('search-1', params, vi.fn(), { keepForHighlighting: true })).rejects.toThrow(
            'the index changed'
        );

        expect(keptSession(0).free).toHaveBeenCalledTimes(1);
        worker.releaseSearch('search-1');
        expect(keptSession(0).free).toHaveBeenCalledTimes(1);
    });

    it('replaces the set kept under the same id when the new search starts', async () => {
        mockExpressions();
        const readerSearch: Mock = vi.fn(async () => {});
        let freedWhenSecondStarted: number | undefined;
        readerSearch.mockImplementationOnce(async () => {});
        readerSearch.mockImplementationOnce(async () => {
            freedWhenSecondStarted = keptSession(0).free.mock.calls.length;
        });
        const worker = await startWorker(readerSearch);

        await worker.search('search-1', params, vi.fn(), { keepForHighlighting: true });
        await worker.search('search-1', params, vi.fn(), { keepForHighlighting: true });

        expect(freedWhenSecondStarted).toBe(1);
        expect(keptSession(1).free).not.toHaveBeenCalled();
    });

    it('frees the kept sets when initialized again, as they belong to the previous engine', async () => {
        mockExpressions();
        const worker = await startWorker(vi.fn(async () => {}));
        await worker.search('search-1', params, vi.fn(), { keepForHighlighting: true });

        await worker.init('user1', {} as CryptoKey, vi.fn());

        expect(keptSession(0).free).toHaveBeenCalledTimes(1);
        worker.releaseSearch('search-1');
        expect(keptSession(0).free).toHaveBeenCalledTimes(1);
    });

    it('frees the oldest kept set past the limit', async () => {
        mockExpressions();
        const worker = await startWorker(vi.fn(async () => {}));

        for (const searchId of ['a', 'b', 'c', 'd', 'e']) {
            await worker.search(searchId, params, vi.fn(), { keepForHighlighting: true });
        }

        expect(keptSession(0).free).toHaveBeenCalled();
        expect(
            [1, 2, 3, 4].map((index) => {
                return keptSession(index).free.mock.calls.length;
            })
        ).toEqual([0, 0, 0, 0]);
    });
});
