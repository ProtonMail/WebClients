import { c } from 'ttag';

import MailLogo from '@proton/components/components/logo/MailLogo';
import { IcCheckmark } from '@proton/icons/icons/IcCheckmark';
import gmailLogo from '@proton/styles/assets/img/illustrations/gmail-logo.svg';

/** Right side of the free trial modal. The motion is CSS only, see FreeTrialBYOEModal.scss. */
const getSize = (size: string) => ({ '--w-custom': size, '--h-custom': size });

const FreeTrialBYOEAside = () => {
    const benefits = [
        c('Description').t`Your emails come with you`,
        c('Description').t`No ads, no trackers`,
        c('Description').t`Google can't profile you here`,
    ];

    return (
        <div className="free-trial-byoe-aside flex flex-column items-center justify-center self-stretch gap-8 px-8 md:px-10 relative">
            <div
                className="free-trial-byoe-illustration flex flex-nowrap items-center justify-center relative z-up"
                aria-hidden="true"
            >
                <div
                    className="free-trial-byoe-tile free-trial-byoe-gmail w-custom h-custom flex items-center justify-center"
                    style={getSize('4.8125rem')}
                >
                    <img src={gmailLogo} alt="" width={46} height={35} />
                </div>
                <div className="free-trial-byoe-dots flex flex-nowrap items-center">
                    {[0, 1, 2].map((index) => (
                        <span
                            key={index}
                            className="free-trial-byoe-dot w-custom h-custom rounded-full"
                            style={{ ...getSize('0.3125rem'), '--index': index }}
                        />
                    ))}
                </div>
                <div
                    className="free-trial-byoe-tile free-trial-byoe-mail w-custom h-custom flex items-center justify-center relative"
                    style={getSize('6rem')}
                >
                    <MailLogo
                        variant="glyph-only"
                        hasTitle={false}
                        className="w-custom h-custom"
                        style={getSize('3.75rem')}
                    />
                    <span
                        className="free-trial-byoe-badge w-custom absolute rounded-full text-bold text-center"
                        style={{ '--w-custom': '1.6875rem' }}
                    >
                        3
                    </span>
                </div>
            </div>
            <ul className="unstyled m-0 flex flex-column gap-3 w-fit-content relative">
                {benefits.map((benefit, index) => (
                    <li
                        key={benefit}
                        className="free-trial-byoe-benefit flex flex-nowrap items-center gap-2 rounded-xl"
                        style={{ '--index': index }}
                    >
                        <IcCheckmark className="shrink-0" alt="" />
                        <span>{benefit}</span>
                    </li>
                ))}
            </ul>
        </div>
    );
};

export default FreeTrialBYOEAside;
