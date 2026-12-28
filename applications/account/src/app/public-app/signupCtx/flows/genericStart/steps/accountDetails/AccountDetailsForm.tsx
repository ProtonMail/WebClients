import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { IcShield2CheckFilled } from '@proton/icons/icons/IcShield2CheckFilled';
import { BRAND_NAME } from '@proton/shared/lib/constants';

import { SwitchSignupType } from '../../../../shared/accountDetails/SwitchSignupType';
import { useAccountDetailsForm } from '../../../../shared/accountDetails/useAccountDetailsForm';
import cybernews from '../../assets/images/cybernews.svg';
import pcmag from '../../assets/images/pcmag.svg';
import slashdot from '../../assets/images/slashdot.svg';
import Terms from '../../components/Terms';

const AccountDetailsForm = ({ onSuccess }: { onSuccess: () => Promise<void> }) => {
    const { step, submitting, loadingChallenge, emailInput, passwordInputs, formProps } = useAccountDetailsForm({
        onSuccess,
    });

    return (
        <form {...formProps}>
            <h1 className="font-arizona lh120 text-5xl lg:text-7xl">
                {step === 'email'
                    ? c('Signup').t`Sign up to get everything ${BRAND_NAME} has to offer`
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
                {step === 'email' ? c('Action').t`Create free account now` : c('Action').t`Get started`}
            </Button>

            <div className="text-center mt-4">
                <span className="color-success">
                    <IcShield2CheckFilled className="align-text-bottom mr-1" />
                    <span>{c('Info').t`End-to-end encrypted`}</span>
                </span>
            </div>

            {step === 'email' && (
                <div className="grid grid-cols-3 gap-2 mt-8 lg:mt-12 mb-4 lg:mb-0">
                    <img src={cybernews} alt="" className="max-w-full mx-auto" width={113} height={70} />
                    <img src={pcmag} alt="" className="max-w-full mx-auto" width={66} height={70} />
                    <img src={slashdot} alt="" className="max-w-full mx-auto" width={74} height={70} />
                </div>
            )}

            {step === 'password' && (
                <footer className="mt-8">
                    <Terms />
                </footer>
            )}
        </form>
    );
};

export default AccountDetailsForm;
