import { useState } from 'react';
import { useLocation } from 'react-router-dom';

import { usePrefetchGenerateRecoveryKit } from '@proton/account-recovery/recovery/recoveryKit/usePrefetchGenerateRecoveryKit';
import LoaderPage from '@proton/components/containers/app/LoaderPage';
import { useNotifyErrorHandler } from '@proton/components/hooks/useErrorHandler';
import { usePaymentOptimistic } from '@proton/payments-ui/ui/context/PaymentContextOptimistic';
import { CYCLE, DEFAULT_CYCLE, PLANS } from '@proton/payments/core/constants';
import type { PlanIDs } from '@proton/payments/core/interface';
import { hasFreePlanIDs } from '@proton/payments/core/planIDs';
import { extractSubscriptionSearchParams } from '@proton/payments/core/subscription/search-params';
import { APPS } from '@proton/shared/lib/constants';

import { SignupType } from '../../../signup/interfaces';
import { type BaseSignupContextProps, SignupContextProvider, useSignup } from '../../context/SignupContext';
import getAvailablePlansWithCycles from '../../helpers/getAvailablePlansWithCycles';
import { SignupRecoveryPhraseStep } from '../../shared/steps/SignupRecoveryPhraseStep';
import MeetB2CPlanLayout from './components/MeetB2CPlanLayout';
import DisplayNameStep from './steps/DisplayNameStep';
import PaymentStep from './steps/PaymentStep';
import AccountDetailsStep from './steps/accountDetails/AccountDetailsStep';

type Step = 'account-details' | 'payment' | 'recovery' | 'display-name' | 'creating-account';

const MeetB2CPlanSignupInner = () => {
    const [step, setStep] = useState<Step>('account-details');

    const signup = useSignup();
    const { options, initializationStatus } = usePaymentOptimistic();

    const notifyError = useNotifyErrorHandler();

    /**
     * We have a recovery step in this flow, so let's prefetch the recovery kit
     */
    usePrefetchGenerateRecoveryKit();

    /**
     * Prevent content flashes where selected plan is initially the default before initialization occurs
     */
    if (!initializationStatus.triggered) {
        return null;
    }

    return (
        <>
            {step === 'account-details' && (
                <AccountDetailsStep
                    onSuccess={async () => {
                        const isFree = hasFreePlanIDs(options.planIDs);
                        if (isFree) {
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
                        } else {
                            setStep('payment');
                        }
                    }}
                />
            )}

            {step === 'payment' && (
                <PaymentStep
                    onBack={() => {
                        setStep('account-details');
                    }}
                    onPaymentTokenProcessed={async () => {
                        try {
                            await signup.createUser();
                            setStep('creating-account');

                            await signup.setupUser();

                            setStep('recovery');
                        } catch (error) {
                            notifyError(error);
                            // Back to the form: submitting it again retries what failed
                            setStep('payment');
                        }
                    }}
                />
            )}

            {step === 'recovery' && (
                <SignupRecoveryPhraseStep
                    layout={MeetB2CPlanLayout}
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

const supportedPlans = [PLANS.MEET_BUSINESS, PLANS.MEET] as const;
type SupportedPlan = (typeof supportedPlans)[number];
const defaultPlan: SupportedPlan = PLANS.MEET_BUSINESS;

const planIDsByPlan: Record<SupportedPlan, PlanIDs> = {
    [PLANS.MEET_BUSINESS]: { [PLANS.MEET_BUSINESS]: 1 },
    [PLANS.MEET]: { [PLANS.MEET]: 1 },
};

const isSupportedPlan = (plan: PLANS | undefined): plan is SupportedPlan =>
    plan !== undefined && (supportedPlans as readonly PLANS[]).includes(plan);

const availablePlans = getAvailablePlansWithCycles(
    supportedPlans.map((plan) => ({ planIDs: planIDsByPlan[plan] })),
    [CYCLE.MONTHLY, CYCLE.YEARLY]
);

const MeetB2CPlanSignup = (props: BaseSignupContextProps) => {
    const location = useLocation();
    const searchParams = new URLSearchParams(location.search);
    const { offer, coupon, plan: requestedPlan, cycle, currency } = extractSubscriptionSearchParams(searchParams);

    const selectedPlan: SupportedPlan = isSupportedPlan(requestedPlan) ? requestedPlan : defaultPlan;

    return (
        <SignupContextProvider
            {...props}
            app={APPS.PROTONMEET}
            flowId="meet-b2c-plan"
            onLogin={async (session) => {
                return props.handleLogin({ data: session, flow: 'signup', appIntent: { app: APPS.PROTONMEET } });
            }}
            paymentsDataConfig={{
                availablePlans,
                plan: {
                    planIDs: planIDsByPlan[selectedPlan],
                    currency,
                    cycle: cycle || DEFAULT_CYCLE,
                    coupon: coupon?.toUpperCase(),
                    offer,
                },
                telemetryContext: 'ctx-signup-meet-b2c-plan',
            }}
            accountFormDataConfig={{
                defaultEmail: searchParams.get('email') || '',
                availableSignupTypes: new Set([SignupType.External, SignupType.Proton]),
            }}
        >
            <MeetB2CPlanSignupInner />
        </SignupContextProvider>
    );
};

export default MeetB2CPlanSignup;
