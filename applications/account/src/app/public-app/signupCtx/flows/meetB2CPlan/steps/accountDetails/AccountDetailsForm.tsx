import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { BRAND_NAME, MEET_SHORT_APP_NAME } from '@proton/shared/lib/constants';

import { SwitchSignupType } from '../../../../shared/accountDetails/SwitchSignupType';
import { useAccountDetailsForm } from '../../../../shared/accountDetails/useAccountDetailsForm';
import Terms from '../../components/Terms';

const AccountDetailsForm = ({ onSuccess }: { onSuccess: () => Promise<void> }) => {
    const { step, submitting, loadingChallenge, emailInput, passwordInputs, formProps } = useAccountDetailsForm({
        onSuccess,
    });

    return (
        <form {...formProps}>
            <h1 className="font-arizona lh120 text-5xl lg:text-7xl text-semibold mb-2">
                {step === 'email'
                    ? c('Signup').t`Sign up to ${BRAND_NAME} ${MEET_SHORT_APP_NAME}`
                    : c('Signup').t`Set your password`}
            </h1>
            <SwitchSignupType />

            {emailInput}

            {step === 'password' && <div className="fade-in-up">{passwordInputs}</div>}

            <Button
                {...(() => {
                    if (submitting) {
                        return { loading: true };
                    }
                    if (loadingChallenge) {
                        return {
                            disabled: true,

                            noDisabledStyles: true,
                        };
                    }
                })()}
                loading={submitting}
                disabled={loadingChallenge}
                noDisabledStyles={
                    // Avoid layout shift
                    loadingChallenge
                }
                size="large"
                color="norm"
                type="submit"
                fullWidth
                pill
                className="mt-2 py-4 text-semibold"
            >
                {step === 'email' ? c('Action').t`Continue` : c('Action').t`Get started`}
            </Button>

            {step === 'email' && <div className="grid grid-cols-3 gap-2 mt-8 lg:mt-12 mb-4 lg:mb-0"></div>}

            {step === 'password' && (
                <footer className="mt-8">
                    <Terms />
                </footer>
            )}
        </form>
    );
};

export default AccountDetailsForm;
