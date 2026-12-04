import { c, msgid } from 'ttag';

import { Pill } from '@proton/atoms/Pill/Pill';
import clsx from '@proton/utils/clsx';

import type { ConnectedUsersNow } from './getConnectedUsersNow';

import './ConnectedUsersPill.scss';

interface Props {
    connectedUsers: ConnectedUsersNow;
}

const getLabel = (connectedUsers: ConnectedUsersNow) => {
    if (connectedUsers.status !== 'ready') {
        return c('Info').t`Reading connections…`;
    }

    const { count } = connectedUsers;
    return c('Info').ngettext(msgid`${count} user connected`, `${count} users connected`, count);
};

/**
 * How many people are on a gateway right now:
 * - Loading: "weak" color with the loading label
 * - Empty (count is 0): "weak" color with the 0 label
 * - Busy (count > 0): "success" color with the count of people
 * - Off (monitoring turned off): nothing
 */
export const ConnectedUsersPill = ({ connectedUsers }: Props) => {
    if (connectedUsers.status === 'off') {
        return null;
    }

    const busy = connectedUsers.status === 'ready' && connectedUsers.count > 0;
    const label = getLabel(connectedUsers);

    return (
        <Pill
            color={busy ? 'var(--signal-success-major-3)' : 'var(--text-weak)'}
            backgroundColor={busy ? 'var(--signal-success-minor-2)' : 'var(--background-weak)'}
        >
            <span className="flex flex-nowrap items-center gap-2">
                <span
                    aria-hidden="true"
                    className={clsx('connected-users-pill-dot', !busy && 'connected-users-pill-dot--idle')}
                >
                    <span className="connected-users-pill-dot-halo" />
                    <span className="connected-users-pill-dot-core" />
                </span>
                <span className="text-semibold">{label}</span>
            </span>
        </Pill>
    );
};
