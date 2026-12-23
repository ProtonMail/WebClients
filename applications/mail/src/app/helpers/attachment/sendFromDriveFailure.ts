import { SentryMailInitiatives, traceInitiativeError } from '@proton/shared/lib/helpers/sentry';

import type { NotAttachedResult } from './pickedDriveFileResults';

/** `downloadFailed`: one file's download failed. `attachFailed`: an unexpected error stopped the whole Add. */
type SendFromDriveFailureReason = 'downloadFailed' | 'attachFailed';

/**
 * Reports a failure to Sentry without any error message or cause, which can carry user data such as the
 * file's name: only the error's class name and a numeric code when there is one.
 */
export const reportSendFromDriveFailure = (reason: SendFromDriveFailureReason, cause: unknown) => {
    const errorName = cause instanceof Error ? cause.name : typeof cause;
    const code = (cause as { code?: unknown } | null | undefined)?.code;
    const errorCode = typeof code === 'number' ? code : undefined;

    traceInitiativeError(
        SentryMailInitiatives.SEND_FROM_DRIVE,
        new Error(`Send from Drive failed (${reason}, ${errorName})`),
        {
            tags: { reason },
            extra: { errorName, ...(errorCode !== undefined && { errorCode }) },
        }
    );
};

/** Reports each failed download. Files that were too big aren't failures. */
export const reportFailedDownloads = (notAttached: NotAttachedResult[]) => {
    notAttached.forEach((result) => {
        if (result.status === 'failed') {
            reportSendFromDriveFailure('downloadFailed', result.cause);
        }
    });
};
