import { registerInboxDesktopAuthListener } from '@proton/desktop/registerInboxDesktopAuthListener';
import type { AuthenticationStore } from '@proton/shared/lib/authentication/createAuthenticationStore';
import { getIsIframe } from '@proton/shared/lib/helpers/browser';

export function bootstrapPublicAccountInboxDesktop(authentication: AuthenticationStore) {
    if (getIsIframe()) {
        return;
    }

    registerInboxDesktopAuthListener(authentication);
}
