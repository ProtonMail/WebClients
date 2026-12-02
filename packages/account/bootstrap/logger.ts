import { type LogWriter, logger } from '@protontech/logger';
import { ALL_CONSOLE_LEVELS } from '@protontech/logger/constants';

import type { ApiWithListener } from '@proton/shared/lib/api/createApi';
import type { GeneratedLoggerKey } from '@proton/shared/lib/authentication/loggerKey';
import { registerSessionRemovalListener } from '@proton/shared/lib/authentication/persistedSessionStorage';
import type { APP_NAMES } from '@proton/shared/lib/constants';
import { isProduction, traceError } from '@proton/shared/lib/helpers/sentry';
import type { UnleashClient } from '@proton/unleash/UnleashClient';

interface InitLoggerOptions {
    api: ApiWithListener;
    unleashClient: UnleashClient;
    appName: APP_NAMES;
    loggerName: string;
    getLoggerKey: () => Promise<GeneratedLoggerKey>;
    /** Where API errors are written. Defaults to the root logger. */
    apiErrorLogger?: Pick<LogWriter, 'error'>;
}

/**
 * Starts the encrypted, session-bound logger when `CollectLogs` is enabled: logs API errors and clears the logs
 * on logout, since the key is bound to the session and they are unreadable afterwards anyway.
 *
 * Never rejects, so awaiting it cannot block startup. Resolves to whether the logger was initialized.
 * Lines logged before then are buffered by the logger.
 */
export const initLogger = async ({
    api,
    unleashClient,
    appName,
    loggerName,
    getLoggerKey,
    apiErrorLogger = logger,
}: InitLoggerOptions): Promise<boolean> => {
    if (!unleashClient.isEnabled('CollectLogs')) {
        return false;
    }

    api.addEventListener((event) => {
        if (event.type === 'api-error') {
            // Ping event can be noisy as they are triggered every 5000ms while offline
            const isPing = event.payload.apiInfo.url === 'tests/ping';
            if (!isPing) {
                apiErrorLogger.error(event.payload.apiInfo.url || 'unknown URL', event.payload);
            }
        }

        // Passive observer for all events, return false so we never claim to handle any of them.
        return false;
    });

    registerSessionRemovalListener(async () => {
        if (logger.isInitialized()) {
            await logger.clearLogs();
        }
    });

    try {
        const { key, ID } = await getLoggerKey();
        logger.initialize({
            encryptionKey: key,
            appName,
            loggerID: ID,
            loggerName,
            consoleLevels: isProduction(window.location.host) ? undefined : ALL_CONSOLE_LEVELS,
        });
        return true;
    } catch (error) {
        // eslint-disable-next-line no-console
        console.error('Failed to initialize the proton logger', error);
        traceError(error);
        return false;
    }
};
