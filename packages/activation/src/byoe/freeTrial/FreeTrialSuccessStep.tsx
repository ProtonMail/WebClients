import { useContext } from 'react';

import { format } from 'date-fns';
import { c, msgid } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { ModalContext } from '@proton/components/components/modalTwo/Modal';
import { PLANS, PLAN_NAMES } from '@proton/payments/core/constants';
import { dateLocale } from '@proton/shared/lib/i18n';
import cardBackground from '@proton/styles/assets/img/illustrations/free-trial-success-card.svg';
import planIcon from '@proton/styles/assets/img/illustrations/free-trial-success-plan-icon.svg';

import { FreeTrialPriceNote } from './FreeTrialPriceNote';
import { BYOE_FREE_TRIAL_DAYS } from './constants';
import { useFreeTrialPlan } from './useFreeTrialPlan';

interface Props {
    /** Shown on the card. Hidden when the activation does not tell it. */
    trialEndDate?: Date;
    onCreateAddress: () => void;
    onGoToInbox: () => void;
    noCard?: boolean;
}

/** Rendered inside `ModalTwo` to reuse the ids its dialog points `aria-labelledby` and `aria-describedby` at. */
const SuccessHeading = ({ mailPlusName }: { mailPlusName: string }) => {
    const { id } = useContext(ModalContext);

    return (
        <div className="flex flex-column gap-2">
            <h1 id={id} className="text-break text-4xl lh130 text-wrap-balance">
                <strong>{c('Title').t`Your ${mailPlusName} trial is on!`}</strong>
            </h1>
            <p id={`${id}-description`} className="m-0 color-weak text-wrap-balance">
                {c('Description')
                    .t`Try your first Plus feature: create an extra email address for shopping, newsletters, or whatever you need.`}
            </p>
        </div>
    );
};

/** Content of the success step: the trial is active, the user is invited to use the first Plus feature. */
export const FreeTrialSuccessStep = ({ trialEndDate, onCreateAddress, onGoToInbox, noCard }: Props) => {
    const { monthlyPrice } = useFreeTrialPlan();
    const mailPlusName = PLAN_NAMES[PLANS.MAIL];
    const trialEndLabel = trialEndDate && format(trialEndDate, 'PP', { locale: dateLocale });

    return (
        <>
            <div className="free-trial-success-hero flex flex-column items-center gap-4 px-8 pt-12 text-center">
                <div className="flex justify-center w-full pt-3 pb-8">
                    <div
                        className="free-trial-success-card flex flex-column justify-space-between gap-6 w-full max-w-custom min-h-custom rounded-xl shadow-lifted shadow-color-primary p-5 text-left"
                        style={{
                            '--max-w-custom': '16.5rem',
                            '--min-h-custom': '10rem',
                            backgroundImage: `url("${cardBackground}")`,
                        }}
                    >
                        <div className="flex flex-nowrap items-center gap-2">
                            <img src={planIcon} alt="" width={28} height={28} />
                            <span className="text-semibold">{mailPlusName}</span>
                        </div>
                        <div className="flex flex-column">
                            <span className="text-4xl text-bold">
                                {c('Info').ngettext(
                                    msgid`${BYOE_FREE_TRIAL_DAYS} day free`,
                                    `${BYOE_FREE_TRIAL_DAYS} days free`,
                                    BYOE_FREE_TRIAL_DAYS
                                )}
                            </span>
                            {trialEndLabel && (
                                <span className="text-sm opacity-80">{c('Info').t`Free until ${trialEndLabel}`}</span>
                            )}
                        </div>
                    </div>
                </div>
                <SuccessHeading mailPlusName={mailPlusName} />
            </div>
            <div className="flex flex-column items-center gap-2 px-8 pt-6 pb-8 text-center">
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
                </div>
                {!noCard && <FreeTrialPriceNote monthlyPrice={monthlyPrice} />}
            </div>
        </>
    );
};
