// @vitest-environment happy-dom
import { logger } from '@protontech/logger';

import type { ApiListenerCallback, ApiWithListener } from '@proton/shared/lib/api/createApi';
import type { GeneratedLoggerKey } from '@proton/shared/lib/authentication/loggerKey';
import { registerSessionRemovalListener } from '@proton/shared/lib/authentication/persistedSessionStorage';
import { traceError } from '@proton/shared/lib/helpers/sentry';
import type { UnleashClient } from '@proton/unleash/UnleashClient';

import { initLogger } from './logger';

vi.mock('@protontech/logger', () => ({
    logger: { initialize: vi.fn(), error: vi.fn(), isInitialized: vi.fn(), clearLogs: vi.fn() },
}));
vi.mock('@proton/shared/lib/authentication/persistedSessionStorage', () => ({
    registerSessionRemovalListener: vi.fn(),
}));
vi.mock('@proton/shared/lib/helpers/sentry', () => ({ isProduction: () => true, traceError: vi.fn() }));

const loggerKey = { key: {}, ID: 'logger-id' } as GeneratedLoggerKey;

const setup = ({ collectLogs = true, getLoggerKey = () => Promise.resolve(loggerKey) } = {}) => {
    const listeners: ApiListenerCallback[] = [];
    const api = {
        addEventListener: (listener: ApiListenerCallback) => listeners.push(listener),
    } as unknown as ApiWithListener;
    const unleashClient = { isEnabled: (flag: string) => flag === 'CollectLogs' && collectLogs } as UnleashClient;
    const emitApiError = (url: string) =>
        listeners.forEach((listener) => listener({ type: 'api-error', payload: { apiInfo: { url } } } as any));

    const promise = initLogger({ api, unleashClient, appName: 'proton-mail', loggerName: 'mail', getLoggerKey });
    return { promise, listeners, emitApiError };
};

beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('initLogger', () => {
    it('does nothing when CollectLogs is disabled', async () => {
        const { promise, listeners } = setup({ collectLogs: false });

        expect(await promise).toBe(false);
        expect(logger.initialize).not.toHaveBeenCalled();
        expect(listeners).toHaveLength(0);
        expect(registerSessionRemovalListener).not.toHaveBeenCalled();
    });

    it('initializes the logger with the session key', async () => {
        const { promise } = setup();

        expect(await promise).toBe(true);
        expect(logger.initialize).toHaveBeenCalledWith({
            encryptionKey: loggerKey.key,
            appName: 'proton-mail',
            loggerID: 'logger-id',
            loggerName: 'mail',
            consoleLevels: undefined,
        });
    });

    it('logs API errors except offline pings', async () => {
        const { promise, emitApiError } = setup();
        await promise;

        emitApiError('tests/ping');
        emitApiError('core/v4/users');

        expect(logger.error).toHaveBeenCalledTimes(1);
        expect(logger.error).toHaveBeenCalledWith('core/v4/users', expect.anything());
    });

    it('clears the logs on logout', async () => {
        const { promise } = setup();
        await promise;
        vi.mocked(logger.isInitialized).mockReturnValue(true);

        await vi.mocked(registerSessionRemovalListener).mock.calls[0][0]({} as any);

        expect(logger.clearLogs).toHaveBeenCalled();
    });

    it('resolves to false instead of rejecting when the key cannot be generated', async () => {
        const error = new Error('no client key');
        const { promise } = setup({ getLoggerKey: () => Promise.reject(error) });

        expect(await promise).toBe(false);
        expect(logger.initialize).not.toHaveBeenCalled();
        expect(traceError).toHaveBeenCalledWith(error);
    });
});
