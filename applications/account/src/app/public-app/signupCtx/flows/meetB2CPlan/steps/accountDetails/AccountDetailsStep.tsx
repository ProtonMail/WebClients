import { SignupAccountDetailsStep } from '../../../../shared/steps/SignupAccountDetailsStep';
import MeetB2CPlanLayout from '../../components/MeetB2CPlanLayout';
import { PricingCard } from '../../components/PricingCard/PricingCard';
import AccountDetailsForm from './AccountDetailsForm';

const AccountDetailsStep = ({ onSuccess }: { onSuccess: () => Promise<void> }) => {
    return (
        <SignupAccountDetailsStep
            layout={MeetB2CPlanLayout}
            minHeight="calc(100vh - 4.25rem - 3.85rem)"
            aside={<PricingCard step="payment" />}
        >
            <AccountDetailsForm onSuccess={onSuccess} />
        </SignupAccountDetailsStep>
    );
};

export default AccountDetailsStep;
