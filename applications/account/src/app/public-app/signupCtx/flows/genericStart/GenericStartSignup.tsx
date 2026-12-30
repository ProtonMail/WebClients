import { useState } from 'react';
import { useLocation } from 'react-router-dom';

import { usePrefetchGenerateRecoveryKit } from '@proton/account-recovery/recovery/recoveryKit/usePrefetchGenerateRecoveryKit';
import LoaderPage from '@proton/components/containers/app/LoaderPage';
import { useNotifyErrorHandler } from '@proton/components/hooks/useErrorHandler';
import { CYCLE } from '@proton/payments/core/constants';

import { SignupType } from '../../../signup/interfaces';
import { type BaseSignupContextProps, SignupContextProvider, useSignup } from '../../context/SignupContext';
import { SignupRecoveryPhraseStep } from '../../shared/steps/SignupRecoveryPhraseStep';
import GenericStartLayout from './components/GenericStartLayout';
import DisplayNameStep from './steps/DisplayNameStep';
import AccountDetailsStep from './steps/accountDetails/AccountDetailsStep';

type Step = 'account-details' | 'recovery' | 'display-name' | 'creating-account';

const GenericStartSignupInner = () => {
    const [step, setStep] = useState<Step>('account-details');

    const signup = useSignup();

    const notifyError = useNotifyErrorHandler();

    /**
     * We have a recovery step in this flow, so let's prefetch the recovery kit
     */
    usePrefetchGenerateRecoveryKit();

    return (
        <>
            {step === 'account-details' && (
                <AccountDetailsStep
                    onSuccess={async () => {
                        try {
                            await signup.createUser();
                            setStep('creating-account');

                            await signup.setupUser();

                            setStep('recovery');
                        } catch (error) {
                            notifyError(error);
                            // Back to the form: submitting it again retries what failed
                            setStep('account-details');
                        }
                    }}
                />
            )}

            {step === 'recovery' && (
                <SignupRecoveryPhraseStep
                    layout={GenericStartLayout}
                    minHeight="calc(100vh - 9rem)"
                    onContinue={async () => {
                        setStep('display-name');
                    }}
                />
            )}

            {step === 'display-name' && (
                <DisplayNameStep
                    onSubmit={async (displayName) => {
                        await signup.setDisplayName(displayName);

                        await signup.login();
                    }}
                />
            )}

            {step === 'creating-account' && <LoaderPage text="Creating your account" />}
        </>
    );
};

const GenericStartSignup = (props: BaseSignupContextProps) => {
    const location = useLocation();
    const searchParams = new URLSearchParams(location.search);

    return (
        <SignupContextProvider
            {...props}
            app="generic"
            flowId="generic"
            onLogin={async (session) => {
                return props.handleLogin({ data: session, flow: 'signup', appIntent: undefined });
            }}
            paymentsDataConfig={{
                availablePlans: [],
                plan: {
                    planIDs: {}, // free only - empty planIDs means free plan
                    currency: undefined,
                    cycle: CYCLE.YEARLY, // free plans still need a cycle value
                    coupon: undefined,
                },
                telemetryContext: 'ctx-signup-generic',
            }}
            accountFormDataConfig={{
                defaultEmail: searchParams.get('email') || '',
                availableSignupTypes: new Set([SignupType.Proton, SignupType.External]),
            }}
        >
            <GenericStartSignupInner />
        </SignupContextProvider>
    );
};

export default GenericStartSignup;
