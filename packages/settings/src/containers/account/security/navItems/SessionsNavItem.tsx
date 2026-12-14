import { useEffect, useState } from 'react';

import { c, msgid } from 'ttag';

import { useSilentApi } from '@proton/app-context/useSilentApi';
import { SkeletonLoader } from '@proton/atoms/SkeletonLoader/SkeletonLoader';
import SettingsNavItem from '@proton/components/containers/layout/SettingsNavItem';
import { IcDevices } from '@proton/icons/icons/IcDevices';
import { querySessions } from '@proton/shared/lib/api/auth';

interface Props {
    to: string;
    title: string;
}

// Sessions, not devices: each app signed in on a device is its own session. The current session is always in the
// list, so the count is at least 1
const getSessionCountText = (count: number) => {
    // translator: number of sign-ins currently active on the account, e.g. "5 active sessions"
    return c('Status').ngettext(msgid`${count} active session`, `${count} active sessions`, count);
};

type SessionsState = { type: 'loading' } | { type: 'error' } | { type: 'loaded'; count: number };

const SessionsCount = () => {
    // Silent: the count is only a hint, so a failed request shows no error and leaves the row usable without it
    const silentApi = useSilentApi();
    const [state, setState] = useState<SessionsState>({ type: 'loading' });

    useEffect(() => {
        silentApi<{ Sessions: unknown[] }>(querySessions())
            .then(({ Sessions }) => setState({ type: 'loaded', count: Sessions.length }))
            .catch(() => setState({ type: 'error' }));
    }, []);

    if (state.type === 'loading') {
        return <SkeletonLoader width="4rem" height="0.75rem" />;
    }

    if (state.type === 'error') {
        return null;
    }

    return <span className="color-weak text-ellipsis">{getSessionCountText(state.count)}</span>;
};

const SessionsNavItem = ({ to, title }: Props) => {
    return (
        <SettingsNavItem to={to} icon={IcDevices} title={title}>
            <SessionsCount />
        </SettingsNavItem>
    );
};

export default SessionsNavItem;
