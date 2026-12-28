import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { IcShield2CheckFilled } from '@proton/icons/icons/IcShield2CheckFilled';
import clsx from '@proton/utils/clsx';

import Terms from '../../../../components/Terms';
import { SwitchSignupType } from '../../../../shared/accountDetails/SwitchSignupType';
import { useAccountDetailsForm } from '../../../../shared/accountDetails/useAccountDetailsForm';
import digitaltrends from '../../assets/images/digitaltrends.svg';
import pcmag from '../../assets/images/pcmag.svg';
import techradar from '../../assets/images/techradar.svg';

const AccountDetailsForm = ({ onSuccess }: { onSuccess: () => Promise<void> }) => {
    const { step, submitting, loadingChallenge, emailInput, passwordInputs, formProps } = useAccountDetailsForm({
        onSuccess,
    });

    return (
        <form {...formProps}>
            <h1 className="font-arizona text-semibold text-8xl">
                {step === 'email' ? c('Signup').t`Sign up, protect your files` : c('Signup').t`Set your password`}
            </h1>
            <SwitchSignupType ownEmailLabel={c('Signup').t`use your own email.`} />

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

            <div className="text-center mt-4">
                <span className="color-success">
                    <IcShield2CheckFilled className="align-text-bottom mr-1" />
                    <span>{c('Info').t`End-to-end encrypted`}</span>
                </span>
            </div>

            {step === 'email' && (
                <div className="grid grid-cols-3 mt-8 lg:mt-12">
                    <img src={techradar} alt="" className="w-full" width={144} height={78} />
                    <img src={pcmag} alt="" className="w-full" width={144} height={78} />
                    <img src={digitaltrends} alt="" className="w-full" width={144} height={78} />
                </div>
            )}

            <footer className={clsx('mt-8', step === 'email' && 'visibility-hidden')}>
                <Terms className="mt-4" />
            </footer>
        </form>
    );
};

export default AccountDetailsForm;
