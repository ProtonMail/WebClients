import { c } from 'ttag';

import { selectUserSentinel } from '@proton/account/recovery/sentinelSelectors';
import SettingsNavItem from '@proton/components/containers/layout/SettingsNavItem';
import { StatusBadge, StatusBadgeStatus } from '@proton/components/containers/layout/StatusBadge';
import { IcShieldHalfFilled } from '@proton/icons/icons/IcShieldHalfFilled';
import { useSelector } from '@proton/redux-shared-store/sharedProvider';

interface Props {
    to: string;
    title: string;
}

const SentinelBadge = () => {
    // Same source as the Sentinel subpage toggle, so both always agree (it includes Sentinel enforced by an organization)
    const { loading, checked, eligible } = useSelector(selectUserSentinel);

    if (loading) {
        return <StatusBadge status={StatusBadgeStatus.Off} loading />;
    }

    // Checked before eligibility: an organization can enforce Sentinel for members whose own plan doesn't include it
    if (checked) {
        return <StatusBadge status={StatusBadgeStatus.On} text={c('Status').t`On`} />;
    }

    // Sentinel needs a paid plan: the subpage offers the upgrade
    if (!eligible) {
        // translator: badge inviting users whose plan doesn't include Proton Sentinel to upgrade and turn it on
        return <StatusBadge status={StatusBadgeStatus.Upsell} text={c('Status').t`Activate`} />;
    }

    return <StatusBadge status={StatusBadgeStatus.Off} text={c('Status').t`Off`} />;
};

const SentinelNavItem = ({ to, title }: Props) => {
    return (
        <SettingsNavItem to={to} icon={IcShieldHalfFilled} title={title}>
            <SentinelBadge />
        </SettingsNavItem>
    );
};

export default SentinelNavItem;
