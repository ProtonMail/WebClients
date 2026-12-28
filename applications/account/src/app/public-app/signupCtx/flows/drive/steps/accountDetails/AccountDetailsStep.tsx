import { useRef } from 'react';
import { useHistory } from 'react-router-dom';

import { c } from 'ttag';

import { ButtonLike } from '@proton/atoms/Button/ButtonLike';
import { IcArrowDown } from '@proton/icons/icons/IcArrowDown';
import { usePaymentOptimistic } from '@proton/payments-ui/ui/context/PaymentContextOptimistic';
import { APPS } from '@proton/shared/lib/constants';

import { useSignup } from '../../../../context/SignupContext';
import { SignupAside } from '../../../../shared/layout/SignupAside';
import { SignupFooter } from '../../../../shared/layout/SignupFooter';
import { SignupHeader } from '../../../../shared/layout/SignupHeader';
import { SignupMain } from '../../../../shared/layout/SignupMain';
import { SignupWrapper } from '../../../../shared/layout/SignupWrapper';
import DriveLayout from '../../components/DriveLayout';
import PlanSelector from '../../components/PlanSelector/PlanSelector';
import { PricingCard } from '../../components/PricingCard/PricingCard';
import { getSignupHrefFromPlanIDs } from '../../helpers/path';
import AccountDetailsForm from './AccountDetailsForm';

import '../../../../shared/styles/arizona.scss';

const Plans = ({ onScrollToTop }: { onScrollToTop: () => void }) => {
    const payments = usePaymentOptimistic();
    const history = useHistory();

    return (
        <PlanSelector
            title={c('Signup').t`Compare plans`}
            onPlanCTAClick={({ planIDs, cycle, currency }) => {
                onScrollToTop();
                payments.selectPlan({
                    planIDs,
                    cycle,
                    currency,
                });
                history.push(getSignupHrefFromPlanIDs({ planIDs, cycle, currency, plansMap: payments.plansMap }));
            }}
        />
    );
};

const AccountDetailsStep = ({ onSuccess }: { onSuccess: () => Promise<void> }) => {
    const topRef = useRef<HTMLElement>(null);
    const { loginUrl } = useSignup();
    const scrollToTop = () => {
        requestAnimationFrame(() => {
            topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
    };
    return (
        <DriveLayout>
            <SignupHeader ref={topRef} app={APPS.PROTONDRIVE} signInHref={loginUrl} />

            <SignupWrapper minHeight="calc(100vh - 4.25rem)">
                <SignupMain>
                    <AccountDetailsForm onSuccess={onSuccess} />
                </SignupMain>
                <SignupAside>
                    <PricingCard step="account-details" />
                    <ButtonLike
                        as="a"
                        href={`${window.location.pathname + window.location.search}#plans`}
                        shape="outline"
                        color="norm"
                        pill
                        className="bg-transparent"
                    >
                        {c('Signup').t`Compare plans`} <IcArrowDown className="shrink-0" />
                    </ButtonLike>
                </SignupAside>
            </SignupWrapper>

            <div>
                <Plans onScrollToTop={scrollToTop} />
            </div>

            <SignupFooter app={APPS.PROTONDRIVE} />
        </DriveLayout>
    );
};

export default AccountDetailsStep;
