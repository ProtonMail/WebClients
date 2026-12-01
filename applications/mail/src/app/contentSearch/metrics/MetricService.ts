import type {
    ContentSearchEventStatus,
    ContentSearchIndexErrorKind,
} from '@proton/encrypted-search/models/contentSearchTelemetry';
import type { TelemetryReport } from '@proton/shared/lib/api/telemetry';
import { getIsBYOEAddress } from '@proton/shared/lib/helpers/address';
import { sendTelemetryReport } from '@proton/shared/lib/helpers/metrics';
import type { Address } from '@proton/shared/lib/interfaces/Address';
import type { Api } from '@proton/shared/lib/interfaces/Api';

import type { Logger } from '../utils/logger';
import type {
    ContentSearchEndReason,
    ContentSearchMailboxAddressType,
    ContentSearchResultAction,
    ContentSearchSessionActionType,
    ContentSearchVersion,
    SearchSession,
} from './interface';
import { type ContentSearchActionSurface, SEARCH_RESULT_SCROLLER_MODE } from './interface';
import {
    buildIndexCompletedPayload,
    buildQueryCompletedPayload,
    buildResultActionPayload,
    buildResultOpenedPayload,
    buildSearchSessionStartedPayload,
} from './telemetryEventBuilder';

const getMailboxAddressType = (addresses: Address[] | undefined): ContentSearchMailboxAddressType => {
    if (!addresses || !addresses.length) {
        return 'proton';
    }

    const byoeCount = addresses.filter(getIsBYOEAddress).length;

    if (byoeCount === 0) {
        return 'proton';
    }

    return byoeCount === addresses.length ? 'byoe' : 'mixed';
};

/**
 * Single entry point for content-search metrics
 */
export class MetricService {
    /** Set by `startMailboxIndexing`; `mailbox_index_completed`'s `durationMs` is measured from here. */
    private indexingStartedAt?: number;

    /** Set by `searchStarted`; `query_completed`'s `durationMs` is measured from here. */
    private searchStartedAt?: number;

    /** Refreshed per render by `useContentSearch` — for `mailbox_index_completed`'s `mailboxAddressType`. */
    public addresses: Address[] | undefined;

    /** The in-progress search session, if one was started — see `startSearchSession`/`endSearchSession`. */
    private session: SearchSession | undefined;

    constructor(
        private readonly api: Api,
        private readonly logger: Logger,
        private readonly searchVersion: ContentSearchVersion
    ) {}

    private recordFirstAction(type: ContentSearchSessionActionType) {
        if (!this.session || this.session.firstActionType !== undefined) {
            return;
        }

        this.logger.info('First action recorded');
        this.session.firstActionAt = Date.now();
        this.session.firstActionType = type;
    }

    private reportTelemetry(payload: TelemetryReport) {
        void sendTelemetryReport({
            ...payload,
            api: this.api,
            delay: true,
        });
    }

    private updateSession(mutate: (session: SearchSession) => void) {
        if (!this.session) {
            return;
        }
        mutate(this.session);
    }

    /** Call once, when indexing begins — see `onIndexingStarted` in `EncryptedSearchProvider` (v1 only for now). */
    startIndexing() {
        this.indexingStartedAt = Date.now();
    }

    /**
     * Call once when a search UI session begins — see `SearchService.search`. Closes any session
     * already in progress as `'newSearch'` first, so a caller starting one session after another can
     * never silently drop the previous one's telemetry.
     */
    startSearchSession() {
        this.endSearchSession('newSearch');
        this.logger.info('Search session started');
        this.session = {
            startedAt: Date.now(),
            hasResults: false,
            resultsOpened: 0,
            actionsPerformed: 0,
        };
    }

    /**
     * Call each time a search runs, including re-runs within the same session (pagination, sort,
     * filter) — `searchCompleted` measures from the most recent call.
     */
    searchStarted() {
        this.searchStartedAt = Date.now();
    }

    /**
     * Call when a started search never ran — e.g. there was no index yet and the query went to the
     * server. Drops the pending start and the session without reporting either: there is no content
     * search to report on.
     */
    searchCancelled() {
        this.logger.info('Search cancelled');
        this.searchStartedAt = undefined;
        this.session = undefined;
    }

    searchCompleted({
        hasResults,
        status,
        errorKind,
        resultCount,
    }: {
        hasResults: boolean;
        status: ContentSearchEventStatus;
        errorKind?: string;
        resultCount: number;
    }) {
        this.logger.info('Search completed');

        const endTime = Date.now();
        const startTime = this.searchStartedAt;

        this.searchStartedAt = undefined;

        this.updateSession((session) => {
            session.hasResults = hasResults;
            session.scrollerMode = SEARCH_RESULT_SCROLLER_MODE;
        });

        // Without a matching `searchStarted` there is no duration to report.
        if (startTime === undefined) {
            this.logger.warn('Search completed without a matching start, not reporting query_completed');
            return;
        }

        this.reportTelemetry(
            buildQueryCompletedPayload({
                hasResults,
                status,
                errorKind,
                resultCount,
                durationMs: endTime - startTime,
                startTime,
                endTime,
                searchVersion: this.searchVersion,
            })
        );
    }

    resultOpened({
        isFirstOpen,
        resultPosition,
        messageAgeDays,
    }: {
        isFirstOpen: boolean;
        resultPosition: number;
        messageAgeDays: number;
    }) {
        this.logger.info('Result opened');
        this.updateSession((session) => {
            session.resultsOpened += 1;
            session.actionsPerformed += 1;
            if (session.firstOpenedPosition === undefined) {
                session.firstOpenedPosition = resultPosition;
            }
            this.recordFirstAction('open');
        });

        this.reportTelemetry(
            buildResultOpenedPayload({
                isFirstOpen,
                resultPosition,
                messageAgeDays,
                searchVersion: this.searchVersion,
            })
        );
    }

    resultActionPerformed({
        action,
        actionSurface,
        resultPosition,
    }: {
        action: ContentSearchResultAction;
        actionSurface: ContentSearchActionSurface;
        resultPosition?: number;
    }) {
        this.logger.info('Result action performed');
        this.updateSession((session) => {
            session.actionsPerformed += 1;
            this.recordFirstAction(action);
        });

        this.reportTelemetry(
            buildResultActionPayload({
                action,
                actionSurface,
                searchVersion: this.searchVersion,
                resultPosition,
            })
        );
    }

    mailboxIndexCompleted({
        status,
        errorKind,
        totalMessagesIndexed,
        mailboxMessagesTotal,
    }: {
        status: ContentSearchEventStatus;
        errorKind?: ContentSearchIndexErrorKind;
        totalMessagesIndexed: number;
        mailboxMessagesTotal?: number;
    }) {
        this.logger.info('Mailbox index completed');

        const durationMs = this.indexingStartedAt !== undefined ? Date.now() - this.indexingStartedAt : 0;
        this.indexingStartedAt = undefined;

        this.reportTelemetry(
            buildIndexCompletedPayload({
                status,
                errorKind,
                totalMessagesIndexed,
                durationMs,
                mailboxMessagesTotal,
                mailboxAddressType: getMailboxAddressType(this.addresses),
                searchVersion: this.searchVersion,
            })
        );
    }

    /** Call once when the search UI session ends — see `EncryptedSearchProvider.endSearchSession`. */
    endSearchSession(endReason: ContentSearchEndReason) {
        if (!this.session) {
            return;
        }
        this.logger.info('Search session ended');

        const payload = buildSearchSessionStartedPayload({
            session: this.session,
            endReason,
            searchVersion: this.searchVersion,
        });

        this.session = undefined;

        this.reportTelemetry(payload);
    }
}
