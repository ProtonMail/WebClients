import { useCallback } from 'react';

import type { LogLevel } from '@protontech/logger/types';
import type { SeverityLevel } from '@sentry/browser';
import type { Primitive } from '@sentry/types';

import { ApiError } from '@proton/shared/lib/fetch/ApiError';
import { captureMessage, traceError } from '@proton/shared/lib/helpers/sentry';

import { useGetAnalyticsAttributes } from '../contexts/AnalyticsContext';
import { meetingLogger } from '../utils/meetingLogger';

type MeetCoreErrorResolver = (error: unknown) => string | undefined;

let resolveMeetCoreError: MeetCoreErrorResolver = () => undefined;

// This package is shared with apps that do not ship the meet-core wasm bundle, so it cannot import
// the error enum. The Meet app registers the resolver at bootstrap instead.
export const setMeetCoreErrorResolver = (resolver: MeetCoreErrorResolver) => {
    resolveMeetCoreError = resolver;
};

interface ReportMeetErrorOptions {
    level?: SeverityLevel;
    context?: Record<string, unknown>;
    fingerprint?: string[];
    tags?: Record<string, Primitive>;
}

export type ReportMeetError = (label: string, options?: ReportMeetErrorOptions | unknown) => void;

const isReportMeetErrorOptions = (options: unknown): options is ReportMeetErrorOptions =>
    !!options &&
    typeof options === 'object' &&
    ('context' in options || 'level' in options || 'fingerprint' in options || 'tags' in options);

const LOG_LEVEL_BY_SEVERITY: Record<SeverityLevel, LogLevel> = {
    fatal: 'error',
    error: 'error',
    warning: 'warn',
    log: 'info',
    info: 'info',
    debug: 'debug',
};

const getLoggerArgs = ({ error, ...extra }: Record<string, unknown> = {}) =>
    [error, Object.keys(extra).length > 0 ? extra : undefined].filter((arg) => arg !== undefined);

// We exclude ApiError from using traceError because they are filtered out if not.
const getReportableException = (payload: unknown) =>
    payload instanceof Error && !(payload instanceof ApiError) ? payload : undefined;

export const useMeetErrorReporting = () => {
    const getAnalyticsAttributes = useGetAnalyticsAttributes();

    const reportMeetError = useCallback<ReportMeetError>(
        (label, options) => {
            const {
                level = 'error',
                context,
                fingerprint,
                tags,
            }: ReportMeetErrorOptions = isReportMeetErrorOptions(options) ? options : { context: { error: options } };

            const meetCoreError = resolveMeetCoreError(context?.error);
            const reportLabel = meetCoreError ? `${label}: ${meetCoreError}` : label;
            const tagsWithAnalyticsAttributes = {
                ...getAnalyticsAttributes(),
                ...(meetCoreError && { meetCoreError }),
                ...tags,
                label,
            };

            meetingLogger[LOG_LEVEL_BY_SEVERITY[level]](reportLabel, ...getLoggerArgs(context), {
                tags: tagsWithAnalyticsAttributes,
            });

            const exception = getReportableException(context?.error);

            if (exception) {
                traceError(exception, {
                    level,
                    extra: context,
                    tags: tagsWithAnalyticsAttributes,
                    fingerprint: fingerprint ?? [reportLabel],
                });
                return;
            }

            captureMessage(reportLabel, {
                level,
                extra: context,
                fingerprint,
                tags: tagsWithAnalyticsAttributes,
            });
        },
        [getAnalyticsAttributes]
    );

    return { reportMeetError };
};
