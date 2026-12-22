import { c } from 'ttag';

import { IcExclamationCircle } from '@proton/icons/icons/IcExclamationCircle';
import { IcLink } from '@proton/icons/icons/IcLink';
import { IcPaperClip } from '@proton/icons/icons/IcPaperClip';
import { IcShield } from '@proton/icons/icons/IcShield';
import { IcUser } from '@proton/icons/icons/IcUser';
import { BRAND_NAME, LUMO_SHORT_APP_NAME } from '@proton/shared/lib/constants';

const ScamCheckIntro = () => {
    const checks = [
        { Icon: IcUser, text: c('Lumo safety check').t`Who sent it` },
        { Icon: IcLink, text: c('Lumo safety check').t`Where the links go` },
        { Icon: IcExclamationCircle, text: c('Lumo safety check').t`Requests for money, passwords or quick action` },
        { Icon: IcPaperClip, text: c('Lumo safety check').t`Attachment names` },
        { Icon: IcShield, text: c('Lumo safety check').t`${BRAND_NAME}'s warnings` },
    ];

    return (
        <>
            <p className="mt-0 mb-3">{c('Lumo safety check')
                .t`Not sure about this email? Let ${LUMO_SHORT_APP_NAME} take a look.`}</p>
            <p className="m-0 mb-2 text-semibold">{c('Lumo safety check').t`Checks`}</p>
            <ul className="unstyled mt-0 mb-3">
                {checks.map(({ Icon, text }) => {
                    return (
                        <li key={text} className="flex flex-nowrap items-center gap-2 mb-2">
                            <Icon className="lumo-color-glyph-brand shrink-0" />
                            <span>{text}</span>
                        </li>
                    );
                })}
            </ul>
            <p className="mt-0 mb-2 color-weak text-sm">{c('Lumo safety check').t`Sent encrypted.`}</p>
            <p className="m-0 color-weak text-sm">
                {c('Lumo safety check').t`It can be wrong. If nothing is found, the email may still be unsafe.`}
            </p>
        </>
    );
};

export default ScamCheckIntro;
