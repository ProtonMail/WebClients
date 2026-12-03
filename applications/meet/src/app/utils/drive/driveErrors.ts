import { AbortError, ConnectionError, RateLimitedError, ServerError, ValidationError } from '@proton/drive/sdk';
import type { ReportMeetError } from '@proton/meet/hooks/useMeetErrorReporting';

export const isTransientDriveError = (error: unknown): boolean => {
    if (error instanceof ConnectionError || error instanceof RateLimitedError || error instanceof AbortError) {
        return true;
    }

    if (error instanceof ServerError) {
        return error.statusCode === undefined || error.statusCode >= 500;
    }

    return false;
};

// A missing or expired link or node is a ValidationError from the SDK (NotFoundAPIError, code 2501 and the like).
export const reportUnexpectedDriveError = (report: ReportMeetError, label: string, error: unknown) => {
    if (isTransientDriveError(error) || error instanceof ValidationError) {
        return;
    }

    report(label, {
        context: {
            errorName: error instanceof Error ? error.name : typeof error,
            errorCode: error instanceof Error && 'code' in error ? error.code : undefined,
        },
    });
};
