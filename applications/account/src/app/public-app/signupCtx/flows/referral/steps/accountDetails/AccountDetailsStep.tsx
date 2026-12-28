import { useHistory, useLocation } from 'react-router-dom';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { IcArrowLeft } from '@proton/icons/icons/IcArrowLeft';
import { usePaymentOptimistic } from '@proton/payments-ui/ui/context/PaymentContextOptimistic';

import { ACCOUNT_PATHS } from '../../../../../../accountPaths';
import { useSignup } from '../../../../context/SignupContext';
import { SignupAside } from '../../../../shared/layout/SignupAside';
import { SignupHeader } from '../../../../shared/layout/SignupHeader';
import { SignupMain } from '../../../../shared/layout/SignupMain';
import { Footer } from '../../components/Layout/Footer';
import { Wrapper } from '../../components/Layout/Wrapper';
import { PricingCard } from '../../components/PricingCard/PricingCard';
import ReferralLayout from '../../components/ReferralLayout';
import { useIsVPNPlanWithoutTrialVariant } from '../../helpers/useIsVPNPlanWithoutTrialVariant';
import AccountDetailsForm from './AccountDetailsForm';

const AccountDetailsStep = ({ onSuccess }: { onSuccess: () => Promise<void> }) => {
    const history = useHistory();
    const location = useLocation();
    const payments = usePaymentOptimistic();
    const { selectedPlan } = payments;
    const { loginUrl } = useSignup();

    const isVPNPlanWithoutTrial = useIsVPNPlanWithoutTrialVariant(selectedPlan.name);

    return (
        <ReferralLayout>
            <SignupHeader signInHref={loginUrl} />

            <Wrapper marginTop="5vh">
                <SignupMain>
                    <Button
                        onClick={() => {
                            history.push({
                                pathname: ACCOUNT_PATHS.REFERRAL_PLAN_SELECTION,
                                search: location.search,
                            });
                        }}
                        shape="ghost"
                        size="small"
                        className="inline-flex gap-1 items-center self-start ml-custom"
                        style={{ '--ml-custom': 'calc(var(--padding-inline) * -1)' }}
                        data-testid="back-button"
                    >
                        <IcArrowLeft className="shrink-0" />
                        {c('Action').t`Go back`}
                    </Button>
                    <AccountDetailsForm onSuccess={onSuccess} />
                </SignupMain>
                <SignupAside>
                    <PricingCard step={isVPNPlanWithoutTrial ? 'payment' : 'account-details'} />
                </SignupAside>
            </Wrapper>

            <Footer />
        </ReferralLayout>
    );
};

export default AccountDetailsStep;
