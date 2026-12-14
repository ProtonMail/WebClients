import { c } from 'ttag';

import inactiveImg from '@proton/styles/assets/img/breach-alert/img-no-breaches-found-inactive.svg';
import noBreachesImg from '@proton/styles/assets/img/breach-alert/img-no-breaches-found.svg';

import { SettingsIllustrationCard } from '../account/SettingsIllustrationCard';

interface Props {
    /** `off`: monitoring isn't on, or the plan doesn't include it. `clear`: on, with no breach found */
    status: 'off' | 'clear';
}

/** Security › Dark Web Monitoring: what's below the toggles when there's no breach to list */
const DarkWebMonitoringStatusCard = ({ status }: Props) => {
    if (status === 'off') {
        return (
            <SettingsIllustrationCard image={inactiveImg}>{c('Info')
                .t`Start monitoring the dark web`}</SettingsIllustrationCard>
        );
    }

    return (
        <SettingsIllustrationCard image={noBreachesImg} variant="card">
            <span className="text-semibold color-success">{c('Title')
                .t`No account information was found in any data breaches`}</span>
        </SettingsIllustrationCard>
    );
};

export default DarkWebMonitoringStatusCard;
