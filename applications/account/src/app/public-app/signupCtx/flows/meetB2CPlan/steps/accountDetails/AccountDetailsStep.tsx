import { useSignup } from '../../../../context/SignupContext';
import { SignupAside } from '../../../../shared/layout/SignupAside';
import { SignupFooter } from '../../../../shared/layout/SignupFooter';
import { SignupHeader } from '../../../../shared/layout/SignupHeader';
import { SignupMain } from '../../../../shared/layout/SignupMain';
import { SignupWrapper } from '../../../../shared/layout/SignupWrapper';
import MeetB2CPlanLayout from '../../components/MeetB2CPlanLayout';
import { PricingCard } from '../../components/PricingCard/PricingCard';
import AccountDetailsForm from './AccountDetailsForm';

import '../../../../shared/styles/arizona.scss';

const AccountDetailsStep = ({ onSuccess }: { onSuccess: () => Promise<void> }) => {
    const { loginUrl } = useSignup();

    return (
        <MeetB2CPlanLayout>
            <SignupHeader signInHref={loginUrl} />

            <SignupWrapper minHeight="calc(100vh - 4.25rem - 3.85rem)">
                <SignupMain>
                    <AccountDetailsForm onSuccess={onSuccess} />
                </SignupMain>
                <SignupAside>
                    <PricingCard step="payment" />
                </SignupAside>
            </SignupWrapper>

            <SignupFooter />
        </MeetB2CPlanLayout>
    );
};

export default AccountDetailsStep;
