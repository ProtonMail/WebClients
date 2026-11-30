import type createApi from '@proton/shared/lib/api/createApi';
import { getApiError } from '@proton/shared/lib/api/helpers/apiErrorHelper';
import type { AuthenticationStore } from '@proton/shared/lib/authentication/createAuthenticationStore';
import { getSelfLogoutOptions, handleLogout } from '@proton/shared/lib/authentication/logout';
import type { APP_NAMES } from '@proton/shared/lib/constants';
import { API_CUSTOM_ERROR_CODES } from '@proton/shared/lib/errors';

import { hasInboxDesktopFeature, invokeInboxDesktopIPC } from './ipcHelpers';

export const endOfTrialIPCCall = () => {
    if (hasInboxDesktopFeature('MultiAccount')) {
        void invokeInboxDesktopIPC({
            type: 'trialEnd',
        });
    } else {
        void invokeInboxDesktopIPC({
            type: 'trialEnd',
            payload: 'trialEnded',
        });
    }
};

export const resetEndOfTrialIPCCall = () => {
    if (!hasInboxDesktopFeature('MultiAccount')) {
        void invokeInboxDesktopIPC({
            type: 'trialEnd',
            payload: 'resetTrialEnded',
        });
    }
};

export const listenFreeTrialSessionExpiration = (
    appName: APP_NAMES,
    authentication: AuthenticationStore,
    api: ReturnType<typeof createApi>
) => {
    const runEffect = async () => {
        try {
            await handleLogout({
                appName,
                authentication,
                type: 'full',
                options: {
                    ...getSelfLogoutOptions({ authentication }),
                    clearDeviceRecovery: false,
                    reason: 'signout',
                },
            });
        } finally {
            endOfTrialIPCCall();
        }
    };

    api.addEventListener((event) => {
        if (event.type === 'logout' && event.payload.error) {
            const { code } = getApiError(event.payload.error?.originalError);

            if (code === API_CUSTOM_ERROR_CODES.INBOX_DESKTOP_TRIAL_END) {
                runEffect();
                return true;
            }
        }

        return false;
    });
};
