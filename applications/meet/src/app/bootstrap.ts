import init, { App } from '@proton-meet/proton-meet-core';
import { createBrowserHistory } from 'history';

import { addressesThunk } from '@proton/account/addresses';
import * as bootstrap from '@proton/account/bootstrap';
import { bootstrapEvent } from '@proton/account/bootstrap/action';
import { serverEvent } from '@proton/account/eventLoop';
import { initEvent } from '@proton/account/init';
import { getDecryptedPersistedState } from '@proton/account/persist/helper';
import { userThunk } from '@proton/account/user';
import { userSettingsThunk } from '@proton/account/userSettings';
import { welcomeFlagsActions } from '@proton/account/welcomeFlags';
import type { NotificationsManager } from '@proton/app-context/notifications/manager';
import { setupGuestCrossStorage } from '@proton/cross-storage/account/guest';
import { FeatureCode } from '@proton/features/interface';
import { fetchFeatures } from '@proton/features/reducer';
import { setMeetCoreErrorResolver } from '@proton/meet/hooks/useMeetErrorReporting';
import { meetEventLoop } from '@proton/meet/store/meetEventLoop';
import { meetingsThunk } from '@proton/meet/store/slices/meetings';
import { userSettingsThunk as meetUserSettingsThunk } from '@proton/meet/store/slices/userSettings';
import type {
    MeetDispatch,
    MeetExtraThunkArguments,
    MeetState,
    MeetStore,
    MeetStoreExtensions,
} from '@proton/meet/store/store';
import { setupStore } from '@proton/meet/store/store';
import { initMeetTelemetry } from '@proton/meet/telemetry/meetTelemetry';
import { meetingLogger } from '@proton/meet/utils/meetingLogger';
import { startOffersDeliveryListener } from '@proton/offers-delivery/store/listener';
import { type OffersDeliveryState, offersDeliveryReducer } from '@proton/offers-delivery/store/slice';
import type { ApiWithListener } from '@proton/shared/lib/api/createApi';
import createApi from '@proton/shared/lib/api/createApi';
import { getSilentApi } from '@proton/shared/lib/api/helpers/customConfig';
import { getClientID } from '@proton/shared/lib/apps/helper';
import { type GeneratedLoggerKey, generateLoggerKey } from '@proton/shared/lib/authentication/loggerKey';
import { cleanupInactivePersistedSessions } from '@proton/shared/lib/authentication/persistedSessionHelper';
import {
    getPersistedSession,
    getPersistedSessions,
    registerSessionRemovalListener,
} from '@proton/shared/lib/authentication/persistedSessionStorage';
import { getAppVersionStr } from '@proton/shared/lib/fetch/headers';
import { captureMessage, traceError } from '@proton/shared/lib/helpers/sentry';
import { getBrowserLocale } from '@proton/shared/lib/i18n/helper';
import { loadLocales } from '@proton/shared/lib/i18n/loadLocale';
import type { ProtonConfig } from '@proton/shared/lib/interfaces/config';
import type { Unwrap } from '@proton/shared/lib/interfaces/utils';
import { telemetry } from '@proton/shared/lib/telemetry';
import { appMode } from '@proton/shared/lib/webpack.constants';
import { initElectronClassnames } from '@proton/theme/initElectronClassnames';
import noop from '@proton/utils/noop';

import { purgeUserRecordings } from './hooks/useMeetingRecorder/recordingStorage/purge';
import locales from './locales';
import { markBootstrapEnd, markBootstrapStart, measureLoadPhase, setWasmMode } from './telemetry/loadPerformance';
import { meetTelemetryConfig } from './telemetryConfig';
import { pruneOrphanBackgroundCaches, purgeUserBackgrounds } from './utils/customBackgrounds/purge';
import { clearStoredDevices } from './utils/deviceStorage';
import { clearDisabledRotatePersonalMeeting } from './utils/disableRotatePersonalMeeting';
import { getEntryRoute } from './utils/getEntryRoute';
import { getMaybeHasSessions } from './utils/getMaybeHasSessions';
import {
    MEET_LOGGER_NAME,
    deleteUnusedGuestLoggerDatabases,
    getGuestLoggerKey,
    holdGuestLoggerLock,
} from './utils/meetLogger';
import { openDesktopAppOnLoad } from './utils/openDesktopAppOnLoad';
import { sendLocaleToDesktopApp } from './utils/sendLocaleToDesktopApp';
import { startMeetingInfoPreload } from './utils/startMeetingInfoPreload';
import { installWaitingRoomCallbackNamespaces } from './utils/wasmUtils';
import { deferMeetCoreClient } from './wasm/DeferredMeetCoreClient';
import { DirectMeetCoreClient } from './wasm/DirectMeetCoreClient';
import type { MeetCoreClient } from './wasm/MeetCoreClient';
import { MeetCoreWorkerClient } from './wasm/MeetCoreWorkerClient';
import { compileMeetCoreWasm } from './wasm/compileMeetCoreWasm';
import { getMeetCoreErrorName } from './wasm/meetCoreError';
import type { MeetCoreInitParams } from './wasm/meetCoreWorkerProtocol';
import { MLS_LOG_CONTEXT, createMlsRelatedEventNamespace } from './wasm/mlsRelatedEventNamespace';

setMeetCoreErrorResolver(getMeetCoreErrorName);

const MEET_CORE_WORKER_FLAG = 'MeetCoreWorker';
const MEET_USE_CACHED_SERVER_TIME_FLAG = 'MeetUseCachedServerTime';
const MEET_USE_MESSAGE_QUEUES_FLAG = 'MeetUseMessageQueues';
const MEET_LOG_MLS_RELATED_EVENTS_FLAG = 'MeetLogMlsRelatedEvents';
const MEET_ROOM_POLICY_V2_FLAG = 'MeetRoomPolicyV2';
const MEET_HOST_ABSENT_ON_LEAVE_FLAG = 'MeetHostAbsentOnLeave';
const MEET_EXTENDED_TELEMETRY_FLAG = 'MeetExtendedTelemetry';

const getMeetCoreInitParams = (
    authentication: MeetExtraThunkArguments['authentication'],
    appVersion: string
): Omit<
    MeetCoreInitParams,
    | 'useCachedServerTime'
    | 'useMessageQueues'
    | 'logMlsRelatedEvents'
    | 'roomPolicyV2'
    | 'hostAbsentOnLeave'
    | 'wasmModule'
> => {
    const persistedSession = getPersistedSession(authentication.localID);
    const userId = persistedSession?.UserID ?? '';
    const uid = authentication.UID ?? '';

    const env = `${window.location.origin}/api`;
    const userAgent = navigator.userAgent;
    const dbPath = '';
    const host = `${window.location.host}/meet/api/`;

    return { env, appVersion, userAgent, dbPath, httpHost: host, wsHost: host, userId, uid };
};

const offersDeliveryExtension: MeetStoreExtensions<OffersDeliveryState> = {
    reducers: offersDeliveryReducer,
    startListening: (startListening) => startOffersDeliveryListener(startListening, { appReady: bootstrapEvent }),
};

const createDirectMeetCoreClient = async (params: MeetCoreInitParams): Promise<DirectMeetCoreClient> => {
    await init({ module_or_path: params.wasmModule });
    const app = await new App(
        params.env,
        params.appVersion,
        params.userAgent,
        params.dbPath,
        params.httpHost,
        params.wsHost,
        params.userId,
        params.uid
    );
    app.setUseCachedServerTime(params.useCachedServerTime);
    app.setUseMessageQueues(params.useMessageQueues);
    meetingLogger.info(`setUseMessageQueues(${params.useMessageQueues}) [direct]`);
    app.setRoomPolicyV2(params.roomPolicyV2);
    app.setHostAbsentOnLeave(params.hostAbsentOnLeave);

    // The worker client installs them in its own global scope on init, this is the direct equivalent.
    installWaitingRoomCallbackNamespaces();
    window.mlsRelatedEvent = createMlsRelatedEventNamespace(meetingLogger.withContext(MLS_LOG_CONTEXT).info);
    if (params.logMlsRelatedEvents) {
        app.setMlsRelatedEventHandler();
    }

    return new DirectMeetCoreClient(app);
};

const createWorkerMeetCoreClient = async (params: MeetCoreInitParams): Promise<MeetCoreWorkerClient> => {
    const workerClient = new MeetCoreWorkerClient();
    try {
        await workerClient.init(params);
        return workerClient;
    } catch (error) {
        workerClient.dispose();
        throw error;
    }
};

const initializeMeetCoreClient = async ({
    authentication,
    appVersion,
    meetCoreWorkerEnabled,
    useCachedServerTime,
    useMessageQueues,
    logMlsRelatedEvents,
    roomPolicyV2,
    hostAbsentOnLeave,
    meetCoreWasm,
}: {
    authentication: MeetExtraThunkArguments['authentication'];
    appVersion: string;
    meetCoreWorkerEnabled: boolean;
    useCachedServerTime: boolean;
    useMessageQueues: boolean;
    logMlsRelatedEvents: boolean;
    roomPolicyV2: boolean;
    hostAbsentOnLeave: boolean;
    meetCoreWasm: Promise<WebAssembly.Module>;
}): Promise<MeetCoreClient> => {
    const params = {
        ...getMeetCoreInitParams(authentication, appVersion),
        useCachedServerTime,
        useMessageQueues,
        logMlsRelatedEvents,
        roomPolicyV2,
        hostAbsentOnLeave,
        wasmModule: await meetCoreWasm,
    };

    if (!meetCoreWorkerEnabled) {
        return createDirectMeetCoreClient(params);
    }

    try {
        return await createWorkerMeetCoreClient(params);
    } catch (error) {
        captureMessage('Meet core worker init failed, falling back to direct meet core client', {
            level: 'error',
            extra: { error },
        });
        return createDirectMeetCoreClient(params);
    }
};

const createDeferredMeetCoreClient = (
    initializeClient: () => Promise<MeetCoreClient>,
    signal: AbortSignal | undefined
) => {
    const meetCoreClient = deferMeetCoreClient(async () => {
        try {
            const client = await measureLoadPhase('wasmInitMs', initializeClient());
            setWasmMode(client);
            return client;
        } catch (error) {
            captureMessage('Meet core client init failed', { level: 'error', extra: { error } });
            throw error;
        }
    });
    bootstrap.onAbort(signal, () => meetCoreClient.dispose());
    return meetCoreClient;
};

const getApis = (config: ProtonConfig) => {
    const api = createApi({ config });
    const silentApi = getSilentApi(api);

    return { api, silentApi };
};

const getSession = async ({ authentication, api }: Pick<MeetExtraThunkArguments, 'authentication' | 'api'>) => {
    const guestUrl = '/guest' + window.location.pathname + window.location.search + window.location.hash;

    const sessionResult = await bootstrap.loadSession({
        authentication,
        api,
        pathname: window.location.pathname,
        searchParams: new URLSearchParams(window.location.search),
        unauthenticatedReturnUrl:
            !window.location.pathname.includes('guest') && !window.location.pathname.includes('login')
                ? guestUrl
                : undefined,
    });

    return sessionResult;
};

const loadUserData = async (dispatch: MeetDispatch) => {
    // Not awaited: only feeds preferences, so a failure must not block the app.
    dispatch(meetUserSettingsThunk()).catch(noop);

    const [user, userSettings, features] = await Promise.all([
        dispatch(userThunk()),
        dispatch(userSettingsThunk()),
        dispatch(fetchFeatures([FeatureCode.EarlyAccessScope])),
    ]);

    dispatch(welcomeFlagsActions.initial(userSettings));

    bootstrap.enableTelemetryBasedOnUserSettings({ userSettings });
    const { localeCode } = await bootstrap.loadLocales({ userSettings, locales });
    sendLocaleToDesktopApp(localeCode);

    return { user, userSettings, earlyAccessScope: features[FeatureCode.EarlyAccessScope] };
};

const initializeLogger = ({
    api,
    unleashClient,
    appName,
    getLoggerKey,
}: Pick<MeetExtraThunkArguments, 'api' | 'unleashClient'> & {
    appName: ProtonConfig['APP_NAME'];
    getLoggerKey: () => Promise<GeneratedLoggerKey>;
}) => {
    if (unleashClient.isEnabled('MeetCollectLogsKillSwitch')) {
        return;
    }

    bootstrap
        .initLogger({
            api,
            unleashClient,
            appName,
            loggerName: MEET_LOGGER_NAME,
            getLoggerKey,
            apiErrorLogger: meetingLogger,
        })
        .then(async (initialized) => {
            if (!initialized) {
                return;
            }
            // Dynamic so that livekit-client stays out of the bootstrap chunk.
            const { forwardLiveKitLogsToLogger } = await import(
                /* webpackChunkName: "forwardLiveKitLogs" */ './utils/forwardLiveKitLogs'
            );
            forwardLiveKitLogsToLogger();
        })
        .catch(traceError);
};

const eventManagerSetup = ({
    eventManager,
    store,
    signal,
    unleashClient,
    meetEventManager,
}: {
    eventManager: MeetExtraThunkArguments['eventManager'];
    unleashClient: MeetExtraThunkArguments['unleashClient'];
    signal?: AbortSignal;
    store: MeetStore;
    meetEventManager: MeetExtraThunkArguments['meetEventManager'];
}) => {
    const unsubscribeEventManager = eventManager.subscribe((event) => {
        store.dispatch(serverEvent(event));
    });

    const unsubscribeMeetEventManager = meetEventManager?.subscribe(async (event) => {
        const promises: Promise<void>[] = [];
        store.dispatch(meetEventLoop({ event, promises }));
        await Promise.all(promises);
    });

    eventManager.start();
    meetEventManager.start();

    bootstrap.onAbort(signal, () => {
        unsubscribeEventManager();
        unsubscribeMeetEventManager();
        eventManager.reset();
        meetEventManager.reset();
        unleashClient.stop();
        store.unsubscribe();
    });
};

const initAppDependencies = async (
    config: ProtonConfig,
    authentication: MeetExtraThunkArguments['authentication']
): Promise<
    Omit<MeetExtraThunkArguments, 'config'> & {
        sessionResult: Unwrap<ReturnType<typeof bootstrap.loadSession<false>>>;
        appVersion: string;
    }
> => {
    const { api, silentApi } = getApis(config);

    const unleashClient = bootstrap.createUnleash({ api: silentApi });
    const sessionResult = await measureLoadPhase('sessionMs', getSession({ authentication, api }));

    const eventManager = bootstrap.eventManager({ api: silentApi });
    const meetEventManager = bootstrap.meetEventManager({ api: silentApi });

    const history = bootstrap.createHistory({ sessionResult, pathname: window.location.pathname });

    const appVersion = getAppVersionStr(getClientID(config.APP_NAME), config.APP_VERSION);

    return { api, authentication, unleashClient, eventManager, history, sessionResult, appVersion, meetEventManager };
};

const completeAppBootstrap = async ({
    api,
    store,
    authentication,
    unleashClient,
    eventManager,
    signal,
    config,
    sessionResult,
    history,
    appVersion,
    meetEventManager,
    meetCoreWasm,
}: MeetExtraThunkArguments & {
    signal?: AbortSignal;
    store: MeetStore;
    sessionResult: Unwrap<ReturnType<typeof bootstrap.loadSession<false>>>;
    notificationsManager: NotificationsManager;
    appVersion: string;
    meetCoreWasm: Promise<WebAssembly.Module>;
}) => {
    const dispatch = store.dispatch;

    if (sessionResult.session?.User) {
        dispatch(initEvent({ User: sessionResult.session.User }));
    }

    const cryptoPromise = measureLoadPhase(
        'cryptoInitMs',
        bootstrap.loadCrypto({ appName: config.APP_NAME, unleashClient })
    );

    startMeetingInfoPreload({ dispatch, cryptoReady: cryptoPromise });

    const route = getEntryRoute(window.location.pathname);
    if (route === 'dashboard' || route === 'start-free-meeting') {
        dispatch(meetingsThunk()).catch(noop);
    }

    const [userData] = await Promise.all([
        measureLoadPhase('sessionMs', loadUserData(dispatch)),
        cryptoPromise,
        measureLoadPhase('unleashMs', bootstrap.unleashReady({ unleashClient })).catch(noop),
        dispatch(addressesThunk()),
    ]);
    openDesktopAppOnLoad({ unleashClient, userId: userData.user.ID });
    initializeLogger({
        api,
        unleashClient,
        appName: config.APP_NAME,
        getLoggerKey: () => generateLoggerKey(authentication),
    });
    const meetCoreWorkerEnabled = unleashClient.isEnabled(MEET_CORE_WORKER_FLAG);
    const useCachedServerTime = unleashClient.isEnabled(MEET_USE_CACHED_SERVER_TIME_FLAG);
    const useMessageQueues = unleashClient.isEnabled(MEET_USE_MESSAGE_QUEUES_FLAG);
    const logMlsRelatedEvents = unleashClient.isEnabled(MEET_LOG_MLS_RELATED_EVENTS_FLAG);
    const roomPolicyV2 = unleashClient.isEnabled(MEET_ROOM_POLICY_V2_FLAG);
    const hostAbsentOnLeave = unleashClient.isEnabled(MEET_HOST_ABSENT_ON_LEAVE_FLAG);
    const meetCoreClient = createDeferredMeetCoreClient(
        () =>
            initializeMeetCoreClient({
                authentication,
                appVersion,
                meetCoreWorkerEnabled,
                useCachedServerTime,
                useMessageQueues,
                logMlsRelatedEvents,
                roomPolicyV2,
                hostAbsentOnLeave,
                meetCoreWasm,
            }),
        signal
    );

    if (!!userData.userSettings.Telemetry) {
        telemetry.init({
            config,
            uid: authentication.UID,
            ...meetTelemetryConfig,
        });
    }

    await bootstrap.postLoad({ appName: config.APP_NAME, authentication, ...userData, history });

    eventManagerSetup({ store, signal, eventManager, unleashClient, meetEventManager });

    dispatch(bootstrapEvent({ type: 'complete' }));

    registerSessionRemovalListener(async (persistedSession) => {
        clearStoredDevices();
        clearDisabledRotatePersonalMeeting();
        await purgeUserRecordings(persistedSession.UserID);
        await purgeUserBackgrounds(persistedSession.UserID);
    });

    void pruneOrphanBackgroundCaches();

    return { userData, meetCoreClient };
};

interface BootstrapParameters {
    config: ProtonConfig;
    signal?: AbortSignal;
    notificationsManager: NotificationsManager;
}

const executeBootstrapSteps = async ({
    config,
    signal,
    notificationsManager,
    authentication,
}: BootstrapParameters & Pick<MeetExtraThunkArguments, 'authentication'>) => {
    setupGuestCrossStorage({ appMode, appName: config.APP_NAME });

    const { sessionResult, appVersion, ...restServices } = await initAppDependencies(config, authentication);
    // After the session resolves, so a visitor redirected to account does not download it twice
    const meetCoreWasm = compileMeetCoreWasm();
    meetCoreWasm.catch(noop);

    initElectronClassnames();
    bootstrap.init({ config, authentication, locales });

    const persistedState = await getDecryptedPersistedState<Partial<MeetState>>({
        authentication,
        user: sessionResult.session?.User,
    });

    const store = setupStore({
        extraThunkArguments: {
            ...restServices,
            authentication,
            notificationsManager,
            config,
        },
        preloadedState: persistedState?.state,
        persist: true,
        extensions: offersDeliveryExtension,
    });

    initMeetTelemetry({
        api: restServices.api,
        getState: store.getState,
        isEnabled: () => restServices.unleashClient.isEnabled(MEET_EXTENDED_TELEMETRY_FLAG),
    });

    const { userData, meetCoreClient } = await completeAppBootstrap({
        ...restServices,
        authentication,
        notificationsManager,
        signal,
        store,
        config,
        sessionResult,
        appVersion,
        meetCoreWasm,
    });

    return {
        ...restServices,
        ...userData,
        store,
        authentication,
        meetCoreClient,
    };
};

export const bootstrapApp = async (parameters: BootstrapParameters) => {
    markBootstrapStart();

    const authentication = bootstrap.createAuthentication();

    const result = await bootstrap.wrap(
        { appName: parameters.config.APP_NAME, authentication },
        executeBootstrapSteps({ ...parameters, authentication })
    );

    markBootstrapEnd();

    return result;
};

const assertNoSessions = async (api: ApiWithListener) => {
    // First ensure all inactive persisted sessions are cleared.
    await cleanupInactivePersistedSessions({ api, persistedSessions: getPersistedSessions(), delay: 50 }).catch(noop);

    // No sessions, all good to proceed with guest.
    if (!getMaybeHasSessions()) {
        return;
    }

    const { pathname, search, hash } = window.location;
    const cleanPath = pathname.replace('/guest', '');

    // Redirect to join container so that the login logic proceeds.
    if (cleanPath.startsWith('/join')) {
        window.location.href = cleanPath + search + hash;
    } else {
        window.location.href = '/dashboard';
    }
    // Promise that never resolves to wait for the redirect.
    return new Promise(noop);
};

export const bootstrapGuestApp = async (
    config: ProtonConfig,
    notificationsManager: NotificationsManager,
    signal?: AbortSignal
) => {
    markBootstrapStart();

    const api = createApi({ config });

    api.addEventListener((event) => {
        if (event.type === 'notification') {
            notificationsManager.createNotification(event.payload);
            return true;
        }
        return false;
    });

    await assertNoSessions(api);
    const meetCoreWasm = compileMeetCoreWasm();
    meetCoreWasm.catch(noop);

    const authentication = bootstrap.createAuthentication({ initialAuth: false });
    bootstrap.init({ config, authentication, locales });

    const unauthenticatedApi = bootstrap.createUnauthenticatedApi(api);
    const unleashClient = bootstrap.createUnleash({ api: unauthenticatedApi.apiCallback });
    const appVersion = getAppVersionStr(getClientID(config.APP_NAME), config.APP_VERSION);

    telemetry.init({
        config,
        uid: authentication.UID,
        ...meetTelemetryConfig,
    });

    const unauthFlowPromise = measureLoadPhase('sessionMs', unauthenticatedApi.startUnAuthFlow());
    const unleashPromise = measureLoadPhase('unleashMs', unleashClient.start());
    const cryptoPromise = measureLoadPhase(
        'cryptoInitMs',
        bootstrap.loadCrypto({ appName: config.APP_NAME, unleashClient })
    );
    const localesPromise = loadLocales({ locale: getBrowserLocale(), locales, userSettings: undefined });

    const history = createBrowserHistory({ basename: '/guest' });

    const store = setupStore({
        extraThunkArguments: {
            api: unauthenticatedApi.apiCallback as ApiWithListener,
            authentication,
            unleashClient,
            config,
            history,
            eventManager: undefined as any,
            notificationsManager,
            meetEventManager: undefined as any,
        },
        extensions: offersDeliveryExtension,
    });

    initMeetTelemetry({
        api: unauthenticatedApi.apiCallback,
        getState: store.getState,
        isEnabled: () => unleashClient.isEnabled(MEET_EXTENDED_TELEMETRY_FLAG),
    });

    void unauthFlowPromise.then(
        () => startMeetingInfoPreload({ dispatch: store.dispatch, cryptoReady: cryptoPromise }),
        noop
    );

    const [meetCoreClient, , { localeCode }] = await Promise.all([
        unleashPromise.then(() => {
            openDesktopAppOnLoad({ unleashClient });

            initializeLogger({
                api,
                unleashClient,
                appName: config.APP_NAME,
                getLoggerKey: async () => {
                    const guestLoggerKey = await getGuestLoggerKey();
                    await holdGuestLoggerLock(guestLoggerKey.ID);
                    deleteUnusedGuestLoggerDatabases().catch(noop);
                    return guestLoggerKey;
                },
            });

            const meetCoreWorkerEnabled = unleashClient.isEnabled(MEET_CORE_WORKER_FLAG);
            const useCachedServerTime = unleashClient.isEnabled(MEET_USE_CACHED_SERVER_TIME_FLAG);
            const useMessageQueues = unleashClient.isEnabled(MEET_USE_MESSAGE_QUEUES_FLAG);
            const logMlsRelatedEvents = unleashClient.isEnabled(MEET_LOG_MLS_RELATED_EVENTS_FLAG);
            const roomPolicyV2 = unleashClient.isEnabled(MEET_ROOM_POLICY_V2_FLAG);
            const hostAbsentOnLeave = unleashClient.isEnabled(MEET_HOST_ABSENT_ON_LEAVE_FLAG);
            return createDeferredMeetCoreClient(
                () =>
                    initializeMeetCoreClient({
                        authentication,
                        appVersion,
                        meetCoreWorkerEnabled,
                        useCachedServerTime,
                        useMessageQueues,
                        logMlsRelatedEvents,
                        roomPolicyV2,
                        hostAbsentOnLeave,
                        meetCoreWasm,
                    }),
                signal
            );
        }),
        cryptoPromise,
        localesPromise,
        unauthFlowPromise,
    ]);
    sendLocaleToDesktopApp(localeCode);

    void pruneOrphanBackgroundCaches();

    markBootstrapEnd();

    return {
        authentication,
        store,
        unauthenticatedApi,
        driveApi: api,
        history,
        unleashClient,
        meetCoreClient,
    };
};
