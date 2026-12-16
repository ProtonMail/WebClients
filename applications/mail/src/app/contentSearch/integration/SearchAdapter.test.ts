import createListeners from '@proton/shared/lib/helpers/listeners';

import type { MetricService } from '../metrics/MetricService';
import type { Search } from '../search/Search';
import type { SearchService } from '../search/SearchService';
import { SearchAdapter } from './SearchAdapter';

const fakeSearch = () => {
    const search = {
        onResults: createListeners<[any[]]>(),
        onError: createListeners<[Error]>(),
        onDisposed: createListeners<[]>(),
        onHighlightsChange: createListeners<[string[]]>(),
        done: new Promise(() => {}),
        results: undefined as any[] | undefined,
        canServe: vi.fn(() => true),
        dispose: vi.fn(),
        showPage: vi.fn(),
    };
    return search;
};

describe('SearchAdapter', () => {
    beforeEach(() => {
        vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
            cb(0);
            return 0;
        });
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('hands results streamed after reusing the search to the latest results callback', () => {
        const search = fakeSearch();
        const adapter = new SearchAdapter({
            searchService: { search: () => search as unknown as Search } as unknown as SearchService,
            metricService: {} as MetricService,
            esCallbacks: {
                getSearchParams: () => ({ isSearch: true, esSearchParams: {} }),
            } as any,
            onHighlightsChange: vi.fn(),
        });
        const first = vi.fn();
        const second = vi.fn();

        void adapter.encryptedSearch(first);
        search.results = [{ ID: 'a' }];
        void adapter.encryptedSearch(second);
        first.mockClear();
        second.mockClear();

        search.onResults.notify([{ ID: 'a' }, { ID: 'b' }]);

        expect(first).not.toHaveBeenCalled();
        expect(second).toHaveBeenCalledWith([{ ID: 'a' }, { ID: 'b' }]);
    });

    describe('highlights', () => {
        /** a search for `keyword`, that serves only that */
        const searchFor = (keyword: string) => {
            return {
                ...fakeSearch(),
                canServe: vi.fn((params: { keyword: string }) => {
                    return params.keyword === keyword;
                }),
            };
        };

        /** an adapter whose search service hands out `searches` in turn */
        const adapterWith = (searches: ReturnType<typeof searchFor>[]) => {
            const onHighlightsChange = vi.fn();
            let keyword = '';
            const queue = [...searches];
            const adapter = new SearchAdapter({
                searchService: {
                    search: () => {
                        return queue.shift() as unknown as Search;
                    },
                } as unknown as SearchService,
                metricService: {} as MetricService,
                esCallbacks: {
                    getSearchParams: () => {
                        return { isSearch: true, esSearchParams: { keyword } };
                    },
                } as any,
                onHighlightsChange,
            });
            return {
                adapter,
                onHighlightsChange,
                search: (next: string) => {
                    keyword = next;
                    void adapter.encryptedSearch(vi.fn());
                },
            };
        };

        it('tells when the current search changes, and forwards its highlight changes', () => {
            const search = searchFor('first');
            const { adapter, onHighlightsChange, search: runSearch } = adapterWith([search]);

            runSearch('first');
            expect(adapter.currentSearch).toBe(search);
            expect(onHighlightsChange).toHaveBeenCalledTimes(1);

            search.onHighlightsChange.notify(['a']);
            expect(onHighlightsChange).toHaveBeenCalledTimes(2);
        });

        it('shows the page the list shows on the current search, and on the next one', () => {
            const first = searchFor('first');
            const second = searchFor('second');
            const { adapter, search } = adapterWith([first, second]);

            adapter.showPage(2, 50);
            search('first');
            expect(first.showPage).toHaveBeenCalledWith(2, 50);

            adapter.showPage(3, 100);
            expect(first.showPage).toHaveBeenLastCalledWith(3, 100);

            search('second');
            expect(second.showPage).toHaveBeenCalledWith(3, 100);
        });

        it('moves to the highlights of a new search, and tells when the search goes away', () => {
            const first = searchFor('first');
            const second = searchFor('second');
            const { adapter, onHighlightsChange, search } = adapterWith([first, second]);
            search('first');

            search('second');
            expect(adapter.currentSearch).toBe(second);
            expect(onHighlightsChange).toHaveBeenCalledTimes(2);
            expect(first.onHighlightsChange.length()).toBe(0);

            first.onHighlightsChange.notify(['a']);
            expect(onHighlightsChange).toHaveBeenCalledTimes(2);
            second.onHighlightsChange.notify(['a']);
            expect(onHighlightsChange).toHaveBeenCalledTimes(3);

            adapter.leaveSearch();
            expect(adapter.currentSearch).toBeUndefined();
            expect(onHighlightsChange).toHaveBeenCalledTimes(4);
            expect(second.onHighlightsChange.length()).toBe(0);
        });
    });
});
