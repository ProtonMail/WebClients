import { c } from 'ttag';

import { IcCheckmark } from '@proton/icons/icons/IcCheckmark';

import { FreeTrialGmailConnected } from './FreeTrialGmailConnected';

/** Right side of the cardless step: the "Gmail connected" note with what the trial unlocks. */
export const FreeTrialNoCardNote = () => {
    const benefits = [
        c('Info').t`Your import won’t run out of space`,
        c('Info').t`Premium features from day one`,
        c('Info').t`Unlimited folders and labels`,
    ];

    return (
        <div
            className="free-trial-byoe-note flex flex-column gap-4 w-full max-w-custom px-6 pt-4 pb-6 rounded-xl"
            style={{ '--max-w-custom': '20rem' }}
            aria-hidden="true"
        >
            <FreeTrialGmailConnected />
            <hr className="m-0 border-weak" />
            <span className="text-semibold">{c('Title').t`With free trial`}</span>
            <ul className="unstyled m-0 flex flex-column gap-4">
                {benefits.map((benefit) => (
                    <li key={benefit} className="flex flex-nowrap items-center gap-2">
                        <IcCheckmark className="shrink-0" alt="" />
                        <span>{benefit}</span>
                    </li>
                ))}
            </ul>
        </div>
    );
};
