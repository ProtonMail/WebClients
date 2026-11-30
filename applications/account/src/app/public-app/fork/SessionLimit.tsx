import { useState } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { ButtonLike } from '@proton/atoms/Button/ButtonLike';
import { ForkSearchParameters } from '@proton/shared/lib/authentication/fork/constants';
import type { APP_NAMES } from '@proton/shared/lib/constants';
import { getNonEmptyErrorMessage } from '@proton/shared/lib/helpers/error';
import { wait } from '@proton/shared/lib/helpers/promise';
import signOutDevicesImg from '@proton/styles/assets/img/illustrations/sign-out-devices.svg';

import { SupportedActions, getAppSearchParam, getSessionLimitReturnUrl } from '../../lite-app/helper';
import type { AuthSession } from '../authSession';
import { sanitize } from '../components/purifyMessage';
import Content from '../layout/Content';
import Header from '../layout/Header';
import Layout from '../layout/Layout';
import Main from '../layout/Main';
import Text from '../layout/Text';

export type SessionLimitState = {
    app: APP_NAMES;
    errorMessage: string;
    localID: number;
    canPay: boolean;
    /** The signed-in session the fork was refused for, to try it again. */
    session: AuthSession;
};

// The plan selector of the lite app, on the session the user just signed in with. The device limit comes with the
// plan, so start on the plan selection (the checkout of the current plan can't raise it), with the app's plans. It
// comes back to this session when it's done, to sign in again with the saved fork.
export const getUpgradeUrl = (localID: number, app: APP_NAMES) => {
    const searchParams = new URLSearchParams({
        action: SupportedActions.SubscribeAccount,
        start: 'compare',
        [ForkSearchParameters.LocalID]: `${localID}`,
        redirect: getSessionLimitReturnUrl(localID),
    });
    const appSearchParam = getAppSearchParam(app);
    if (appSearchParam) {
        searchParams.set('app', appSearchParam);
    }
    return `/lite?${searchParams.toString()}`;
};

const getSignOutToken = (href: string) => {
    const url = new URL(href, window.location.origin);
    if (url.searchParams.get('action') !== SupportedActions.SignOut) {
        return null;
    }
    return new URLSearchParams(url.hash.slice(1)).get(ForkSearchParameters.Token);
};

/**
 * On web, the API's message ends with a link that signs out every session of the user with a token. Signing out with
 * that token from this page keeps this page's session, so the page offers it as a button instead of the link. Returns
 * the sanitized message without that link, as HTML.
 */
export const getSignOutLink = (errorMessage: string) => {
    const sanitized = sanitize(errorMessage);
    // DOMPurify returns its body element, typed as a Node
    if (!(sanitized instanceof Element)) {
        return { html: '', token: undefined };
    }
    for (const link of sanitized.querySelectorAll('a')) {
        const token = getSignOutToken(link.getAttribute('href') ?? '');
        if (token) {
            link.remove();
            return { html: sanitized.innerHTML.trim(), token };
        }
    }
    return { html: sanitized.innerHTML.trim(), token: undefined };
};

interface Props {
    state: SessionLimitState;
    onBack: () => void;
    /** Signs in again with the same session. */
    onRetry: () => Promise<unknown>;
    /** Signs out every other session of the user, keeping this page's one. */
    onSignOutOthers: (token: string) => Promise<unknown>;
    /** Saves the fork before the page leaves for the upgrade. */
    onUpgrade: () => void;
}

const SessionLimit = ({ state, onBack, onRetry, onSignOutOthers, onUpgrade }: Props) => {
    const { app, errorMessage, localID, canPay } = state;
    const { html, token } = getSignOutLink(errorMessage);
    const [signOutStep, setSignOutStep] = useState<'signing-out' | 'signing-in'>();
    const signingOut = signOutStep !== undefined;
    const [error, setError] = useState<string>();

    const signOutOthers = async (token: string) => {
        setError(undefined);
        try {
            setSignOutStep('signing-out');
            // Each step shows long enough to read what the button does; the sign-in leaves the page once it's done
            await Promise.all([onSignOutOthers(token), wait(500)]);
            setSignOutStep('signing-in');
            await wait(500);
            await onRetry();
        } catch (error) {
            setError(getNonEmptyErrorMessage(error));
        } finally {
            setSignOutStep(undefined);
        }
    };

    let signOutLabel = c('Action').t`Sign out of all other devices`;
    if (signOutStep === 'signing-out') {
        signOutLabel = c('Info').t`Signing out of other devices`;
    } else if (signOutStep === 'signing-in') {
        signOutLabel = c('Info').t`Signing in`;
    }

    return (
        <Layout toApp={app} hasDecoration={false} onBack={onBack}>
            <Main>
                <Header onBack={onBack} />
                <Content className="text-center">
                    <div className="text-center my-8">
                        <img className="m-auto" src={signOutDevicesImg} width="172" height="124" alt="" />
                    </div>
                    <h1 className="h3 text-bold mb-0 mt-2 md:mt-0">{c('Title').t`Session limit reached`}</h1>
                    <Text margin="small" className="mt-4">
                        <span dangerouslySetInnerHTML={{ __html: html }} />
                    </Text>
                    {token && (
                        <Button
                            size="large"
                            color="norm"
                            fullWidth
                            className="mb-4"
                            loading={signingOut}
                            onClick={() => signOutOthers(token)}
                        >
                            {signOutLabel}
                        </Button>
                    )}
                    {canPay && (
                        <ButtonLike
                            as="a"
                            href={getUpgradeUrl(localID, app)}
                            onClick={onUpgrade}
                            size="large"
                            fullWidth
                        >
                            {c('Action').t`Upgrade to 2 devices or more`}
                        </ButtonLike>
                    )}
                    {error && (
                        <div className="color-danger text-sm mt-4" role="alert">
                            {error}
                        </div>
                    )}
                </Content>
            </Main>
        </Layout>
    );
};

export default SessionLimit;
