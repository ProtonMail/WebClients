import { Link } from 'react-router-dom';

import { c, msgid } from 'ttag';

import { Avatar } from '@proton/atoms/Avatar/Avatar';
import { IcChevronRight } from '@proton/icons/icons/IcChevronRight';
import { IcUsers } from '@proton/icons/icons/IcUsers';
import { getInitials } from '@proton/shared/lib/helpers/string';

import type { GatewayGroup, GatewayUser } from '../../../types/Gateway';
import { GatewayAccessBreakdown } from './GatewayAccessBreakdown';
import type { GatewayAccessRule } from './getGatewayAccess';

const getGroupsCount = (count: number) =>
    /** translator: number of user groups that can access a gateway, e.g. "Access: 2 groups 5 users" */
    c('Info').ngettext(msgid`${count} group`, `${count} groups`, count);

const getUsersCount = (count: number) =>
    /** translator: number of users that can access a gateway, or that belong to a group, e.g. "Access: 2 groups 5 users" */
    c('Info').ngettext(msgid`${count} user`, `${count} users`, count);

const GroupRow = ({ group }: { group: GatewayGroup }) => (
    <li>
        <Link
            to="/user-groups"
            className="flex flex-nowrap items-center gap-2 py-2 px-2 rounded color-norm text-no-decoration interactive-pseudo"
        >
            <IcUsers className="shrink-0" />
            <span className="flex-1 text-ellipsis" title={group.Name}>
                {group.Name}
            </span>
            <span className="shrink-0 text-sm color-weak">{getUsersCount(group.UserCount)}</span>
            <IcChevronRight className="shrink-0 color-weak" />
        </Link>
    </li>
);

const UserRow = ({ user }: { user: GatewayUser }) => (
    <li className="flex flex-nowrap items-center gap-2 py-2 px-2">
        <Avatar color="weak" className="shrink-0">
            {getInitials(user.Name || user.Email)}
        </Avatar>
        <span className="flex flex-column flex-1">
            {user.Name ? (
                <>
                    <span className="text-ellipsis" title={user.Name}>
                        {user.Name}
                    </span>
                    <span className="text-sm color-weak text-ellipsis" title={user.Email}>
                        {user.Email}
                    </span>
                </>
            ) : (
                <span className="text-ellipsis" title={user.Email}>
                    {user.Email}
                </span>
            )}
        </span>
    </li>
);

interface Props {
    access: GatewayAccessRule;
}

/**
 * Display who (groups and users) has access to the gateway based on given rules.
 */
export const GatewayAccess = ({ access }: Props) => {
    if (access.type === 'organization') {
        /* translator: The whole organization has access to the gateway */
        return <span className="color-weak">{c('Info').t`Whole organization`}</span>;
    }

    const { groups, users } = access;

    return (
        <span className="color-weak flex flex-wrap items-baseline gap-x-2">
            {/* translator: precedes who can access the gateway, e.g. "Access: 2 groups 5 users" */}
            <span>{c('Label').t`Access:`}</span>
            {groups.length > 0 && (
                <GatewayAccessBreakdown label={getGroupsCount(groups.length)} title={c('Title').t`Groups`}>
                    {groups.map((group) => (
                        <GroupRow key={group.GroupID} group={group} />
                    ))}
                </GatewayAccessBreakdown>
            )}
            {users.length > 0 && (
                <GatewayAccessBreakdown label={getUsersCount(users.length)} title={c('Title').t`Users`}>
                    {users.map((user) => (
                        <UserRow key={user.ID} user={user} />
                    ))}
                </GatewayAccessBreakdown>
            )}
        </span>
    );
};
