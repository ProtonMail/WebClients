import { userSettingsActions } from '@proton/account/userSettings';
import { useApi } from '@proton/app-context/useApi';
import useLoading from '@proton/hooks/useLoading';
import { useDispatch } from '@proton/redux-shared-store/sharedProvider';
import { updateLogAuth } from '@proton/shared/lib/api/settings';
import type { SETTINGS_LOG_AUTH_STATE } from '@proton/shared/lib/interfaces/UserSettings';

/**
 * Saves the account monitor setting (off, on, or on with detailed events), from Security › Account monitor and the
 * Sentinel page. The API asks for the password when needed. The store is updated too, so every page showing the
 * setting (the Security overview row included) follows. `loading` is true while saving, to disable the toggles.
 */
export const useLogAuthSetting = () => {
    const api = useApi();
    const dispatch = useDispatch();
    const [loading, withLoading] = useLoading();

    const save = (LogAuth: SETTINGS_LOG_AUTH_STATE) =>
        withLoading(
            (async () => {
                await api(updateLogAuth(LogAuth));
                dispatch(userSettingsActions.update({ UserSettings: { LogAuth } }));
            })()
        );

    return { save, loading };
};
