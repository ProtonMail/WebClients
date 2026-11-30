import { listenFreeTrialSessionExpiration } from '@proton/desktop/endOfTrialHelpers';
import { BASELINE_ALLOWED_CONTENT_PROTOCOLS, BASELINE_ALLOWED_PROTOCOLS } from '@proton/desktop/externalProtocols';
import { handleInboxDesktopIPCPostMessages } from '@proton/desktop/ipcHelpers';
import { registerInboxDesktopAuthListener } from '@proton/desktop/registerInboxDesktopAuthListener';
import {
    registerInboxDesktopIpcProtocols,
    registerInboxDesktopRedirectProtocols,
} from '@proton/desktop/registerInboxDesktopProtocols';
import { registerInboxDesktopUrlRules } from '@proton/desktop/registerInboxDesktopUrlRules';
import { URL_RULES } from '@proton/desktop/urls/rules';
import type createApi from '@proton/shared/lib/api/createApi';
import type { AuthenticationStore } from '@proton/shared/lib/authentication/createAuthenticationStore';
import { getIsIframe } from '@proton/shared/lib/helpers/browser';
import type { ProtonConfig } from '@proton/shared/lib/interfaces/config';
import { initElectronClassnames } from '@proton/theme/initElectronClassnames';

export function bootstrapMailInboxDesktop({
    config,
    authentication,
    api,
}: {
    config: ProtonConfig;
    authentication: AuthenticationStore;
    api: ReturnType<typeof createApi>;
}) {
    initElectronClassnames();
    listenFreeTrialSessionExpiration(config.APP_NAME, authentication, api);

    // Required for sidebar-calendar iframe
    if (!getIsIframe()) {
        handleInboxDesktopIPCPostMessages();

        registerInboxDesktopAuthListener(authentication);

        registerInboxDesktopIpcProtocols(BASELINE_ALLOWED_PROTOCOLS);
        registerInboxDesktopRedirectProtocols(BASELINE_ALLOWED_CONTENT_PROTOCOLS);
        registerInboxDesktopUrlRules(URL_RULES);
    }
}
