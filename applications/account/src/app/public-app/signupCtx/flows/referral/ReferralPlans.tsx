import { useEffect } from 'react';
import { useHistory, useLocation } from 'react-router-dom';

import { c } from 'ttag';

import { useReferralInfo } from '@proton/account/referralInfo/hooks';
import { usePaymentOptimistic } from '@proton/payments-ui/ui/context/PaymentContextOptimistic';
import { BRAND_NAME } from '@proton/shared/lib/constants';

import { ACCOUNT_PATHS } from '../../../../accountPaths';
import { useSignup } from '../../context/SignupContext';
import { getReferrerName } from '../../helpers/signupSearchParams';
import * as signupSearchParams from '../../helpers/signupSearchParams';
import { SignupHeader } from '../../shared/layout/SignupHeader';
import { Footer } from './components/Layout/Footer';
import { Wrapper } from './components/Layout/Wrapper';
import PlanSelector from './components/PlanSelector/PlanSelector';
import ReferralLayout from './components/ReferralLayout';
import { getReferralSignupHrefFromPlanIDs } from './helpers/path';
import { REFERRAL_DEFAULT_PLAN, type SupportedReferralPlans, getReferralSelectedPlan } from './helpers/plans';

const ReferralPlans = () => {
    const payments = usePaymentOptimistic();
    const { loginUrl } = useSignup();
    const history = useHistory();
    const location = useLocation();
    const searchParams = new URLSearchParams(location.search);

    const referrerName = getReferrerName(searchParams);
    const [referralInfo] = useReferralInfo();
    /**
     * Sync selected plan with plan parameter
     */
    useEffect(() => {
        // Wait for payments context to be initialized before syncing
        if (!payments.initializationStatus.triggered) {
            return;
        }

        const planParam = signupSearchParams.getPlan(searchParams) || REFERRAL_DEFAULT_PLAN;
        if (planParam === payments.selectedPlan.name) {
            return;
        }

        void payments.selectPlan(getReferralSelectedPlan(planParam as SupportedReferralPlans));
    }, [payments.initializationStatus.triggered, payments.selectedPlan.name]);

    return (
        <ReferralLayout>
            <SignupHeader signInHref={loginUrl} />

            <Wrapper>
                <main className="flex flex-column justify-center items-center w-full">
                    <h1 className="font-arizona text-semibold text-8xl text-center mb-4">
                        {c('Signup').jt`Sign up and get ${referralInfo.uiData.refereeRewardAmount} in credits`}
                    </h1>

                    <p className="mt-0 mb-10 text-center max-w-custom" style={{ '--max-w-custom': '30rem' }}>
                        {referrerName
                            ? c('Signup')
                                  .t`${referrerName} is inviting you to join 100M+ people who chose to stay in control of their data with ${BRAND_NAME}'s encrypted ecosystem.`
                            : c('Signup')
                                  .t`You’re invited to join 100M+ people who chose to stay in control of their data with ${BRAND_NAME}'s encrypted ecosystem.`}{' '}
                        {c('Signup').t`Pick a service to get started.`}
                    </p>

                    <PlanSelector
                        onPlanClick={({ planIDs }) => {
                            history.replace(
                                getReferralSignupHrefFromPlanIDs({
                                    planIDs,
                                    plansMap: payments.plansMap,
                                })
                            );
                        }}
                        onCTAClick={() => {
                            history.push({
                                pathname: ACCOUNT_PATHS.REFERRAL_SIGNUP,
                                search: location.search,
                            });
                        }}
                    />
                </main>
            </Wrapper>

            <Footer />
        </ReferralLayout>
    );
};

export default ReferralPlans;
