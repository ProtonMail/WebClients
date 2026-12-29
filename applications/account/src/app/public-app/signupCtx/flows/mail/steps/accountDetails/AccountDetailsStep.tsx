import { APPS } from '@proton/shared/lib/constants';

import { SignupAccountDetailsStep } from '../../../../shared/steps/SignupAccountDetailsStep';
import MailLayout from '../../components/MailLayout';
import { PricingCardVariantA } from '../../components/PricingCard/PricingCardVariantA';
import { PricingCardVariantB } from '../../components/PricingCard/PricingCardVariantB';
import { PricingCardVariantC } from '../../components/PricingCard/PricingCardVariantC';
import useMailSignupVariant, { MAIL_SIGNUP_VARIANTS } from '../../hooks/useMailSignupVariant';
import AccountDetailsForm from './AccountDetailsForm';

const AccountDetailsStep = ({ onSuccess }: { onSuccess: () => Promise<void> }) => {
    const variant = useMailSignupVariant();

    return (
        <SignupAccountDetailsStep
            layout={MailLayout}
            app={APPS.PROTONMAIL}
            minHeight="calc(100vh - 4.25rem - 4rem)"
            aside={
                <>
                    {variant === MAIL_SIGNUP_VARIANTS.A && <PricingCardVariantA />}
                    {variant === MAIL_SIGNUP_VARIANTS.B && <PricingCardVariantB />}
                    {variant === MAIL_SIGNUP_VARIANTS.C && <PricingCardVariantC />}
                </>
            }
        >
            <AccountDetailsForm onSuccess={onSuccess} />
        </SignupAccountDetailsStep>
    );
};

export default AccountDetailsStep;
