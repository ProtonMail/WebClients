import { c } from 'ttag';

import useOAuthPopup from '../../../hooks/useOAuthPopup';
import type { EASY_SWITCH_SOURCES, ImportToken, OAuthProps, TIME_PERIOD } from '../../../interface';
import { EASY_SWITCH_FEATURES, OAUTH_PROVIDER } from '../../../interface';
import { useEasySwitchDispatch } from '../../../logic/store';
import { changeCreateLoadingState, createTokenItem } from '../../../logic/sync/sync.actions';
import { trackAccountImportBYOESignInClicked } from '../../../telemetry/accountImportFlow';
import { getBYOEFailNotification } from './../../../constants';

interface Props {
    source: EASY_SWITCH_SOURCES;
    /** Called once the Google popup answered and the token was created, also when it failed. */
    onToken: (params: {
        hasError: boolean;
        importEmails: boolean;
        importPeriod: TIME_PERIOD | undefined;
        token?: ImportToken;
    }) => void;
    /** When set, the token is rejected if the Google account is another address than this one (BYOE conversion). */
    expectedEmailAddress?: string;
}

/**
 * The Google sign-in behind "Continue with Google": opens the OAuth popup, turns the code into a BYOE token
 * and hands it over. Shared by the regular BYOE modal and the free trial flow.
 */
export const useBYOEGoogleSignIn = ({ source, onToken, expectedEmailAddress }: Props) => {
    const dispatch = useEasySwitchDispatch();

    const { triggerOAuthPopup, loadingConfig } = useOAuthPopup({
        // translators: This string is shown when something went wrong during easy switch Gmail oAuth
        errorMessage: c('Error').t`Permissions request failed.`,
    });

    const signInWithGoogle = (importEmails: boolean, importPeriod?: TIME_PERIOD) => {
        trackAccountImportBYOESignInClicked({
            hasImportEmails: importEmails,
            importPeriod,
        });

        void triggerOAuthPopup({
            provider: OAUTH_PROVIDER.GOOGLE,
            features: [EASY_SWITCH_FEATURES.BYOE],
            callback: async (oAuthProps: OAuthProps) => {
                const { Code, Provider, RedirectUri } = oAuthProps;
                dispatch(changeCreateLoadingState('pending'));
                const res = await dispatch(
                    createTokenItem({
                        Code,
                        Provider,
                        RedirectUri,
                        Source: source,
                        errorNotification: getBYOEFailNotification(),
                        Features: [EASY_SWITCH_FEATURES.BYOE],
                        expectedEmailAddress,
                    })
                );
                const payload = res.type.endsWith('fulfilled') ? res?.payload : undefined;

                onToken({
                    hasError: res.type.endsWith('rejected'),
                    importEmails,
                    importPeriod,
                    token: payload,
                });
            },
        });
    };

    return { signInWithGoogle, loadingConfig };
};
