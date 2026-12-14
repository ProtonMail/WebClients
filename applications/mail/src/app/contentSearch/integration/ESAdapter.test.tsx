// @vitest-environment jsdom
// jsdom: happy-dom ranges extract nothing, so marks would come out empty
import type { JSX } from 'react';

import { render } from '@testing-library/react';

import type { ESCallbacks } from '@proton/encrypted-search/models/esCallbacks';
import type { NormalizedSearchParams } from '@proton/encrypted-search/models/mail';

import type { ESBaseMessage, ESMessageContent } from '../../models/encryptedSearch';
import type { IndexListener, IndexService } from '../indexation/IndexService';
import type { MetricService } from '../metrics/MetricService';
import type { Search } from '../search/Search';
import type { SearchService } from '../search/SearchService';
import type { ResultHighlights } from '../search/highlights';
import type { Logger } from '../utils/logger';
import { ESAdapter } from './ESAdapter';

const logger: Logger = {
    trace: vi.fn(),
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    log: vi.fn(),
};

/** An index service whose listener the test drives, with the historic pass finished or not. */
const fakeIndexService = (historicalFinished: boolean) => {
    let listener: IndexListener | undefined;
    const indexService = {
        subscribe: vi.fn((l: IndexListener) => {
            listener = l;
            return () => {};
        }),
        initialize: vi.fn().mockResolvedValue(undefined),
        isHistoricalFinished: vi.fn().mockResolvedValue(historicalFinished),
    } as unknown as IndexService;
    return {
        indexService,
        listener: () => {
            return listener!;
        },
    };
};

const setup = async (historicalFinished: boolean) => {
    const { indexService, listener } = fakeIndexService(historicalFinished);
    const updateESStatus = vi.fn();
    const updateESProgress = vi.fn();
    const notifyIndexingFailed = vi.fn();
    const adapter = new ESAdapter({
        searchService: {} as SearchService,
        indexService,
        metricService: {} as MetricService,
        esCallbacks: {} as ESCallbacks<ESBaseMessage, NormalizedSearchParams, ESMessageContent>,
        updateESStatus,
        updateESProgress,
        notifyIndexingFailed,
        logger,
        onHighlightsChange: vi.fn(),
    });
    await adapter.initializeES();
    if (historicalFinished) {
        listener().reportIndexComplete();
    }
    updateESStatus.mockClear();
    return { listener: listener(), updateESStatus, updateESProgress, notifyIndexingFailed };
};

const flushPromises = () => {
    return new Promise((resolve) => setTimeout(resolve, 0));
};

describe('ESAdapter', () => {
    describe('indexing errors', () => {
        it('reports the indexing as failed while the historic pass is unfinished', async () => {
            const { listener, updateESStatus, notifyIndexingFailed } = await setup(false);

            listener.reportError(new Error('metadata request failed'));
            await flushPromises();

            expect(updateESStatus).toHaveBeenCalledWith(expect.objectContaining({ contentIndexingDone: false }));
            expect(notifyIndexingFailed).toHaveBeenCalledTimes(1);
        });

        it('keeps search available when catch-up or a live update fails after the historic pass', async () => {
            const { listener, updateESStatus, notifyIndexingFailed } = await setup(true);

            listener.reportError(new Error('event request failed'));
            await flushPromises();

            expect(updateESStatus).not.toHaveBeenCalled();
            expect(notifyIndexingFailed).not.toHaveBeenCalled();
        });
    });

    describe('historic progress', () => {
        it('estimates the time remaining in a tab that only gets the progress, as one following the leader', async () => {
            const now = vi.spyOn(performance, 'now');
            const { listener, updateESProgress } = await setup(false);

            now.mockReturnValue(1_000);
            listener.reportHistoricProgress(100, 1000);
            now.mockReturnValue(61_000);
            listener.reportHistoricProgress(200, 1000);

            // 100 messages a minute, 800 to go
            expect(updateESProgress).toHaveBeenLastCalledWith(
                [200, 1000],
                expect.objectContaining({ esProgress: 200, totalIndexingItems: 1000, estimatedMinutes: 8 })
            );
            now.mockRestore();
        });
    });

    describe('highlighting', () => {
        const record: ResultHighlights = {
            subject: [
                { text: 'Your ', highlighted: false },
                { text: 'invoice', highlighted: true },
                { text: ' for March', highlighted: false },
            ],
            bodySnippet: {
                text: [
                    { text: '…pay the ', highlighted: false },
                    { text: 'invoice', highlighted: true },
                    { text: ' today', highlighted: false },
                ],
                matchCount: 3,
            },
            terms: { subject: ['invoice'], body: ['Invoice', 'invoice'], addresses: ['Billing'] },
        };

        /** an adapter showing a search with `keywords` whose only record is `record`, for `m1` */
        const highlightingAdapter = (
            { keywords, searching }: { keywords: string[] | undefined; searching: boolean } = {
                keywords: ['invoice'],
                searching: true,
            }
        ) => {
            const search = {
                onResults: { subscribe: vi.fn() },
                onError: { subscribe: vi.fn(() => vi.fn()) },
                onDisposed: { subscribe: vi.fn(() => vi.fn()) },
                onHighlightsChange: { subscribe: vi.fn(() => vi.fn()) },
                done: new Promise(() => {}),
                highlightsOf: (id: string) => {
                    return id === 'm1' ? record : undefined;
                },
            };
            const adapter = new ESAdapter({
                searchService: {
                    search: () => {
                        return search as unknown as Search;
                    },
                } as unknown as SearchService,
                indexService: fakeIndexService(true).indexService,
                metricService: {} as MetricService,
                esCallbacks: {
                    getSearchParams: () => {
                        return { isSearch: true, esSearchParams: {} };
                    },
                    getKeywords: () => {
                        return keywords;
                    },
                } as unknown as ESCallbacks<ESBaseMessage, NormalizedSearchParams, ESMessageContent>,
                updateESStatus: vi.fn(),
                updateESProgress: vi.fn(),
                notifyIndexingFailed: vi.fn(),
                logger,
                onHighlightsChange: vi.fn(),
            });
            if (searching) {
                void adapter.encryptedSearch(vi.fn());
            }
            return adapter;
        };

        const html = (element: JSX.Element) => {
            return render(element).container.innerHTML;
        };

        describe('shouldHighlight', () => {
            it('highlights a search with keywords', () => {
                expect(highlightingAdapter().shouldHighlight()).toBe(true);
            });

            it('does not highlight a search without keywords, as filters alone match nothing', () => {
                expect(highlightingAdapter({ keywords: undefined, searching: true }).shouldHighlight()).toBe(false);
                expect(highlightingAdapter({ keywords: [], searching: true }).shouldHighlight()).toBe(false);
            });

            it('does not highlight without a v2 search', () => {
                expect(highlightingAdapter({ keywords: ['invoice'], searching: false }).shouldHighlight()).toBe(false);
            });
        });

        describe('highlightMetadata', () => {
            it('shows the subject runs of the worker when they are of the same text', () => {
                const result = highlightingAdapter().highlightMetadata(
                    { id: 'm1', field: 'subject' },
                    'Your invoice for March',
                    true
                );

                expect(result.numOccurrences).toBe(1);
                expect(html(result.resultJSX)).toBe(
                    '<span><span>Your </span><mark class="text-bold">invoice</mark><span> for March</span></span>'
                );
            });

            it('marks the subject terms in another subject text, ignoring case', () => {
                const adapter = highlightingAdapter();
                const result = adapter.highlightMetadata({ id: 'm1', field: 'subject' }, 'Re: invoice');

                expect(result.numOccurrences).toBe(1);
                expect(render(result.resultJSX).container.querySelector('mark')?.textContent).toBe('invoice');
                expect(adapter.highlightMetadata({ id: 'm1', field: 'subject' }, 'Re: INVOICE').numOccurrences).toBe(1);
            });

            it('shows the body snippet and its match count, whatever text it is given', () => {
                const result = highlightingAdapter().highlightMetadata(
                    { id: 'm1', field: 'body' },
                    '<p>raw html</p>',
                    false,
                    true
                );

                expect(result.numOccurrences).toBe(3);
                expect(html(result.resultJSX)).toBe(
                    '<span><span>…pay the </span><mark class="">invoice</mark><span> today</span></span>'
                );
            });

            it('shows no body without a record', () => {
                const result = highlightingAdapter().highlightMetadata({ id: 'm2', field: 'body' }, 'body text');

                expect(result.numOccurrences).toBe(0);
                expect(html(result.resultJSX)).toBe('<span></span>');
            });

            it('marks the address terms in the shown address', () => {
                const result = highlightingAdapter().highlightMetadata({ id: 'm1', field: 'address' }, 'Billing Team');

                expect(result.numOccurrences).toBe(1);
                expect(render(result.resultJSX).container.querySelector('mark')?.textContent).toBe('Billing');
            });

            it('shows a one-time code, and any field without a record, as it is', () => {
                const adapter = highlightingAdapter();

                expect(html(adapter.highlightMetadata({ id: 'm1', field: 'oneTimeCode' }, '123456').resultJSX)).toBe(
                    '<span>123456</span>'
                );
                expect(html(adapter.highlightMetadata({ id: 'm2', field: 'subject' }, 'invoice').resultJSX)).toBe(
                    '<span>invoice</span>'
                );
                expect(html(adapter.highlightMetadata({ id: 'm2', field: 'address' }, 'Billing').resultJSX)).toBe(
                    '<span>Billing</span>'
                );
            });
        });

        describe('highlightString', () => {
            it('marks the body terms in the open message', () => {
                const content = '<p>Your Invoice is here, the invoice</p>';

                const result = highlightingAdapter().highlightString({ id: 'm1', field: 'body' }, content, true);

                expect(result).toContain(
                    '<p>Your <mark class="proton-search-highlight" data-auto-scroll="true">Invoice</mark> is here, ' +
                        'the <mark class="proton-search-highlight">invoice</mark></p>'
                );
            });

            it('leaves a message without a record as it is', () => {
                const content = '<p>Your invoice</p>';

                expect(highlightingAdapter().highlightString({ id: 'm2', field: 'body' }, content, true)).toBe(content);
            });
        });
    });
});
