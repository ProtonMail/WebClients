import { c } from 'ttag';

import { useReferralInfo } from '@proton/account/referralInfo/hooks';
import { Button } from '@proton/atoms/Button/Button';
import { SkeletonLoader } from '@proton/atoms/SkeletonLoader/SkeletonLoader';
import { IcShield2CheckFilled } from '@proton/icons/icons/IcShield2CheckFilled';
import { usePaymentOptimistic } from '@proton/payments-ui/ui/context/PaymentContextOptimistic';
import { TRIAL_DURATION_DAYS } from '@proton/payments/core/constants';
import { BRAND_NAME } from '@proton/shared/lib/constants';

import { SwitchSignupType } from '../../../../shared/accountDetails/SwitchSignupType';
import { useAccountDetailsForm } from '../../../../shared/accountDetails/useAccountDetailsForm';
import clubic from '../../assets/images/clubic.svg';
import pcmag from '../../assets/images/pcmag.svg';
import wired from '../../assets/images/wired.svg';
import Terms from '../../components/Terms';
import { useIsVPNPlanWithoutTrialVariant } from '../../helpers/useIsVPNPlanWithoutTrialVariant';

const AccountDetailsForm = ({ onSuccess }: { onSuccess: () => Promise<void> }) => {
    const { step, submitting, loadingChallenge, emailInput, passwordInputs, formProps } = useAccountDetailsForm({
        onSuccess,
    });
    const [referralInfo, loadingReferralInfo] = useReferralInfo();

    const payments = usePaymentOptimistic();
    const { selectedPlan } = payments;

    const isVPNPlanWithoutTrial = useIsVPNPlanWithoutTrialVariant(selectedPlan.name);

    const headline = isVPNPlanWithoutTrial
        ? c('Signup').t`Sign up and get ${referralInfo.uiData.refereeRewardAmount} in credits`
        : c('Signup').t`Try ${BRAND_NAME} for ${TRIAL_DURATION_DAYS} days free`;

    const description = isVPNPlanWithoutTrial
        ? undefined
        : c('Signup').t`Sign up and get ${referralInfo.uiData.refereeRewardAmount} in credits`;

    return (
        <form {...formProps}>
            {loadingReferralInfo ? (
                <SkeletonLoader width="70%" height="1.4rem" />
            ) : (
                <h1 className="font-arizona text-semibold text-8xl lh120">
                    {step === 'email' ? headline : c('Signup').t`Set your password`}
                </h1>
            )}

            {description && (
                <div className="mt-0 mb-6">
                    {loadingReferralInfo ? (
                        <SkeletonLoader width="70%" height="1.4rem" />
                    ) : (
                        <p className="m-0 text-lg">{description}</p>
                    )}
                </div>
            )}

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
                <div className="grid grid-cols-3 gap-2 mt-8 lg:mt-12 mb-4 lg:mb-0">
                    <img src={pcmag} alt="" className="max-w-full mx-auto" width={65} height={70} />
                    <img src={wired} alt="" className="max-w-full mx-auto" width={81} height={70} />
                    <img src={clubic} alt="" className="max-w-full mx-auto" width={68} height={70} />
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
