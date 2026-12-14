import { useState } from 'react';

import { format } from 'date-fns';
import { c, msgid } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import type { ModalProps } from '@proton/components/components/modalTwo/Modal';
import useLoading from '@proton/hooks/useLoading';
import { PLANS, PLAN_NAMES } from '@proton/payments/core/constants';
import { getApiErrorMessage } from '@proton/shared/lib/api/helpers/apiErrorHelper';
import { dateLocale } from '@proton/shared/lib/i18n';
import clsx from '@proton/utils/clsx';

import { FreeTrialModalLayout } from './FreeTrialModalLayout';
import { FreeTrialNoCardNote } from './FreeTrialNoCardNote';
import { FreeTrialPill } from './FreeTrialPill';
import { BYOE_FREE_TRIAL_MONTHS } from './constants';
import { getFreeTrialDates } from './getFreeTrialDates';
import { useFreeTrialPlan } from './useFreeTrialPlan';

interface StepProps {
    title: string;
    description: string;
    active?: boolean;
}

const Step = ({ title, description, active = false }: StepProps) => (
    <li className="free-trial-timeline-step flex flex-nowrap items-start gap-3">
        <span
            className={clsx(
                'free-trial-timeline-dot rounded-full shrink-0',
                active && 'free-trial-timeline-dot--active'
            )}
            aria-hidden="true"
        />
        <span className="flex flex-column">
            <span className="text-semibold">{title}</span>
            <span className="color-weak text-sm">{description}</span>
        </span>
    </li>
);

interface Props extends Omit<ModalProps, 'onSubmit'> {
    /** Starts the trial without a card. Rejects when the activation fails. */
    onActivate: () => Promise<void>;
    onNotNow: () => void;
}

/** Cardless variant of the free trial: no card is asked, the account goes back to Free when the trial ends. */
export const FreeTrialNoCardModal = ({ onActivate, onNotNow, ...rest }: Props) => {
    const plan = useFreeTrialPlan();
    const [activating, withActivating] = useLoading();
    const [error, setError] = useState<string>();
    // The trial starts today: the dates are fixed when the modal opens
    const [{ reminderDate, trialEndDate }] = useState(() => getFreeTrialDates(new Date()));
    const mailPlusName = PLAN_NAMES[PLANS.MAIL];
    const reminderLabel = format(reminderDate, 'PP', { locale: dateLocale });
    const trialEndLabel = format(trialEndDate, 'PP', { locale: dateLocale });

    const handleActivate = () => {
        setError(undefined);
        return withActivating(async () => {
            try {
                await onActivate();
            } catch (e) {
                setError(getApiErrorMessage(e) || c('Error').t`We couldn't start your free trial. Please try again.`);
            }
        });
    };

    return (
        <FreeTrialModalLayout
            {...rest}
            // The modal cannot be closed while the trial is activating, or the user would miss the result
            onClose={activating ? undefined : rest.onClose}
            closeDisabled={activating}
            disableCloseOnEscape={activating}
            data-testid="EasySwitch:FreeTrialNoCardModal"
            left={
                <>
                    <FreeTrialPill>{c('Label').t`Limited-time offer`}</FreeTrialPill>
                    <div className="flex flex-column items-center gap-6 w-full">
                        <div className="flex flex-column items-center gap-2 text-center">
                            <h1 className="text-break text-4xl text-wrap-balance">
                                <strong>{c('Title').t`Start your free trial`}</strong>
                            </h1>
                            <p className="m-0 color-weak text-wrap-balance">
                                {c('Description').ngettext(
                                    msgid`${BYOE_FREE_TRIAL_MONTHS} month of ${mailPlusName}, free. ${plan.todayPrice} today.`,
                                    `${BYOE_FREE_TRIAL_MONTHS} months of ${mailPlusName}, free. ${plan.todayPrice} today.`,
                                    BYOE_FREE_TRIAL_MONTHS
                                )}
                            </p>
                        </div>
                        <ol className="unstyled m-0 flex flex-column gap-4 w-full">
                            <Step
                                active
                                title={c('Title').t`Today`}
                                description={c('Description').t`Full ${mailPlusName} access`}
                            />
                            <Step
                                title={reminderLabel}
                                description={c('Description').t`We’ll remind you before it ends`}
                            />
                            <Step
                                title={trialEndLabel}
                                description={c('Description').t`Back to Free, unless you upgrade`}
                            />
                        </ol>
                        {error && (
                            <p
                                role="alert"
                                className="m-0 color-danger text-sm text-center"
                                data-testid="FreeTrialNoCardModal:error"
                            >
                                {error}
                            </p>
                        )}
                        <div className="flex flex-column items-center gap-2 w-full">
                            <Button
                                color="norm"
                                fullWidth
                                loading={activating}
                                onClick={handleActivate}
                                data-testid="FreeTrialNoCardModal:activate"
                            >
                                {c('Action').t`Activate free trial`}
                            </Button>
                            <Button
                                shape="ghost"
                                fullWidth
                                disabled={activating}
                                onClick={onNotNow}
                                data-testid="FreeTrialNoCardModal:notNow"
                            >
                                {c('Action').t`Not now`}
                            </Button>
                            <p className="m-0 color-weak text-sm text-center">{c('Description')
                                .t`Nothing to cancel. Upgrade anytime.`}</p>
                        </div>
                    </div>
                </>
            }
            right={<FreeTrialNoCardNote />}
        />
    );
};
