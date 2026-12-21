import { c } from 'ttag';

import { IcCheckmark } from '@proton/icons/icons/IcCheckmark';

import { FreeTrialGmailConnected } from './FreeTrialGmailConnected';

interface Props {
    mailboxSizeBytes?: number;
}

export const FreeTrialBenefitsNote = ({ mailboxSizeBytes }: Props) => {
    const benefits = [
        c('Info').t`More storage for your import`,
        c('Info').t`Premium features from day one`,
        c('Info').t`Unlimited folders and labels`,
    ];

    return (
        <div
            className="free-trial-byoe-note relative rounded-xl flex flex-column gap-4 w-full max-w-custom px-5 pt-4 pb-6"
            style={{ '--max-w-custom': '18.5rem' }}
        >
            <FreeTrialGmailConnected mailboxSizeBytes={mailboxSizeBytes} />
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
