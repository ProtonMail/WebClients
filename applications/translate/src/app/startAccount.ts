/**
 * The rest of starting a signed-in session, once one is found (`bootstrapAccount.ts`): feature flags, the account
 * store, the user, the crypto worker and the event loop. It is loaded only then: visitors who aren't signed in don't
 * need it.
 */
import * as bootstrap from '@proton/account/bootstrap';
import { bootstrapEvent } from '@proton/account/bootstrap/action';
import { coreEventLoopV6 } from '@proton/account/coreEventLoop';
import { initEvent } from '@proton/account/init';
import { userThunk } from '@proton/account/user';
import { userSettingsThunk } from '@proton/account/userSettings';
import type { ApiWithListener } from '@proton/shared/lib/api/createApi';
import { getSilentApi } from '@proton/shared/lib/api/helpers/customConfig';
import type { AuthenticationStore } from '@proton/shared/lib/authentication/createAuthenticationStore';
import type { ProtonConfig } from '@proton/shared/lib/interfaces/config';
import noop from '@proton/utils/noop';

import locales from './locales';
import { extendStore, setupAccountStore } from './store/accountStore';

export const startAccount = async ({
    config,
    api,
    authentication,
    sessionResult,
    pathname,
}: {
    config: ProtonConfig;
    api: ApiWithListener;
    authentication: AuthenticationStore;
    sessionResult: Awaited<ReturnType<typeof bootstrap.loadSession>>;
    pathname: string;
}) => {
    const appName = config.APP_NAME;
    const silentApi = getSilentApi(api);
    const history = bootstrap.createHistory({ sessionResult, pathname });
    const unleashClient = bootstrap.createUnleash({ api: silentApi });
    const unleashPromise = bootstrap.unleashReady({ unleashClient }).catch(noop);

    extendStore({ config, api, authentication, unleashClient, history });
    const store = setupAccountStore();
    const dispatch = store.dispatch;

    const user = sessionResult.session?.User;
    if (user) {
        dispatch(initEvent({ User: user }));
    }

    const loadUser = async () => {
        const [user, userSettings] = await Promise.all([dispatch(userThunk()), dispatch(userSettingsThunk())]);
        bootstrap.enableTelemetryBasedOnUserSettings({ userSettings });
        await bootstrap.loadLocales({ userSettings, locales });
        return { user, userSettings, earlyAccessScope: undefined };
    };

    const [userData] = await Promise.all([
        loadUser(),
        // The crypto worker encrypts requests for the Lumo backend.
        bootstrap.loadCrypto({ appName, unleashClient }),
        unleashPromise,
    ]);

    await bootstrap.postLoad({ appName, authentication, ...userData, history });

    // Only the core models are used (user and subscriptions), so the core event loop is enough. It updates the tier
    // after a purchase.
    const coreEventV6Manager = bootstrap.coreEventManagerV6({ api: silentApi });
    const eventManager = bootstrap.compatEventManagerV6({ eventManagers: [coreEventV6Manager] });
    extendStore({ eventManager, coreEventV6Manager });
    coreEventV6Manager.subscribe(async (event) => {
        const promises: Promise<void>[] = [];
        dispatch(coreEventLoopV6({ event, promises }));
        await Promise.all(promises);
    });
    coreEventV6Manager.start();

    dispatch(bootstrapEvent({ type: 'complete' }));

    return { store, history, unleashClient };
};

export type AccountSession = Awaited<ReturnType<typeof startAccount>>;
