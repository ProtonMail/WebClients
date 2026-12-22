import { getApiError, getApiErrorMessage, getIsConnectionIssue } from '@proton/shared/lib/api/helpers/apiErrorHelper';
import { SentryMailInitiatives, traceInitiativeError } from '@proton/shared/lib/helpers/sentry';

/**
 * Why a save to Drive failed. `serverMessage` and `driveMessage` are translated explanations to show as they are.
 * `shouldReport` is false when Drive failed from the connection or the server, or refused the request.
 */
export type SaveToDriveFailure =
    | { kind: 'driveFull' }
    | { kind: 'cannotDecrypt' }
    | { kind: 'mailRequestFailed'; serverMessage?: string }
    | { kind: 'driveFailed'; driveMessage?: string; shouldReport: boolean }
    | { kind: 'unexpected' };

/** Thrown by each step of a save to Drive that knows why it failed. */
export class SaveToDriveError extends Error {
    readonly failure: SaveToDriveFailure;

    constructor(failure: SaveToDriveFailure, cause?: unknown) {
        super(failure.kind, { cause });

        this.name = 'SaveToDriveError';
        this.failure = failure;
    }
}

/**
 * Sorts anything a save to Drive throws. An error that isn't a SaveToDriveError is Mail's request for the attachment
 * failing when it comes from the server or the connection, otherwise unexpected.
 */
export const getSaveToDriveFailure = (error: unknown): SaveToDriveFailure => {
    if (error instanceof SaveToDriveError) {
        return error.failure;
    }
    if (getApiError(error).status || getIsConnectionIssue(error)) {
        return { kind: 'mailRequestFailed', serverMessage: getApiErrorMessage(error) };
    }
    return { kind: 'unexpected' };
};

/** Server and connection failures aren't bugs, so only unexpected failures and Drive's own bugs are reported. */
export const getShouldReportSaveToDriveFailure = (failure: SaveToDriveFailure) => {
    return failure.kind === 'unexpected' || (failure.kind === 'driveFailed' && failure.shouldReport);
};

/** The error behind a failure, for its class name and code in the report. */
export const getSaveToDriveFailureCause = (error: unknown) => {
    return error instanceof SaveToDriveError ? error.cause : error;
};

/**
 * Reports a failure to Sentry without any error message or cause, which can carry user data such as the
 * attachment's name: only the kind of failure, the error's class name and a numeric code when there is one.
 */
export const reportSaveToDriveFailure = (reason: SaveToDriveFailure['kind'], cause: unknown) => {
    const errorName = cause instanceof Error ? cause.name : typeof cause;
    const code = (cause as { code?: unknown } | null | undefined)?.code;
    const errorCode = typeof code === 'number' ? code : undefined;

    traceInitiativeError(
        SentryMailInitiatives.SAVE_TO_DRIVE,
        new Error(`Save to Drive failed (${reason}, ${errorName})`),
        {
            tags: { reason },
            extra: { errorName, ...(errorCode !== undefined && { errorCode }) },
        }
    );
};
