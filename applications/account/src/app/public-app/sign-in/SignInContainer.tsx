import { useState } from 'react';
import { useLocation } from 'react-router-dom';

import ElectronBlockedContainer from '@proton/components/containers/app/ElectronBlockedContainer';
import useErrorHandler from '@proton/components/hooks/useErrorHandler';
import useIsInboxElectronApp from '@proton/components/hooks/useIsInboxElectronApp';
import { endOfTrialIPCCall } from '@proton/desktop/endOfTrialHelpers';
import { getApiErrorMessage } from '@proton/shared/lib/api/helpers/apiErrorHelper';
import type { ProductParam } from '@proton/shared/lib/apps/product';
import type { APP_NAMES } from '@proton/shared/lib/constants';
import { API_CUSTOM_ERROR_CODES } from '@proton/shared/lib/errors';
import { isElectronApp, isElectronPass } from '@proton/shared/lib/helpers/desktop';

import type { OnLoginCallback } from '../authSession';
import { ExternalSSOFlow } from '../fork/ExternalSSOConsumer';
import type { Paths } from '../helper';
import type { MetaTags } from '../hooks/useMetaTags';
import { useMetaTags } from '../hooks/useMetaTags';
import { SignInWizard } from './SignInWizard';
import { AuthType, type AuthTypeData } from './auth/interface';
import AbuseModal from './components/AbuseModal';
import type { SignInLayout } from './components/SignInLayout';
import { SignInPageLayout } from './components/SignInPageLayout';
import { SignInPassDesktopLayout } from './components/SignInPassDesktopLayout';
import { RememberMode, getRememberModeSearchParameter, showsRememberCheckbox } from './rememberMode';
import { getHidesSignUpPrompt } from './signUpSearchParameter';
import { useSignInMachine } from './useSignInMachine';
import { SignInContext } from './wizard/SignInContext';
import { SignInProvider } from './wizard/SignInProvider';

/** Router state other pages hand to the sign-in page. */
export interface SignInLocationState {
    username?: string;
    authTypeData?: AuthTypeData;
    externalSSO?: {
        token?: string;
        flow?: ExternalSSOFlow;
        persistent?: boolean;
    };
}

interface Props {
    defaultUsername?: string;
    initialSearchParams?: URLSearchParams;
    onLogin: OnLoginCallback;
    toAppName?: string;
    toApp?: APP_NAMES;
    showContinueTo?: boolean;
    onBack?: () => void;
    remember?: RememberMode;
    setupVPN: boolean;
    paths: Paths;
    productParam: ProductParam;
    /** Frames each step; defaults to the sign-in page (or the Pass desktop app's compact page). */
    layout?: SignInLayout;
    /** The compact credentials form, without the sign-up and support links; the default in the Pass desktop app. */
    compactForm?: boolean;
    /** Locks the username to its initial value, for sign-ins that arrive with the account already chosen. */
    usernameReadOnly?: boolean;
    showSignUpPrompt?: boolean;
    metaTags: MetaTags | null;
    testflight?: 'vpn';
    externalRedirect?: string;
    onPreSubmit?: () => Promise<void>;
    onStartAuth: () => Promise<void>;
    /** Subscribes to the unauthenticated session's expiry, after which an attempt starts over; returns the unsubscribe. */
    onSessionExpired: (listener: () => void) => () => void;
    /**
     * Send SSO users to account's SSO page instead of signing them in here. For apps other than account
     * (vpn-settings), which can't open the identity provider window themselves.
     */
    redirectsSSOToAccount?: boolean;
    /** The sign-in only hands a session to another app: the API ends the browser's session 30 minutes later. */
    ephemeral?: boolean;
}

const getDefaultUsername = (searchParams?: URLSearchParams) => {
    if (!searchParams) {
        return;
    }
    return searchParams.get('username') || searchParams.get('email');
};

const getInitialAuthTypeData = (state: SignInLocationState | undefined): AuthTypeData => {
    return state?.authTypeData ?? { type: AuthType.Auto };
};

const SignInFlow = ({
    initialSearchParams,
    metaTags,
    defaultUsername,
    onLogin,
    onBack,
    toAppName,
    toApp,
    showContinueTo,
    productParam,
    setupVPN,
    remember = RememberMode.Visible,
    forcedRemember,
    paths,
    layout,
    compactForm,
    usernameReadOnly,
    showSignUpPrompt,
    testflight,
    externalRedirect,
    onPreSubmit,
    onStartAuth,
    onSessionExpired,
    redirectsSSOToAccount = false,
    ephemeral = false,
}: Omit<Props, 'layout' | 'compactForm'> & {
    layout: SignInLayout;
    compactForm: boolean;
    /** Set by the desktop apps; wins over the remember search parameter and the `remember` prop. */
    forcedRemember: RememberMode | undefined;
}) => {
    const { state, search } = useLocation<SignInLocationState | undefined>();
    const errorHandler = useErrorHandler();
    const [abuseModal, setAbuseModal] = useState<{ apiErrorMessage?: string } | undefined>(undefined);
    const machine = useSignInMachine({
        productParam,
        externalRedirect,
        onPreSubmit,
        onStartAuth,
        onSessionExpired,
        onLogin,
        onBack,
        paths,
        ephemeral,
    });

    useMetaTags(metaTags);

    const searchParams = new URLSearchParams(search);
    const rememberMode =
        forcedRemember ??
        // The browser's session ends 30 minutes after the sign-in anyway, and the app gets a session that stays
        (ephemeral ? RememberMode.Hidden : undefined) ??
        // The initial search parameters are included to support the parameter being passed to /authorize
        getRememberModeSearchParameter(searchParams, initialSearchParams) ??
        remember;
    const isPorkbun = searchParams.get('partner') === 'porkbun';

    const handleError = (error: any) => {
        if (error?.data?.Code === API_CUSTOM_ERROR_CODES.INBOX_DESKTOP_TRIAL_END) {
            // Signing in from Inbox desktop after its free trial ended: the desktop app shows the trial-ended screen
            endOfTrialIPCCall();
        }
        if (error?.data?.Code === API_CUSTOM_ERROR_CODES.AUTH_ACCOUNT_DISABLED) {
            setAbuseModal({ apiErrorMessage: getApiErrorMessage(error) });
        } else {
            errorHandler(error);
        }
    };

    const authTypeData = getInitialAuthTypeData(state);
    const externalSSOToken = authTypeData.type === AuthType.ExternalSSO ? state?.externalSSO?.token : undefined;

    return (
        <>
            <AbuseModal
                message={abuseModal?.apiErrorMessage}
                open={!!abuseModal}
                onClose={() => setAbuseModal(undefined)}
            />
            <SignInContext.Provider
                logic={machine}
                options={{
                    input: {
                        username:
                            state?.username ??
                            defaultUsername ??
                            getDefaultUsername(searchParams) ??
                            getDefaultUsername(initialSearchParams) ??
                            '',
                        authTypeData,
                        canNavigateBack: !!onBack,
                        setupVPN,
                        redirectsSSOToAccount,
                        externalSSO: externalSSOToken
                            ? { token: externalSSOToken, persistent: state?.externalSSO?.persistent }
                            : undefined,
                        showSSONotice:
                            authTypeData.type === AuthType.ExternalSSO &&
                            !externalSSOToken &&
                            state?.externalSSO?.flow === ExternalSSOFlow.Redirect,
                    },
                }}
            >
                <SignInProvider
                    layout={layout}
                    compactForm={compactForm}
                    toApp={toApp}
                    toAppName={toAppName}
                    showContinueTo={showContinueTo}
                    paths={paths}
                    showRememberCheckbox={showsRememberCheckbox(rememberMode)}
                    testflight={testflight}
                    isPorkbun={isPorkbun}
                    usernameReadOnly={usernameReadOnly}
                    showSignUpPrompt={
                        showSignUpPrompt !== false && !getHidesSignUpPrompt(searchParams, initialSearchParams)
                    }
                    onError={handleError}
                >
                    <SignInWizard />
                </SignInProvider>
            </SignInContext.Provider>
        </>
    );
};

/** Resolves the desktop-app specifics before the flow mounts. */
const SignInContainer = ({ layout, compactForm, ...props }: Props) => {
    const { isElectronDisabled } = useIsInboxElectronApp();
    // Inbox desktop builds that can't sign in here get a blocked screen instead of the flow
    if (isElectronDisabled) {
        return <ElectronBlockedContainer />;
    }
    return (
        <SignInFlow
            {...props}
            // The Pass desktop app gets its own compact page, unless the caller frames the flow itself
            layout={layout ?? (isElectronPass ? SignInPassDesktopLayout : SignInPageLayout)}
            compactForm={compactForm ?? isElectronPass}
            // Desktop apps always keep the session, without asking
            forcedRemember={isElectronApp ? RememberMode.HiddenEnabled : undefined}
        />
    );
};

export default SignInContainer;
