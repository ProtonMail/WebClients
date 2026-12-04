import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';

import StandardLoadErrorPage from '@proton/components/containers/app/StandardLoadErrorPage';
import { getApiErrorMessage } from '@proton/shared/lib/api/helpers/apiErrorHelper';
import { sendExternalSSOResult } from '@proton/shared/lib/authentication/ssoExternalLogin';
import { SSO_PATHS } from '@proton/shared/lib/constants';
import { wait } from '@proton/shared/lib/helpers/promise';

import { consumeSSOPersistent } from '../sign-in/ssoPersistedState';
import ExternalSSOReauthUndelivered from './ExternalSSOReauthUndelivered';

/** How the identity provider sent the user back: SP- or IdP-initiated, or the redirect from another app. */
export enum ExternalSSOFlow {
    Sp = 0,
    Idp = 1,
    Redirect = 2,
}

interface Props {
    children: ReactNode;
    onLogin: (data: { username?: string; token?: string; flow: ExternalSSOFlow; persistent?: boolean }) => void;
    onOAuthLogin: (data: { uid: string; token: string }) => void;
}

const ExternalSSOConsumer = ({ children, onLogin, onOAuthLogin }: Props) => {
    const [error, setError] = useState<{ message?: string } | null>(null);
    const [reauthUndelivered, setReauthUndelivered] = useState(false);

    useEffect(() => {
        const run = async () => {
            const hashParams = new URLSearchParams(window.location.hash.slice(1));
            const searchParams = new URLSearchParams(window.location.search);
            const token = hashParams.get('token') || '';
            const uid = hashParams.get('uid') || '';
            const source = hashParams.get('source') || '';

            /**
             * The oauth flow is different from the standard SSO flow in that it doesn't open a new tab
             * and sends the result back with post message. Instead, the technique here is to do everything
             * in the same tab and persist the state into storage. The reason for this is that there are no
             * user actions to perform the authentication, it's an automatic action and opening new tabs in
             * those situations might typically get blocked by popup blockers.
             */
            if (source === 'oauth') {
                onOAuthLogin({ uid, token });
                return;
            }

            const username = hashParams.get('username') || searchParams.get('username') || '';
            let flow = searchParams.get('flow') === 'redirect' ? ExternalSSOFlow.Redirect : ExternalSSOFlow.Idp;

            /**
             * With a UID means it was a SP-initiated flow, and opener means it was opened through another tab.
             * The opener window will close this tab once it receives the sso message, but if it for some reason would not
             * then we can just proceed with this flow. But the delay ensures that it has time to close this tab before
             * it proceeds.
             */
            if (uid && token && window.opener) {
                flow = ExternalSSOFlow.Sp;
                window.opener.postMessage({ action: 'sso', payload: { token, uid } }, window.location.origin);
                await wait(5000);
            } else if (uid && token) {
                if (await sendExternalSSOResult({ uid, token })) {
                    // The opener was cut off (Cross-Origin-Opener-Policy on the provider) but got the result
                    window.close();
                    return;
                }
                // A re-auth token is for the request of the tab that asked, signing in with it here can only fail
                if (window.location.pathname.endsWith(SSO_PATHS.EXTERNAL_SSO_REAUTH)) {
                    setReauthUndelivered(true);
                    return;
                }
            }
            // Signing in from this tab: "Keep me signed in" as the opener saved it for the provider tab, if it did
            const persistent = consumeSSOPersistent();
            onLogin({ username, token, flow, persistent });
        };

        run().catch((e) => {
            setError({
                message: getApiErrorMessage(e),
            });
        });
    }, []);

    if (error) {
        return <StandardLoadErrorPage errorMessage={error.message} />;
    }

    if (reauthUndelivered) {
        return <ExternalSSOReauthUndelivered />;
    }

    return children;
};

export default ExternalSSOConsumer;
