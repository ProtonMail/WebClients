import { useContext } from 'react';

import { c, msgid } from 'ttag';

import { ModalContext } from '@proton/components/components/modalTwo/Modal';
import { PLANS, PLAN_NAMES } from '@proton/payments/core/constants';

import { BYOE_FREE_TRIAL_DAYS } from './constants';

interface Props {
    todayPrice: string;
}

export const FreeTrialActivationHeading = ({ todayPrice }: Props) => {
    const { id } = useContext(ModalContext);
    const mailPlusName = PLAN_NAMES[PLANS.MAIL];

    return (
        <div className="flex flex-column items-center gap-2 text-center">
            <h1 id={id} className="text-break text-4xl lh130 text-bold text-wrap-balance">
                {c('Title').t`Start your free trial`}
            </h1>
            <p id={`${id}-description`} className="m-0 color-weak text-wrap-balance">
                {c('Description').ngettext(
                    msgid`${BYOE_FREE_TRIAL_DAYS} day of ${mailPlusName}, free. ${todayPrice} today.`,
                    `${BYOE_FREE_TRIAL_DAYS} days of ${mailPlusName}, free. ${todayPrice} today.`,
                    BYOE_FREE_TRIAL_DAYS
                )}
            </p>
        </div>
    );
};
