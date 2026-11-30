import { registerInboxDesktopAuthListener } from '@proton/desktop/registerInboxDesktopAuthListener';
import { registerInboxDesktopUrlRules } from '@proton/desktop/registerInboxDesktopUrlRules';
import { URL_RULES } from '@proton/desktop/urls/rules';
import type { AuthenticationStore } from '@proton/shared/lib/authentication/createAuthenticationStore';
import { getIsIframe } from '@proton/shared/lib/helpers/browser';

export function bootstrapAccountInboxDesktop(authentication: AuthenticationStore) {
    if (getIsIframe()) {
        return;
    }

    registerInboxDesktopAuthListener(authentication);
    registerInboxDesktopUrlRules(URL_RULES);
}
