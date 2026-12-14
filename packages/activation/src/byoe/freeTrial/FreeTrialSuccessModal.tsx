import { useContext } from 'react';

import { format } from 'date-fns';
import { c, msgid } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import ModalTwo, { ModalContext, type ModalProps } from '@proton/components/components/modalTwo/Modal';
import ModalTwoHeader from '@proton/components/components/modalTwo/ModalHeader';
import { PLANS, PLAN_NAMES } from '@proton/payments/core/constants';
import { dateLocale } from '@proton/shared/lib/i18n';
import cardBackground from '@proton/styles/assets/img/illustrations/free-trial-success-card.svg';
import confetti from '@proton/styles/assets/img/illustrations/free-trial-success-confetti.svg';
import planIcon from '@proton/styles/assets/img/illustrations/free-trial-success-plan-icon.svg';

import { FreeTrialPriceNote } from './FreeTrialPriceNote';
import { BYOE_FREE_TRIAL_MONTHS } from './constants';
import { useFreeTrialPlan } from './useFreeTrialPlan';

import './FreeTrialBYOEModal.scss';

interface Props extends ModalProps {
    /** Shown on the card. Hidden when the activation does not tell it. */
    trialEndDate?: Date;
    onCreateAddress: () => void;
    onGoToInbox: () => void;
}

/** Rendered inside `ModalTwo` to reuse the ids its dialog points `aria-labelledby` and `aria-describedby` at. */
const SuccessHeading = ({ mailPlusName }: { mailPlusName: string }) => {
    const { id } = useContext(ModalContext);

    return (
        <div className="flex flex-column gap-2">
            <h1 id={id} className="text-break text-4xl text-wrap-balance">
                <strong>{c('Title').t`Your ${mailPlusName} trial is on!`}</strong>
            </h1>
            <p id={`${id}-description`} className="m-0 color-weak text-wrap-balance">
                {c('Description')
                    .t`Try your first Plus feature: create an extra email address for shopping, newsletters, or whatever you need.`}
            </p>
        </div>
    );
};

/** Last step of the free trial: the trial is active, the user is invited to use the first Plus feature. */
export const FreeTrialSuccessModal = ({ trialEndDate, onCreateAddress, onGoToInbox, ...rest }: Props) => {
    const { monthlyPrice } = useFreeTrialPlan();
    const mailPlusName = PLAN_NAMES[PLANS.MAIL];
    const trialEndLabel = trialEndDate && format(trialEndDate, 'PP', { locale: dateLocale });

    return (
        <ModalTwo
            size="medium"
            fullscreenOnMobile
            {...rest}
            className="free-trial-success-modal"
            data-testid="EasySwitch:FreeTrialSuccessModal"
        >
            <ModalTwoHeader />
            <div className="free-trial-success-hero flex items-center justify-center">
                <div className="free-trial-success-pass relative">
                    <img src={confetti} alt="" className="absolute inset-0 w-full h-full" />
                    <div
                        className="free-trial-success-card flex flex-column justify-space-between p-5"
                        style={{ backgroundImage: `url("${cardBackground}")` }}
                    >
                        <div className="flex flex-nowrap items-center gap-2">
                            <img src={planIcon} alt="" width={28} height={28} />
                            <span className="text-semibold">{mailPlusName}</span>
                        </div>
                        <div className="flex flex-column">
                            <span className="text-2xl text-bold">
                                {c('Info').ngettext(
                                    msgid`${BYOE_FREE_TRIAL_MONTHS} month free`,
                                    `${BYOE_FREE_TRIAL_MONTHS} months free`,
                                    BYOE_FREE_TRIAL_MONTHS
                                )}
                            </span>
                            {trialEndLabel && (
                                <span className="free-trial-success-card-until">{c('Info')
                                    .t`Free until ${trialEndLabel}`}</span>
                            )}
                        </div>
                    </div>
                </div>
            </div>
            <div className="flex flex-column items-center gap-4 px-8 pt-6 pb-8 text-center">
                <SuccessHeading mailPlusName={mailPlusName} />
                <div className="flex flex-column items-center gap-2 w-full">
                    <Button
                        color="norm"
                        fullWidth
                        onClick={onCreateAddress}
                        data-testid="FreeTrialSuccessModal:createAddress"
                    >
                        {c('Action').t`Create an email address`}
                    </Button>
                    <Button shape="ghost" fullWidth onClick={onGoToInbox} data-testid="FreeTrialSuccessModal:goToInbox">
                        {c('Action').t`Go to inbox`}
                    </Button>
                    <FreeTrialPriceNote monthlyPrice={monthlyPrice} />
                </div>
            </div>
        </ModalTwo>
    );
};
