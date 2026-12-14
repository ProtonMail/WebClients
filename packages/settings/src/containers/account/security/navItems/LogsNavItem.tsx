import { useEffect, useState } from 'react';

import { fromUnixTime, isThisYear } from 'date-fns';
import { c } from 'ttag';

import { selectEffectiveLogAuth } from '@proton/account/securitySettings/selectors';
import { useSilentApi } from '@proton/app-context/useSilentApi';
import { SkeletonLoader } from '@proton/atoms/SkeletonLoader/SkeletonLoader';
import Time from '@proton/components/components/time/Time';
import SettingsNavItem from '@proton/components/containers/layout/SettingsNavItem';
import { StatusBadge, StatusBadgeStatus } from '@proton/components/containers/layout/StatusBadge';
import { IcMonitor } from '@proton/icons/icons/IcMonitor';
import { useSelector } from '@proton/redux-shared-store/sharedProvider';
import { queryLogs } from '@proton/shared/lib/api/logs';
import type { AuthLog } from '@proton/shared/lib/authlog/AuthLog';
import { getDateFormatWithoutYear } from '@proton/shared/lib/helpers/time';
import { dateLocale } from '@proton/shared/lib/i18n';
import { SETTINGS_LOG_AUTH_STATE } from '@proton/shared/lib/interfaces/UserSettings';

interface Props {
    to: string;
    title: string;
}

type LastEventState = { type: 'loading' } | { type: 'error' } | { type: 'loaded'; latestEvent: AuthLog | undefined };

const LastEvent = () => {
    // Silent: the date is only a hint, so a failed request shows no error and leaves the row usable without it
    const silentApi = useSilentApi();
    const [state, setState] = useState<LastEventState>({ type: 'loading' });

    useEffect(() => {
        // Logs come newest first, so the first one of the first page is the latest event
        silentApi<{ Logs: AuthLog[] }>(queryLogs({ Page: 0, PageSize: 1 }))
            .then(({ Logs }) => setState({ type: 'loaded', latestEvent: Logs[0] }))
            .catch(() => setState({ type: 'error' }));
    }, []);

    if (state.type === 'loading') {
        return <SkeletonLoader width="6rem" height="0.75rem" />;
    }

    if (state.type === 'error') {
        return null;
    }

    const { latestEvent } = state;
    if (!latestEvent) {
        return <span className="color-weak">{c('Status').t`No events yet`}</span>;
    }

    // Log times are in seconds since the epoch. "Oct 2" this year, "Oct 2, 2024" otherwise, in the user's date format
    const format = isThisYear(fromUnixTime(latestEvent.Time)) ? getDateFormatWithoutYear(dateLocale) : 'PP';
    const date = (
        <Time key="date" format={format} sameDayFormat={false}>
            {latestEvent.Time}
        </Time>
    );
    // translator: date of the most recent sign-in or security event on the account, e.g. "Last event Oct 2"
    return <span className="color-weak text-ellipsis">{c('Status').jt`Last event ${date}`}</span>;
};

const LogsStatus = () => {
    // The organization's setting when its log policy is enforced, as on the Account monitor page
    const { value: logAuth, loading } = useSelector(selectEffectiveLogAuth);

    if (loading) {
        return <SkeletonLoader width="6rem" height="0.75rem" />;
    }

    // With logging off nothing is recorded, so there's no last event to fetch
    if (logAuth === SETTINGS_LOG_AUTH_STATE.DISABLE) {
        return <StatusBadge status={StatusBadgeStatus.Off} text={c('Status').t`Off`} />;
    }

    return <LastEvent />;
};

const LogsNavItem = ({ to, title }: Props) => {
    return (
        <SettingsNavItem to={to} icon={IcMonitor} title={title}>
            <LogsStatus />
        </SettingsNavItem>
    );
};

export default LogsNavItem;
