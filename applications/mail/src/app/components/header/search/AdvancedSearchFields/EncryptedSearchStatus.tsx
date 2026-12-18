import type { ReactNode } from 'react';

import { add } from 'date-fns';
import { c, msgid } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { Progress } from '@proton/atoms/Progress/Progress';
import type { ESIndexingState } from '@proton/encrypted-search/models/interfaces';
import { formatSimpleDate } from '@proton/mail-message/helpers/date';
import clsx from '@proton/utils/clsx';

import { useEncryptedSearchContext } from '../../../../containers/EncryptedSearchProvider';
import { isEncryptedSearchProgressShown, isEncryptedSearchSubtitleShown } from './encryptedSearchStatusHelpers';

interface Props {
    esIndexingProgressState: ESIndexingState;
    /** Without it, the download is only stopped by turning content search off. */
    canPause?: boolean;
}

function calculateEtaMessage(estimatedMinutes: number) {
    if (estimatedMinutes <= 1) {
        return c('Info').t`Estimated time remaining: Less than a minute`;
    } else if (estimatedMinutes === Infinity) {
        return c('Info').t`Estimating time remaining...`;
    } else {
        // translator: the variable is a positive integer (written in digits) always strictly bigger than 1
        return c('Info').ngettext(
            msgid`Estimated time remaining: ${estimatedMinutes} minute`,
            `Estimated time remaining: ${estimatedMinutes} minutes`,
            estimatedMinutes
        );
    }
}

/**
 * The indexing state shown under the content search toggle: the oldest indexed date when the
 * index is limited, or the download progress with pause and resume.
 */
const EncryptedSearchStatus = ({ esIndexingProgressState, canPause = true }: Props) => {
    const { enableContentSearch, esStatus, progressRecorderRef, pauseContentIndexing } = useEncryptedSearchContext();

    const { isEnablingContentSearch, isRefreshing, isContentIndexingPaused, contentIndexingDone, lastContentTime } =
        esStatus;

    const { esProgress, totalIndexingItems, estimatedMinutes, currentProgressValue } = esIndexingProgressState;

    const showProgress = isEncryptedSearchProgressShown(esStatus);
    const showSubTitleSection = isEncryptedSearchSubtitleShown(esStatus);
    let isEstimating = estimatedMinutes === 0 && (totalIndexingItems === 0 || esProgress !== totalIndexingItems);

    const progressFromBuildEvent = isRefreshing
        ? 0
        : Math.ceil((progressRecorderRef.current[0] / progressRecorderRef.current[1]) * 100);
    const progressValue = isEstimating ? progressFromBuildEvent : currentProgressValue;

    // Remove one day from limit because the last day in IndexedDB might not be complete
    const oldestDate = formatSimpleDate(add(new Date(lastContentTime), { days: 1 }));
    const subTitleSection = (
        // translator: the variable is a date, which is already localised
        <span className="color-weak mr-2">{c('Info').jt`For messages newer than ${oldestDate}`}</span>
    );

    const totalProgress = progressRecorderRef.current[1];
    const currentProgress = Math.min(esProgress, totalProgress);
    isEstimating ||= currentProgress === 0;
    let progressStatus: ReactNode = '';
    if (isContentIndexingPaused) {
        progressStatus = c('Info').t`Downloading paused`;
    } else if (isEstimating) {
        progressStatus = c('Info').t`Estimating time remaining...`;
    } else if (isRefreshing) {
        progressStatus = c('Info').t`Updating message content search...`;
    } else {
        // translator: currentProgress is a number representing the current message being fetched, totalProgress is the total number of message in the mailbox
        progressStatus = (
            <>
                <span className="mr-2">{c('Info').t`Message download status:`}</span>
                <span className="text-tabular-nums inline-block">
                    {c('Info').ngettext(
                        msgid`${currentProgress} out of ${totalProgress}`,
                        `${currentProgress} out of ${totalProgress}`,
                        totalProgress
                    )}
                </span>
            </>
        );
    }

    const etaMessage = calculateEtaMessage(estimatedMinutes);
    const progressBar = (
        <Progress
            value={progressValue || 0}
            aria-describedby="timeRemaining"
            className={clsx(['my-4 flex-1', isContentIndexingPaused ? 'progress-bar--disabled' : undefined])}
        />
    );
    const disablePauseResumeButton = contentIndexingDone && !isEnablingContentSearch;
    const showPauseResumeButton =
        canPause && showProgress && (!contentIndexingDone || isEnablingContentSearch) && !isRefreshing;
    const pauseResumeButton = isContentIndexingPaused ? (
        <Button
            shape="solid"
            color="norm"
            className="ml-4"
            onClick={() => enableContentSearch()}
            disabled={disablePauseResumeButton}
        >
            {c('Action').t`Resume`}
        </Button>
    ) : (
        <Button className="ml-4" onClick={pauseContentIndexing} disabled={disablePauseResumeButton}>
            {c('Action').t`Pause`}
        </Button>
    );

    return (
        <>
            {showSubTitleSection && <div className="mb-4">{subTitleSection}</div>}
            {showProgress && (
                <div className="mt-2 mb-4 flex flex-column">
                    <span
                        className="color-weak relative advanced-search-progress-status"
                        aria-live="polite"
                        aria-atomic="true"
                    >
                        {progressStatus}
                    </span>
                    <div className="flex justify-space-between">
                        {progressBar}
                        {showPauseResumeButton && pauseResumeButton}
                    </div>
                    <span
                        id="timeRemaining"
                        aria-live="polite"
                        aria-atomic="true"
                        className={clsx([
                            'color-weak relative advanced-search-time-remaining',
                            isEstimating || isContentIndexingPaused ? 'visibility-hidden' : undefined,
                        ])}
                    >
                        {etaMessage}
                    </span>
                </div>
            )}
        </>
    );
};

export default EncryptedSearchStatus;
