import { SignupAccountDetailsStep } from '../../../../shared/steps/SignupAccountDetailsStep';
import GenericStartLayout from '../../components/GenericStartLayout';
import { PricingCard } from '../../components/PricingCard/PricingCard';
import AccountDetailsForm from './AccountDetailsForm';

const AccountDetailsStep = ({ onSuccess }: { onSuccess: () => Promise<void> }) => {
    return (
        <SignupAccountDetailsStep
            layout={GenericStartLayout}
            minHeight="calc(100vh - 4.25rem - 3.85rem)"
            aside={<PricingCard />}
        >
            <AccountDetailsForm onSuccess={onSuccess} />
        </SignupAccountDetailsStep>
    );
};

export default AccountDetailsStep;
