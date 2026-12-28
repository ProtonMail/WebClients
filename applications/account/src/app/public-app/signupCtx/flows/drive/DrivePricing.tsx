import { useEffect } from 'react';
import { useHistory, useLocation } from 'react-router-dom';

import { c } from 'ttag';

import { useSilentApi } from '@proton/app-context/useSilentApi';
import { usePaymentOptimistic } from '@proton/payments-ui/ui/context/PaymentContextOptimistic';
import { CYCLE, PLANS } from '@proton/payments/core/constants';
import { extractSubscriptionSearchParams } from '@proton/payments/core/subscription/search-params';
import { APPS } from '@proton/shared/lib/constants';

import { ACCOUNT_PATHS } from '../../../../accountPaths';
import { SignupFooter } from '../../shared/layout/SignupFooter';
import { availablePlans } from './DriveSignup';
import DriveLayout from './components/DriveLayout';
import PlanSelector from './components/PlanSelector/PlanSelector';

import '../../shared/styles/arizona.scss';
import { getSignupHrefFromPlanIDs } from './helpers/path';

const DrivePricing = () => {
    const payments = usePaymentOptimistic();

    const history = useHistory();

    const silentApi = useSilentApi();

    const location = useLocation();
    const searchParams = new URLSearchParams(location.search);
    const { offer, coupon, cycle, currency } = extractSubscriptionSearchParams(searchParams);

    useEffect(() => {
        const run = async () => {
            await payments.initialize({
                api: silentApi,
                planToCheck: {
                    planIDs: {},
                    cycle: cycle || CYCLE.YEARLY,
                    coupon: coupon?.toUpperCase(),
                    offer,
                },
                paramCurrency: currency,
                availablePlans: availablePlans,
                product: APPS.PROTONDRIVE,
                telemetryContext: 'ctx-signup-drive',
            });
        };
        void run();
    }, []);

    return (
        <DriveLayout>
            <div className="pt-2">
                <PlanSelector
                    title={c('Signup').t`Pick your perfect plan`}
                    onPlanCTAClick={({ planIDs, cycle, currency }) => {
                        history.push(
                            getSignupHrefFromPlanIDs({
                                planIDs,
                                cycle,
                                currency,
                                plansMap: payments.plansMap,
                                targetPath: ACCOUNT_PATHS.DRIVE_SIGNUP,
                            })
                        );
                    }}
                    highlightedPlan={PLANS.DRIVE}
                />
            </div>
            <SignupFooter app={APPS.PROTONDRIVE} />
        </DriveLayout>
    );
};

export default DrivePricing;
