import { useEffect, useState } from 'react';

import { c, msgid } from 'ttag';

import { useUserSettings } from '@proton/account/userSettings/hooks';
import { useSilentApi } from '@proton/app-context/useSilentApi';
import SettingsNavItem from '@proton/components/containers/layout/SettingsNavItem';
import { StatusBadge, StatusBadgeStatus } from '@proton/components/containers/layout/StatusBadge';
import { IcShield2Bolt } from '@proton/icons/icons/IcShield2Bolt';
import { getUnreadBreachesCount } from '@proton/shared/lib/api/breaches';
import { getIsDarkWebMonitoringEligible } from '@proton/shared/lib/helpers/userSettings';
import type { BreachesCount } from '@proton/shared/lib/interfaces/BreachesCount';
import { DARK_WEB_MONITORING_STATE, type UserSettings } from '@proton/shared/lib/interfaces/UserSettings';

interface Props {
    to: string;
    title: string;
}

const getIsMonitoringOn = (userSettings: UserSettings) =>
    getIsDarkWebMonitoringEligible(userSettings) &&
    userSettings.BreachAlerts.Value === DARK_WEB_MONITORING_STATE.ENABLED;

const getBreachesCountText = (count: number) => {
    // translator: number of unread data breaches found for the user's email addresses, e.g. "3 data breaches"
    return c('Status').ngettext(msgid`${count} data breach`, `${count} data breaches`, count);
};

const UnreadBreachesBadge = () => {
    // Silent: the count is only a hint. While it loads, or if it fails, the row shows just On
    const silentApi = useSilentApi();
    const [count, setCount] = useState(0);

    useEffect(() => {
        silentApi<BreachesCount>(getUnreadBreachesCount())
            .then(({ Count }) => setCount(Count))
            .catch(() => {});
    }, []);

    if (!count) {
        return null;
    }

    return <StatusBadge status={StatusBadgeStatus.Danger} text={getBreachesCountText(count)} />;
};

const BreachesBadges = () => {
    const [userSettings, loading] = useUserSettings();

    if (loading) {
        return <StatusBadge status={StatusBadgeStatus.Off} loading />;
    }

    if (!getIsDarkWebMonitoringEligible(userSettings)) {
        // translator: badge inviting users whose plan doesn't include Dark Web Monitoring to upgrade and turn it on
        return <StatusBadge status={StatusBadgeStatus.Upsell} text={c('Status').t`Activate`} />;
    }

    if (!getIsMonitoringOn(userSettings)) {
        return <StatusBadge status={StatusBadgeStatus.Off} text={c('Status').t`Off`} />;
    }

    return (
        <span className="flex gap-2">
            <StatusBadge status={StatusBadgeStatus.On} text={c('Status').t`On`} />
            <UnreadBreachesBadge />
        </span>
    );
};

const BreachesNavItem = ({ to, title }: Props) => {
    return (
        <SettingsNavItem to={to} icon={IcShield2Bolt} title={title}>
            <BreachesBadges />
        </SettingsNavItem>
    );
};

export default BreachesNavItem;
