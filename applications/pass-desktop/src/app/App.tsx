import { Router } from 'react-router-dom';

import { createHashHistory } from 'history';
import { c } from 'ttag';

import { Portal } from '@proton/atoms/Portal/Portal';
import ErrorBoundary from '@proton/components/containers/app/ErrorBoundary';
import StandardErrorPage from '@proton/components/containers/app/StandardErrorPage';
import ModalsChildren from '@proton/components/containers/modals/Children';
import ModalsProvider from '@proton/components/containers/modals/Provider';
import NotificationsChildren from '@proton/components/containers/notifications/Children';
import NotificationsProvider from '@proton/components/containers/notifications/Provider';
import { ContextMenuProvider } from '@proton/pass/components/ContextMenu/ContextMenuProvider';
import { AuthStoreProvider } from '@proton/pass/components/Core/AuthStoreProvider';
import { ConnectivityProvider } from '@proton/pass/components/Core/ConnectivityProvider';
import { Localized } from '@proton/pass/components/Core/Localized';
import type { PassCoreProviderProps } from '@proton/pass/components/Core/PassCoreProvider';
import { PassCoreProvider } from '@proton/pass/components/Core/PassCoreProvider';
import { PassExtensionLink } from '@proton/pass/components/Core/PassExtensionLink';
import { createPassThemeManager } from '@proton/pass/components/Layout/Theme/ThemeService';
import { NavigationProvider } from '@proton/pass/components/Navigation/NavigationProvider';
import { pushSettingsRoute } from '@proton/pass/components/Navigation/routing';
import { ClipboardProvider } from '@proton/pass/components/Settings/Clipboard/ClipboardProvider';
import { exposeApi } from '@proton/pass/lib/api/api';
import { createApi } from '@proton/pass/lib/api/factory';
import { createImageProxyHandler, imageResponsetoDataURL } from '@proton/pass/lib/api/images';
import { requestLiteFork } from '@proton/pass/lib/auth/lite';
import { getBiometricsStorageKey, inferBiometricsStorageKey } from '@proton/pass/lib/auth/lock/biometrics/utils';
import { respondToDesktopLockMessage } from '@proton/pass/lib/auth/lock/desktop/logic.desktop';
import { type AuthStore, createAuthStore, exposeAuthStore } from '@proton/pass/lib/auth/store';
import { exposePassCrypto } from '@proton/pass/lib/crypto';
import { createPassCrypto } from '@proton/pass/lib/crypto/pass-crypto';
import { generateKey, importSymmetricKey } from '@proton/pass/lib/crypto/utils/crypto-helpers';
import { createNativeAutofillService } from '@proton/pass/lib/native-autofill/service';
import { createNativeMessagingService } from '@proton/pass/lib/native-messaging/native-messaging.desktop';
import { createConnectivityService } from '@proton/pass/lib/network/connectivity.service';
import { generateTOTPCode } from '@proton/pass/lib/otp/otp';
import { QA_SERVICE } from '@proton/pass/lib/qa/service';
import { reportWasmCapability } from '@proton/pass/lib/rust/monitoring/report';
import { createTelemetryEvent } from '@proton/pass/lib/telemetry/utils';
import { getFirstUrl } from '@proton/pass/lib/urls/utils/autofill';
import { intoDomainImageHostname } from '@proton/pass/lib/urls/utils/utils';
import { itemAutofilled, itemEdit } from '@proton/pass/store/actions/creators/item';
import { selectItem, selectVisibleLoginItems } from '@proton/pass/store/selectors/items';
import { selectOrgPasskeyDisabled, selectOrgTOTPDisabled } from '@proton/pass/store/selectors/organization';
import { selectCanLoadDomainImages } from '@proton/pass/store/selectors/settings';
import { selectFeatureFlag } from '@proton/pass/store/selectors/user';
import { PassFeature } from '@proton/pass/types/api/features';
import { pipe } from '@proton/pass/utils/fp/pipe';
import createSecureSessionStorage from '@proton/shared/lib/authentication/createSecureSessionStorage';
import sentry from '@proton/shared/lib/helpers/sentry';

import { AppGuard } from 'proton-pass-web/app/AppGuard';
import { AuthServiceProvider } from 'proton-pass-web/app/Auth/AuthServiceProvider';
import { AuthSwitchProvider } from 'proton-pass-web/app/Auth/AuthSwitchProvider';
import { StoreProvider } from 'proton-pass-web/app/Store/StoreProvider';
import { store } from 'proton-pass-web/app/Store/store';
import { B2BEvents } from 'proton-pass-web/lib/b2b';
import { core } from 'proton-pass-web/lib/core';
import { i18n } from 'proton-pass-web/lib/i18n';
import { logStore } from 'proton-pass-web/lib/logger';
import { monitor } from 'proton-pass-web/lib/monitor';
import { settings } from 'proton-pass-web/lib/settings';
import { spotlightProxy as spotlight } from 'proton-pass-web/lib/spotlight';
import { sshAgent } from 'proton-pass-web/lib/ssh-agent';
import { telemetry } from 'proton-pass-web/lib/telemetry';
import { getTheme } from 'proton-pass-web/lib/theme';

import { toUnlockError } from '../lib/biometrics/unlock-error';
import { clipboard } from '../lib/clipboard';
import { PASS_CONFIG, SENTRY_CONFIG } from '../lib/env';
import { useBlurPasswordInputInBackground } from '../lib/hooks/useBlurPasswordInputInBackground';
import { useDesktopContextMenu } from '../lib/hooks/useDesktopContextMenu';
import { reportNativeMessagingInstallOnBoot } from '../lib/native-messaging/report-install';
import { installStorageFlush } from '../lib/storage/storage.view';
import { WelcomeScreen } from './Views/WelcomeScreen/WelcomeScreen';
import { isFirstLaunch } from './firstLaunch';
import locales from './locales';

import './app.scss';

installStorageFlush(window.ctxBridge);

if (ENV === 'development') QA_SERVICE?.init(localStorage);

const api = createApi({ config: PASS_CONFIG });
const authStore = exposeAuthStore(createAuthStore(createSecureSessionStorage()));
const connectivity = createConnectivityService({ api });
const history = createHashHistory();
const showWelcome = isFirstLaunch();
const imageProxy = createImageProxyHandler(api);

exposeApi(api);
exposePassCrypto(createPassCrypto(core, store));

sentry({ config: PASS_CONFIG, sentryConfig: SENTRY_CONFIG });
reportWasmCapability();

connectivity.init();

createNativeMessagingService(authStore, respondToDesktopLockMessage);
reportNativeMessagingInstallOnBoot();

const getDomainImage = async (domain: string, signal?: AbortSignal) => {
    const url = `${PASS_CONFIG.API_URL}/core/v4/images/logo?Domain=${domain}&Size=32&Mode=light&MaxScaleUpFactor=4`;
    const res = await imageProxy(url, signal);
    return imageResponsetoDataURL(res);
};

const getPassCoreProps = (): PassCoreProviderProps => ({
    config: PASS_CONFIG,
    connectivity,
    core,
    endpoint: 'desktop',
    i18n: i18n(locales),
    monitor,
    settings,
    spotlight,
    theme: createPassThemeManager({ getTheme }),

    generateOTP: (payload) => (payload.type === 'uri' ? generateTOTPCode(core, payload.totpUri) : null),

    supportsBiometrics: async () => window.ctxBridge?.canCheckPresence() ?? false,

    /** Declared by the bridge, which resolves it from the running OS. An absent
     * bridge resolves to `false`, the model that persists nothing. */
    biometricsKeyAppBound: window.ctxBridge?.biometricsKeyAppBound ?? false,

    /** Prompts Hello / Touch ID. Used by the biometric UI lock where no key is app-bound.
     * Resolves once verified, rejects with `UnlockDeclinedError` when the user dismisses
     * the prompt and with the platform message on any other failure. */
    promptBiometricsCheck: async () => {
        const ctxBridge = window.ctxBridge;
        if (!(await ctxBridge?.canCheckPresence())) {
            throw new Error(c('Error').t`Biometric authentication is not available`);
        }

        await ctxBridge!.checkPresence().catch(toUnlockError);
    },

    getBiometricsKey: async (store: AuthStore) => {
        const { storageKey, version } = inferBiometricsStorageKey(store);
        const secret = await window.ctxBridge?.getSecret(storageKey, version).catch(toUnlockError);
        return secret ?? null;
    },

    generateBiometricsKey: async () => {
        const keyBytes = generateKey();
        const biometricsStorageKey = getBiometricsStorageKey(authStore.getLocalID()!);
        await window.ctxBridge!.setSecret(biometricsStorageKey, keyBytes);
        return importSymmetricKey(keyBytes);
    },

    /** Removal never prompts — only reads are gesture-coupled. */
    removeBiometricsKey: async (store: AuthStore) => {
        await window.ctxBridge?.deleteSecret(inferBiometricsStorageKey(store).storageKey);
    },

    getDomainImage,
    getLogs: logStore.read,

    /** The browser may hold no valid web session: fork the app session so the
     * upgrade page opens on the lite checkout without a new sign-in. */
    getLiteForkSelector: async () =>
        selectFeatureFlag(PassFeature.PassLiteUpgrade)(store.getState())
            ? requestLiteFork(api).catch(() => null)
            : null,

    onLink: (url) => window.open(url, '_blank'),
    onTelemetry: pipe(createTelemetryEvent, telemetry.push),
    onB2BEvent: B2BEvents.push,

    openSettings: (page) => pushSettingsRoute(history, page),

    writeToClipboard: async (content, clipboardTTL) => {
        await clipboard.write(content);
        if (clipboardTTL && clipboardTTL > 0) clipboard.autoClear(clipboardTTL, content);
        return true;
    },

    isFirstLaunch,

    sshAgent,
    nativeAutofill:
        BUILD_TARGET === 'darwin'
            ? createNativeAutofillService({
                  bridge: window.ctxBridge!,
                  config: PASS_CONFIG,
                  datasource: {
                      getItem: (shareId, itemId) => selectItem<'login'>(shareId, itemId)(store.getState()),
                      getItems: () => selectVisibleLoginItems(store.getState()),
                      getItemIcon: async (item) => {
                          if (!selectCanLoadDomainImages(store.getState())) return;
                          const domain = intoDomainImageHostname(getFirstUrl(item.data.content.autofillUrls) ?? '');
                          if (domain) return getDomainImage(domain);
                      },
                      getPolicy: () => ({
                          totpDisabled: selectOrgTOTPDisabled(store.getState()),
                          passkeyDisabled: selectOrgPasskeyDisabled(store.getState()),
                      }),
                      isLocked: authStore.isLockExpired,
                      onItemAutofilled: async (item, update) => {
                          if (update) await store.asyncDispatch(itemEdit, update);
                          store.dispatch(itemAutofilled(item));
                      },
                      savePasskey: async (update) => (await store.asyncDispatch(itemEdit, update)).type === 'success',
                      onTelemetry: telemetry.push,
                  },
              })
            : null,
});

const passCoreProps = getPassCoreProps();

export const App = () => {
    useDesktopContextMenu();
    useBlurPasswordInputInBackground();

    return (
        <PassCoreProvider {...passCoreProps} wasm bridge={window.ctxBridge}>
            <ErrorBoundary component={<StandardErrorPage big />}>
                <NotificationsProvider>
                    <ModalsProvider>
                        <PassExtensionLink>
                            <ConnectivityProvider service={connectivity}>
                                <Router history={history}>
                                    <NavigationProvider>
                                        <AuthStoreProvider store={authStore}>
                                            <AuthSwitchProvider>
                                                <AuthServiceProvider connectivity={connectivity}>
                                                    <StoreProvider>
                                                        <ContextMenuProvider>
                                                            <Localized>
                                                                <ClipboardProvider>
                                                                    {showWelcome ? <WelcomeScreen /> : <AppGuard />}
                                                                </ClipboardProvider>
                                                            </Localized>
                                                            <Portal>
                                                                <ModalsChildren />
                                                                <NotificationsChildren />
                                                            </Portal>
                                                        </ContextMenuProvider>
                                                    </StoreProvider>
                                                </AuthServiceProvider>
                                            </AuthSwitchProvider>
                                        </AuthStoreProvider>
                                    </NavigationProvider>
                                </Router>
                            </ConnectivityProvider>
                        </PassExtensionLink>
                    </ModalsProvider>
                </NotificationsProvider>
            </ErrorBoundary>
        </PassCoreProvider>
    );
};
