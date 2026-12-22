import { flushSync } from 'react-dom';

import type { History, LocationDescriptorObject } from 'history';
import isDeepEqual from 'lodash/isEqual';
import type { ServiceWorkerClient } from 'proton-pass-web/app/ServiceWorker/client/client';
import { store } from 'proton-pass-web/app/Store/store';
import { deletePassDB } from 'proton-pass-web/lib/database';
import { logStore } from 'proton-pass-web/lib/logger';
import { spotlight } from 'proton-pass-web/lib/spotlight';
import { sshAgent } from 'proton-pass-web/lib/ssh-agent';
import { clearUserLocalData, getSessionKey, localGarbageCollect } from 'proton-pass-web/lib/storage';
import { telemetry } from 'proton-pass-web/lib/telemetry';
import { getThemeForLocalID } from 'proton-pass-web/lib/theme';
import { c } from 'ttag';

import type { CreateNotificationOptions } from '@proton/app-context/notifications/interfaces';
import type { AppStateService } from '@proton/pass/components/Core/AppStateManager';
import type { PassCoreContextValue } from '@proton/pass/components/Core/PassCoreProvider';
import {
    type AuthRouteState,
    getBootRedirection,
    getLocalPath,
    getRouteError,
} from '@proton/pass/components/Navigation/routing';
import { DEFAULT_LOCK_TTL } from '@proton/pass/constants';
import type { PassConfig } from '@proton/pass/hooks/usePassConfig';
import { api } from '@proton/pass/lib/api/api';
import { getIsSessionInvalid } from '@proton/pass/lib/api/utils';
import { extractOfflineComponents, getForkSecretKey, getStateKey } from '@proton/pass/lib/auth/fork';
import { biometricsLockAdapterFactory, generateBiometricsKey } from '@proton/pass/lib/auth/lock/biometrics/adapter';
import { deleteBiometricsKeyIfNotAppBound } from '@proton/pass/lib/auth/lock/biometrics/cleanup';
import { passwordLockAdapterFactory } from '@proton/pass/lib/auth/lock/password/adapter';
import { sessionLockAdapterFactory } from '@proton/pass/lib/auth/lock/session/adapter';
import { AppStatusFromLockMode, LockMode } from '@proton/pass/lib/auth/lock/types';
import {
    ReauthAction,
    decryptReauthLock,
    encryptReauthLock,
    isLockChangeReauth,
    isOfflinePasswordReauth,
} from '@proton/pass/lib/auth/reauth';
import { type AuthService, createAuthService as createCoreAuthService } from '@proton/pass/lib/auth/service';
import { getPersistedSessionKey } from '@proton/pass/lib/auth/session';
import { authStore } from '@proton/pass/lib/auth/store';
import type { AuthSwitchService } from '@proton/pass/lib/auth/switch';
import { getInitialLockedAppStatus } from '@proton/pass/lib/auth/utils';
import { getOfflineVerifier } from '@proton/pass/lib/cache/crypto';
import { clientBooted, clientOffline } from '@proton/pass/lib/client';
import type { ConnectivityService } from '@proton/pass/lib/network/connectivity.service';
import { ConnectivityStatus } from '@proton/pass/lib/network/connectivity.utils';
import { lockSync } from '@proton/pass/store/actions/creators/auth';
import {
    bootIntent,
    cacheCancel,
    offlineResume,
    stateDestroy,
    stopEventPolling,
} from '@proton/pass/store/actions/creators/client';
import { AuthMode } from '@proton/pass/types/api/api';
import type { MaybeNull } from '@proton/pass/types/utils';
import { AppStatus } from '@proton/pass/types/worker/state';
import { logger } from '@proton/pass/utils/logger';
import { objectHandler } from '@proton/pass/utils/object/handler';
import { getEpoch } from '@proton/pass/utils/time/epoch';
import { revoke } from '@proton/shared/lib/api/auth';
import { InvalidPersistentSessionError } from '@proton/shared/lib/authentication/error';
import {
    getBasename,
    getLocalIDFromPathname,
    stripLocalBasenameFromPathname,
} from '@proton/shared/lib/authentication/pathnameHelper';
import { APPS } from '@proton/shared/lib/constants';
import { binaryStringToUint8Array } from '@proton/shared/lib/helpers/encoding';
import { omit } from '@proton/shared/lib/helpers/object';
import { wait } from '@proton/shared/lib/helpers/promise';
import { setUID as setSentryUID } from '@proton/shared/lib/helpers/sentry';
import noop from '@proton/utils/noop';
import randomIntFromInterval from '@proton/utils/randomIntFromInterval';

import type { AuthScheduler } from './auth.scheduler';
import { createAuthScheduler } from './auth.scheduler';
import {
    clearPendingRevocations,
    getDefaultLocalID,
    getPendingRevocations,
    getPersistedLocalIDsForUserID,
    getPersistedSession,
    getPersistedSessions,
    setPendingRevocation,
} from './sessions';

type AuthServiceBindings = {
    app: AppStateService;
    authSwitch: AuthSwitchService;
    config: PassConfig;
    core: PassCoreContextValue;
    history: History<MaybeNull<AuthRouteState>>;
    sw: MaybeNull<ServiceWorkerClient>;
    connectivity: ConnectivityService;
    onNotification: (notification: CreateNotificationOptions) => void;
};

type WebAuthService = AuthService & {
    listen: () => () => void;
    scheduler: AuthScheduler;
};

export const createAuthService = ({
    app,
    authSwitch,
    config,
    core,
    connectivity,
    history,
    sw,
    onNotification,
}: AuthServiceBindings) => {
    const redirect = objectHandler(getBootRedirection(history.location));
    const scheduler = createAuthScheduler();

    /** Wraps `bootIntent` dispatch with a scheduler reset: any successful boot
     *  invalidates the offline-resume retry chain. Skips the dispatch when the
     *  app is already booted (offline-resume handles hydration). */
    const boot = (payload: Parameters<typeof bootIntent>[0]) => {
        scheduler.reset();
        if (!app.getState().booted) store.dispatch(bootIntent(payload));
    };

    const auth = createCoreAuthService({
        api,
        authStore,

        getMemorySession: (localID) => {
            if (authStore.hasSession(localID)) return authStore.getSession();
            return {};
        },

        getPersistedSession,

        onInit: async (options) => {
            if (DESKTOP_BUILD && core.isFirstLaunch?.()) return false;

            const sessions = getPersistedSessions();
            const garbagedLocalIDs = await localGarbageCollect(sessions).catch(noop);
            garbagedLocalIDs?.forEach(core.settings.clear);

            const activeLocalID = authStore.getLocalID();
            const pathLocalID = getLocalIDFromPathname(history.location.pathname);

            /** Clear auth store if URL `localID` was tampered with */
            const validLocalID = activeLocalID === pathLocalID;
            if (!validLocalID) authStore.clear();

            /** Clear auth store if active localID was garbage collected */
            if (activeLocalID !== undefined && garbagedLocalIDs?.includes(activeLocalID)) authStore.clear();

            /** Force lock unless: matching localID + valid unlocked session + online.
             * Allows bypassing locks on page refresh when localID is preserved.
             * The lock state is read from `getLocked`, not inferred from the
             * session validity (a missing `offlineKD`) */
            const validActiveSession = authStore.validSession(authStore.getSession()) && !authStore.getLocked();
            options.forceLock = options.forceLock ?? !(validLocalID && validActiveSession && connectivity.online);

            const localID = pathLocalID ?? authStore.getLocalID() ?? getDefaultLocalID(sessions);
            const error = getRouteError(history.location.search);

            if (error !== null) {
                redirect.set('pathname', '/');
                redirect.set('search', '');
                redirect.set('hash', '');
                const pathname = pathLocalID ? `/u/${pathLocalID}` : '/';
                app.setStatus(AppStatus.ERROR);
                history.replace({ search: '', pathname, state: { error } });
                return false;
            } else history.replace({ ...history.location, ...redirect.data, state: null });

            const persistedSession = await auth.config.getPersistedSession(localID);

            if (persistedSession) {
                /** Configure the authentication store partially in order to
                 * hydrate the userID and offline salts before resuming session. */
                authStore.setSession(persistedSession);

                /** Apply user preferences early */
                core.i18n.setLocale().catch(noop);
                const theme = await getThemeForLocalID(persistedSession.LocalID);
                if (theme) core.theme.setState(theme);

                const cookieUpgrade = authStore.shouldCookieUpgrade(persistedSession);
                const onlineAndSessionReady = connectivity.online && !cookieUpgrade;
                await authSwitch.sync({ revalidate: onlineAndSessionReady });

                if (onlineAndSessionReady) {
                    /** If no cookie upgrade is required, then the persisted session is now
                     * cookie-based. As such, if the user is online, resolve the `clientKey`
                     * as soon as possible in order to make an authenticated API call before
                     * applying the `forceLock` option. This allows detecting stale sessions
                     * before allowing the user to password unlock. */
                    await getPersistedSessionKey(api, authStore).catch((err) => {
                        app.setStatus(AppStatus.ERROR);
                        throw err;
                    });
                }
            }

            if (options.forceLock) {
                /** if we had an in-memory session - most likely due to a
                 * soft reload - clear the session lock token and offlineKD
                 * to force the user to unlock on boot */
                authStore.setLocked(false);
                authStore.setLockToken(undefined);
                authStore.setOfflineKD(undefined);

                const offline = !connectivity.online;
                const keyAppBound = Boolean(core.biometricsKeyAppBound);
                const initialLockedStatus = getInitialLockedAppStatus(authStore, { offline, keyAppBound });

                if (initialLockedStatus) {
                    authStore.setPassword(undefined);
                    app.setStatus(initialLockedStatus);
                    return false;
                }
            }

            const session = authStore.getSession();
            const loggedIn = await auth.resumeSession(localID, options);

            const offlineSession = !connectivity.online && authStore.hasSession();
            if (offlineSession) return loggedIn;

            const locked = authStore.getLocked();
            const validSession = authStore.validSession(session) && session.LocalID === localID;
            const autoFork = !loggedIn && !locked && pathLocalID !== undefined && !validSession;

            if (autoFork) {
                /* If the session could not be resumed from the LocalID from path,
                 * we are likely dealing with an app-switch request from another app.
                 * In this case, redirect to account through a fork request. On
                 * auto-fork tolerate `offline-bypass` for smoother UX. */
                void auth.requestFork({
                    app: APPS.PROTONPASS,
                    host: config.SSO_URL,
                    localID: pathLocalID,
                    promptType: 'offline-bypass',
                });
            }

            return loggedIn;
        },

        onLoginStart: () => {
            if (!app.getState().booted) app.setStatus(AppStatus.AUTHORIZING);
        },

        onLoginComplete: async (_, localID, reauth) => {
            scheduler.reset();
            app.setAuthorized(true);
            setSentryUID(authStore.getUID());

            /** Updates session timestamp to track last login, ensuring
             * this session loads first when opening new tabs */
            await auth.syncPersistedSession(localID, { lastUsedAt: getEpoch() });

            /** A resumed session proves the user can get back in online: safe to
             * delete legacy biometric key material at rest (not app-bound). */
            await deleteBiometricsKeyIfNotAppBound(auth, core);

            if (app.getState().booted) app.setStatus(AppStatus.READY);
            else {
                const route = ((): Partial<LocationDescriptorObject<MaybeNull<AuthRouteState>>> => {
                    const base = getBasename(localID) ?? '/';
                    switch (reauth?.type) {
                        case ReauthAction.EXPORT_CONFIRM:
                            return { pathname: base + '/settings', hash: 'export' };
                        case ReauthAction.PW_LOCK_SETUP:
                        case ReauthAction.BIOMETRICS_SETUP:
                            return { pathname: base + '/settings', hash: 'security' };
                        case ReauthAction.OFFLINE_SETUP:
                            return { pathname: base + '/settings', hash: 'general' };
                        default:
                            return {
                                pathname: base + stripLocalBasenameFromPathname(redirect.get('pathname')),
                                search: redirect.get('search'),
                                hash: redirect.get('hash'),
                            };
                    }
                })();

                history.replace({ ...history.location, ...route });
                app.setStatus(AppStatus.AUTHORIZED);
                boot({ reauth, offline: false });
            }
        },

        onLogoutStart: () => {
            /** These services use the LocalID from the authentication store
             * to index their storage keys in the web-app. We must trigger
             * their clean-up functions before the auth store is cleared
             * in the `onLogoutComplete` hook. */
            spotlight.reset();
            telemetry.stop();

            store.dispatch(cacheCancel());
            store.dispatch(stopEventPolling());
        },

        onLogoutComplete: async (userID, localID, broadcast) => {
            scheduler.reset();
            if (broadcast) sw?.send({ type: 'unauthorized', localID, broadcast });
            if (userID) deletePassDB(userID).catch(noop);

            if (localID !== undefined) {
                clearUserLocalData(localID);
                await core.settings.clear(localID);
            }

            await authSwitch.sync({ revalidate: false });
            await logStore.clear().catch(noop);

            setSentryUID(undefined);

            flushSync(() => {
                app.setBooted(false);
                app.setStatus(AppStatus.UNAUTHORIZED);
                app.setAuthorized(false);
            });

            store.dispatch(stateDestroy());
            core.theme.sync();

            history.replace('/');
        },

        onLogoutFailure: setPendingRevocation,

        onMissingScope: () => {
            flushSync(() => app.setStatus(AppStatus.MISSING_SCOPE));
            history.replace('/');
        },

        onForkConsumeStart: () => {
            /** Clear any previously-persisted session that survived the renderer
             * reload via secureSessionStorage. Otherwise the api wrapper auto-
             * injects the prior account's UID, overriding the explicit UID set
             * by consumeFork and breaking the new fork's /auth/refresh.
             * Scoped to the non-reauth path: reauth must preserve the live
             * authStore so SSO / two-password flows can resume against it. */
            authStore.clear();
            return auth.config.onLoginStart?.();
        },

        onForkConsumeComplete: async (session, { state }) => {
            const { offlineConfig, offlineKD, offlineVerifier, UserID, LocalID } = session;
            history.replace({ hash: '' }); /** removes selector from hash */

            try {
                const data = JSON.parse(sessionStorage.getItem(getStateKey(state))!);
                if ('pathname' in data && typeof data.pathname === 'string') redirect.set('pathname', data.pathname);
                if ('search' in data && typeof data.search === 'string') redirect.set('search', data.search);
                if ('hash' in data && typeof data.hash === 'string') redirect.set('hash', data.hash);
            } catch {
                redirect.set('pathname', '/');
                redirect.set('search', '');
                redirect.set('hash', '');
            }

            /** If any on-going persisted sessions are present for the forked
             * UserID session : delete them and wipe the local database. This
             * ensures incoming forks always take precedence */
            const localIDs = getPersistedLocalIDsForUserID(UserID);

            if (localIDs.length > 0) {
                logger.info(`[AuthServiceProvider] clearing sessions for user ${UserID}`);
                await deletePassDB(UserID).catch(noop);
                localIDs.forEach(clearUserLocalData);
            }

            sw?.send({ type: 'fork', localID: LocalID, userID: UserID, broadcast: true });

            /** Automatically create the password lock if we have the necessary
             * offline components when consuming the fork. Disabled for SSO users
             * as this would require using the backup password (bad UX) */
            if (offlineConfig && offlineKD && offlineVerifier) {
                if (!session.sso) {
                    logger.info('[AuthServiceProvider] Automatically creating password lock');
                    session.lockMode = LockMode.PASSWORD;
                    session.lockTTL = DEFAULT_LOCK_TTL;
                    authStore.setLockLastExtendTime(getEpoch());
                }
            }

            authStore.setSession(session);
            await authSwitch.sync({ revalidate: false });
        },

        onForkReauth: (fork, _, blob) =>
            auth.resumeSession(fork.localID, {
                reauth: fork.reauth,
                onComplete: async (userID, localID) => {
                    await authSwitch.sync({ revalidate: false });
                    const action = ReauthAction[fork.reauth.type];

                    try {
                        if (blob?.type === 'offline') {
                            const { offlineKeyPassword: password, offlineKeySalt: salt } = blob;
                            const { offlineKD, offlineConfig } = extractOfflineComponents(password, salt);
                            const offlineVerifier = await getOfflineVerifier(binaryStringToUint8Array(offlineKD));
                            authStore.setOfflineComponents({ offlineKD, offlineConfig, offlineVerifier });

                            switch (fork.reauth.type) {
                                case ReauthAction.PW_LOCK_SETUP: {
                                    const { pin, ttl } = await decryptReauthLock(fork.reauth.data, authStore);
                                    if (pin) await auth.deleteLock({ mode: LockMode.SESSION, pin });
                                    authStore.setLockMode(LockMode.PASSWORD);
                                    authStore.setLockTTL(ttl);
                                    break;
                                }
                                case ReauthAction.BIOMETRICS_SETUP: {
                                    const { pin, ttl } = await decryptReauthLock(fork.reauth.data, authStore);
                                    if (pin) await auth.deleteLock({ mode: LockMode.SESSION, pin });
                                    /** Mirrors the biometrics lock adapter: the envelope is only
                                     * generated where the OS store is bound to the app. */
                                    const encryptedOfflineKD = core.biometricsKeyAppBound
                                        ? await generateBiometricsKey(core, offlineKD)
                                        : undefined;
                                    authStore.setEncryptedOfflineKD(encryptedOfflineKD);
                                    authStore.setLockMode(LockMode.BIOMETRICS);
                                    authStore.setLockTTL(ttl);
                                    break;
                                }
                            }

                            await auth.persistSession();

                            /** Session has been persisted at this point so
                             * it's safe to mutate the `offlineEnabled` setting */
                            if (fork.reauth.type === ReauthAction.OFFLINE_SETUP) {
                                const localID = authStore.getLocalID();
                                const settings = await core.settings.resolve(localID);
                                await core.settings.sync({ ...settings, offlineEnabled: true }, localID);
                            }
                        } else if (isOfflinePasswordReauth(fork.reauth)) {
                            /** Ensure SSO backup password reauth has required
                             * offline components, otherwise throw an error */
                            throw new Error('Invalid fork reauth');
                        }
                    } catch (err) {
                        /** If there was a failure processing the `reauth` payload
                         * do not pass it to the default completion handler. This
                         * avoids triggering the reauth handlers after boot. */
                        logger.warn(`[AuthServiceProvider] Failed reauth for "${action}"`, err);
                        onNotification({ type: 'error', text: c('Warning').t`Identity could not be confirmed` });
                        return auth.config.onLoginComplete?.(userID, localID);
                    }

                    logger.info(`[AuthServiceProvider] Successful reauth for "${action}"`);
                    return auth.config.onLoginComplete?.(userID, localID, fork.reauth);
                },
            }),

        onForkInvalid: ({ reauth }) => {
            history.replace('/');
            /** If the reauth fork could not be consumed - reinitialize
             * the authentication service to resume the latest session */
            if (reauth) void auth.init({ forceLock: true, forcePersist: true });
        },

        onForkRequest: async ({ url, state, forkSecret }, data) => {
            const revokedUIDs = getPendingRevocations();

            /** When requesting a fork, attempt to revoke any pending sessions that were
             * flagged during offline mode. This ensures sessions revoked locally are
             * also revoked BE-side before proceeding with the request and forcing reauth. */
            for (const UID of revokedUIDs) {
                await api({ ...revoke(), sideEffects: false, auth: { type: AuthMode.COOKIE, UID } })
                    .then(() => logger.info(`[AuthServiceProvider] Revoked ${UID}`))
                    .catch(noop);
            }

            clearPendingRevocations();

            if (data?.type === 'reauth' && isLockChangeReauth(data.reauth)) {
                /** Encrypt the reauth payload in case we're attempting to
                 * mutate the lock-type after reauth (saved to session storage). */
                data.reauth.data = await encryptReauthLock(data.reauth.data, authStore);
            }

            const sessionState = JSON.stringify(data ?? redirect.data);
            sessionStorage.setItem(getStateKey(state), sessionState);
            if (forkSecret) sessionStorage.setItem(getForkSecretKey(state), forkSecret);

            /** Clear SSH keys before navigating to SSO */
            void sshAgent?.clear();

            window.location.replace(url);
        },

        onSessionEmpty: () => {
            history.replace('/');
            if (!app.getState().booted) app.setStatus(AppStatus.UNAUTHORIZED);
            else void auth.logout({ soft: true });
        },

        /** This retry handling is crucial to handle an edge case where the session might be
         * mutated by another tab while the same session is resumed multiple times. In the web
         * app, local key requests always follow a predictable order due to a queuing mechanism.
         * If the 'getPersistedSessionKey' call was queued by another tab updating the local key
         * and persisted session, this process prevents retries to ensure decryption of the most
         * recent session blob */
        onSessionInvalid: async (error, { localID, invalidSession, retry }) => {
            if (error instanceof InvalidPersistentSessionError) {
                await wait(randomIntFromInterval(0, 500));

                const persistedSession = await auth.config.getPersistedSession(localID);
                const shouldRetry = persistedSession && !isDeepEqual(persistedSession, invalidSession);
                if (shouldRetry) return retry(persistedSession);

                authStore.clear();
                localStorage.removeItem(getSessionKey(localID));
            }

            throw error;
        },

        onLocked: async (mode, localID, broadcast) => {
            if (broadcast) sw?.send({ type: 'locked', localID, mode, broadcast });

            /** The auto-lock can lock while nobody is there: no biometrics prompt until the window is shown again */
            if (clientBooted(app.getState().status)) {
                history.replace({ ...history.location, state: { skipAutoUnlock: true } });
            }

            flushSync(() => {
                app.setBooted(false);
                app.setStatus(AppStatusFromLockMode[mode]);
            });

            store.dispatch(stateDestroy());
            store.dispatch(cacheCancel());
            store.dispatch(stopEventPolling());

            history.replace({ ...history.location, pathname: getLocalPath() });
        },

        onUnlocked: async (mode, _, localID, offline) => {
            if (clientBooted(app.getState().status)) return;

            switch (mode) {
                case LockMode.SESSION:
                    await auth.resumeSession(localID, { retryable: false, unlocked: true });
                    break;
                case LockMode.PASSWORD:
                case LockMode.BIOMETRICS:
                    /** A password unlock proves the user knows it, notably on an offline
                     * boot where no session resume can: safe to delete legacy biometric
                     * key material at rest (not app-bound). */
                    if (mode === LockMode.PASSWORD) await deleteBiometricsKeyIfNotAppBound(auth, core);

                    if (offline) {
                        /** A biometric UI lock unlock yields no `offlineKD` after a cold
                         * boot, so there is nothing to decrypt the cache with: ask for the
                         * password rather than failing the offline boot. */
                        if (!authStore.hasOfflinePassword()) app.setStatus(AppStatus.PASSWORD_LOCKED);
                        else boot({ offline: true });
                    } else await auth.resumeSession(localID, { retryable: false, unlocked: true });
                    break;
            }
        },

        onLockUpdate: (lock, localID, broadcast) => {
            store.dispatch(lockSync(lock));

            if (broadcast) {
                switch (lock.mode) {
                    case LockMode.PASSWORD:
                    case LockMode.BIOMETRICS:
                    case LockMode.SESSION:
                        return sw?.send({ broadcast, localID, mode: lock.mode, type: 'locked' });
                    case LockMode.NONE:
                        return sw?.send({ broadcast, localID, mode: lock.mode, type: 'lock_deleted' });
                }
            }
        },

        onSessionPersist: (encrypted) => {
            localStorage.setItem(getSessionKey(authStore.getLocalID()), encrypted);

            /** Broadcast the session update to other tabs :
             * Sensitive components from the encrypted session blob are not synced.
             * Changes to security features (e.g., pin lock, password lock) should be
             * recomputed via explicit user action rather than auto-synced */
            const localID = authStore.getLocalID();
            const data = omit(authStore.getSession(), ['keyPassword', 'sessionLockToken', 'offlineKD']);

            sw?.send({ type: 'session', localID, data, broadcast: true });
        },

        onSessionFailure: async (options, err) => {
            logger.info('[AuthServiceProvider] Session resume failure');
            await api.idle();

            /** Only a definitively invalid session cancels the offline fallback: any other
             * failure keeps the offline unlock available. Classifying the failure instead
             * would require deciding which statuses mean "the API is down", which no status
             * list can answer for an outage shape we have not seen. */
            const sessionInvalid = getIsSessionInvalid(err);

            /** Advance the retry chain whenever we reached the network and the session
             * survived. Previously gated on `DOWNTIME`, which a rate-limited outage never
             * reaches since `connectivity` stays ONLINE. Having no network at all is the
             * one case that must not back off: the connectivity subscriber resets the
             * cooldown on reconnect and resumes immediately. */
            if (!sessionInvalid && connectivity.status !== ConnectivityStatus.OFFLINE) scheduler.attempt();

            /** Offline-booted: do not mutate app state on resume failures. */
            if (clientOffline(app.getState().status)) return;

            if (!app.getState().booted) {
                const canOfflineUnlock = !sessionInvalid && authStore.hasOfflineComponents();
                const unlocked = options.unlocked && authStore.validOfflineSession(authStore.getSession());

                /** If the user managed to unlock during the sequence but session resuming
                 * failed: fallback to offline booting. `unlocked: true` is set on `onUnlocked`  */
                if (canOfflineUnlock && unlocked) return boot({ offline: true });

                /** `offline: !sessionInvalid` is intentional: surface the offline lock screen
                 * even when `connectivity.online` is still true (handles flapping mid-resume,
                 * and rate-limited outages which never flip connectivity). */
                const lockedStatus = getInitialLockedAppStatus(authStore, {
                    offline: !sessionInvalid,
                    keyAppBound: Boolean(core.biometricsKeyAppBound),
                });
                app.setStatus(lockedStatus ?? AppStatus.ERROR);
                app.setBooted(false);
            }
        },

        onSessionRefresh: async (localID, data, broadcast) => {
            logger.info('[AuthServiceProvider] Session tokens have been refreshed');
            const persistedSession = await auth.config.getPersistedSession(localID);

            if (persistedSession) {
                const { AccessToken, RefreshTime, RefreshToken, cookies } = data;
                /* update the persisted session tokens without re-encrypting the
                 * session blob as session refresh may happen before a full login
                 * with a partially hydrated authentication store. */
                persistedSession.AccessToken = AccessToken;
                persistedSession.RefreshToken = RefreshToken;
                persistedSession.RefreshTime = RefreshTime;
                persistedSession.cookies = cookies;

                /** Session refresh handler bypasses `auth.config.onSessionPersist` callback.
                 * - Auth store updates AFTER session persistence, not before
                 * - Prevents stale auth store data if persistence fails
                 * - Order: persist -> broadcast -> auth store update
                 * Note: This design accommodates an edge case in core auth service
                 * related to extension handling. While this edge case doesn't impact
                 * the web-app directly, this approach ensures data consistency. */
                const refreshedSession = JSON.stringify(persistedSession);
                localStorage.setItem(getSessionKey(localID), refreshedSession);
                if (broadcast) sw?.send({ type: 'session', localID, data, broadcast });
            }
        },

        onNotification,
    }) as WebAuthService;

    auth.scheduler = scheduler;
    auth.registerLockAdapter(sessionLockAdapterFactory(auth));
    auth.registerLockAdapter(passwordLockAdapterFactory(auth));
    auth.registerLockAdapter(biometricsLockAdapterFactory(auth, core));

    /** Event-driven offline-resume: connectivity transitions dispatch through
     * the scheduler's cooldown. User gestures (visibility, desktop system wake)
     * bypass it via `onWake` & also re-syncs navigator state to recover from
     * events missed across system suspend. */
    auth.listen = () => {
        const tryOfflineResume = (throttle: boolean) => {
            if (clientOffline(app.getState().status) && connectivity.online) {
                if (throttle && scheduler.isThrottled()) return;
                const localID = authStore.getLocalID();
                if (localID !== undefined) store.dispatch(offlineResume.intent({ localID, silence: true }));
            }
        };

        const onWake = async () => {
            scheduler.reset();
            connectivity.syncNavigatorOnline(navigator.onLine);
            if (navigator.onLine && !connectivity.online) await connectivity.check();
            tryOfflineResume(false);
        };

        /** Connectivity service subscriber */
        const connectivityUnsub = connectivity.subscribe((evt) => {
            const navigatorOnline = evt.type === 'navigator-online';
            const apiOnline = evt.type === 'status' && evt.status === ConnectivityStatus.ONLINE;
            if (navigatorOnline || apiOnline) scheduler.reset();
            if (evt.type === 'status') tryOfflineResume(true);
        });

        /** Desktop-only system wake subscriber */
        const systemWakeUnsub = DESKTOP_BUILD ? window.ctxBridge?.onSystemWake(onWake) : undefined;

        /** Visibility-change handler */
        const onVisibilityChange = () => document.visibilityState === 'visible' && onWake();
        document.addEventListener('visibilitychange', onVisibilityChange);

        return () => {
            connectivityUnsub();
            systemWakeUnsub?.();
            document.removeEventListener('visibilitychange', onVisibilityChange);
        };
    };

    return auth;
};
