import { useContext } from 'react';

import { format } from 'date-fns';
import { c, msgid } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import ModalTwo, { ModalContext, type ModalProps } from '@proton/components/components/modalTwo/Modal';
import { ModalHeaderCloseButton } from '@proton/components/components/modalTwo/ModalHeader';
import { IcCheckmark } from '@proton/icons/icons/IcCheckmark';
import { PLAN_NAMES, PLANS } from '@proton/payments/core/constants';
import { dateLocale } from '@proton/shared/lib/i18n';

import { FreeTrialPlanCard } from './FreeTrialPlanCard';

import './FreeTrialBYOEModal.scss';

interface FreePlanNoteProps {
    freeStorageLimit?: string;
    overFreeStorageGracePeriodDays?: number;
}

type Payment =
    | {
          hasCard: true;
          cardLastFour?: string;
          onKeepMailPlus: () => void;
          onCancelTrial: () => void;
      }
    | (FreePlanNoteProps & {
          hasCard: false;
          onManageRenewal: () => void;
          onGoBackToFree: () => void;
      });

interface Props extends Pick<ModalProps, 'open' | 'onExit'> {
    onClose: () => void;
    trialEndDate: Date;
    daysLeft: number;
    /** The monthly renewal price in the subscription's billing currency, if available. */
    monthlyPrice?: string;
    payment: Payment;
}

const mailPlusName = PLAN_NAMES[PLANS.MAIL];

const ReminderRecap = () => {
    const reasons = [
        { id: 'dark-web-monitoring', label: c('Info').t`Get a heads-up if your email turns up on the dark web.` },
        {
            id: 'extra-addresses',
            label: c('Info').t`Sign up for what you love without sharing your main email address.`,
        },
        { id: 'storage', label: c('Info').t`Give your inbox room to grow with 15 GB of storage.` },
    ];

    return (
        <ul className="unstyled m-0 flex flex-column gap-2 py-4">
            {reasons.map(({ id, label }) => (
                <li key={id} className="flex flex-nowrap items-start gap-2">
                    <IcCheckmark className="shrink-0 mt-0.5" />
                    <span>{label}</span>
                </li>
            ))}
        </ul>
    );
};

const ReminderHeading = ({
    daysLeft,
    trialEndLabel,
    monthlyPrice,
    hasCard,
}: Pick<Props, 'daysLeft' | 'monthlyPrice'> & {
    hasCard: boolean;
    trialEndLabel: string;
}) => {
    const { id } = useContext(ModalContext);
    const reactivate = c('Action subscription').t`Reactivate`;
    const yourSubscriptions = c('Title').t`Your subscriptions`;
    let description = c('Info')
        .t`To keep these benefits, add a payment method if needed, then select "${reactivate}" under "${yourSubscriptions}" by ${trialEndLabel}.`;
    if (hasCard) {
        description = monthlyPrice
            ? c('Info').t`${mailPlusName} will renew for ${monthlyPrice}/month on ${trialEndLabel}.`
            : c('Info').t`${mailPlusName} will renew on ${trialEndLabel}.`;
    }

    return (
        <>
            <h1 id={id} className="m-0 text-4xl text-bold lh130 text-center text-wrap-balance">
                {hasCard
                    ? c('Title').ngettext(
                          msgid`Your ${mailPlusName} trial ends in ${daysLeft} day`,
                          `Your ${mailPlusName} trial ends in ${daysLeft} days`,
                          daysLeft
                      )
                    : c('Title').t`Keep ${mailPlusName} after your trial`}
            </h1>
            <p id={`${id}-description`} className="m-0 color-weak text-center">
                {description}
                {hasCard && <span className="block mt-2">{c('Info').t`With ${mailPlusName}, you can:`}</span>}
            </p>
        </>
    );
};

const FreePlanNote = ({ freeStorageLimit, overFreeStorageGracePeriodDays }: FreePlanNoteProps) => {
    return (
        <p className="m-0 text-sm color-weak text-center">
            {c('Info').t`Your imported emails will remain in your account.`}{' '}
            {freeStorageLimit &&
                (overFreeStorageGracePeriodDays && overFreeStorageGracePeriodDays > 0
                    ? c('Info').ngettext(
                          msgid`Free includes ${freeStorageLimit} of storage, so you'll have ${overFreeStorageGracePeriodDays} day to free up space or upgrade.`,
                          `Free includes ${freeStorageLimit} of storage, so you'll have ${overFreeStorageGracePeriodDays} days to free up space or upgrade.`,
                          overFreeStorageGracePeriodDays
                      )
                    : c('Info').t`Free includes ${freeStorageLimit} of storage.`)}
        </p>
    );
};

export const FreeTrialReminderModal = ({
    daysLeft,
    trialEndDate,
    monthlyPrice,
    payment,
    open,
    onClose,
    onExit,
}: Props) => {
    const trialEndLabel = format(trialEndDate, 'PP', { locale: dateLocale });
    const cardLastFour = payment.hasCard ? payment.cardLastFour : undefined;
    const noCardPriceNote = monthlyPrice
        ? c('Info').t`${monthlyPrice}/month after the trial. Cancel anytime.`
        : c('Info').t`Cancel anytime.`;

    return (
        <ModalTwo open={open} onClose={onClose} onExit={onExit} className="overflow-auto" fullscreenOnMobile>
            <ModalHeaderCloseButton buttonProps={{ className: 'absolute top-0 end-0 z-1 m-3 sm:m-4' }} />
            <div className="free-trial-hero flex flex-column gap-2 px-4 sm:px-8 pt-12">
                <FreeTrialPlanCard
                    planName={mailPlusName}
                    headline={c('Info').ngettext(msgid`${daysLeft} day left`, `${daysLeft} days left`, daysLeft)}
                    caption={c('Info').t`Trial ends ${trialEndLabel}`}
                />
                <ReminderHeading
                    daysLeft={daysLeft}
                    trialEndLabel={trialEndLabel}
                    monthlyPrice={monthlyPrice}
                    hasCard={payment.hasCard}
                />
                <ReminderRecap />
            </div>
            <div className="flex flex-column gap-2 px-4 sm:px-8 pt-6 pb-8">
                <Button
                    color="norm"
                    fullWidth
                    onClick={payment.hasCard ? payment.onKeepMailPlus : payment.onManageRenewal}
                >
                    {payment.hasCard ? c('Action').t`Keep ${mailPlusName}` : c('Action').t`Manage renewal`}
                </Button>
                <Button fullWidth onClick={payment.hasCard ? payment.onCancelTrial : payment.onGoBackToFree}>
                    {payment.hasCard ? c('Action').t`Cancel renewal` : c('Action').t`Continue with Free`}
                </Button>
                {!payment.hasCard && (
                    <FreePlanNote
                        freeStorageLimit={payment.freeStorageLimit}
                        overFreeStorageGracePeriodDays={payment.overFreeStorageGracePeriodDays}
                    />
                )}
                <p className="m-0 text-sm color-weak text-center">
                    {payment.hasCard ? (
                        <>
                            {monthlyPrice && (
                                <>
                                    {cardLastFour
                                        ? c('Info')
                                              .t`We'll charge ${monthlyPrice} to your card ending in ${cardLastFour} on ${trialEndLabel}.`
                                        : c('Info').t`We'll charge ${monthlyPrice} on ${trialEndLabel}.`}{' '}
                                </>
                            )}
                            {c('Info')
                                .t`Cancel anytime. Your imported emails will remain in your account if you switch to Free.`}
                        </>
                    ) : (
                        noCardPriceNote
                    )}
                </p>
            </div>
        </ModalTwo>
    );
};
