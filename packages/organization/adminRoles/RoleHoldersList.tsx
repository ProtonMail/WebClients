import { useEffect, useState } from 'react';

import { c, msgid } from 'ttag';

import { useApi } from '@proton/app-context/useApi';
import { CircleLoader } from '@proton/atoms/CircleLoader/CircleLoader';
import useErrorHandler from '@proton/components/hooks/useErrorHandler';
import useLoading from '@proton/hooks/useLoading';
import { ROLE_SOURCE, type RoleHolder } from '@proton/shared/lib/interfaces/OrganizationRole';

import { getAllRoleHolders } from './helpers';

interface Props {
    roleID: string;
    source: ROLE_SOURCE;
}

/** The users, or the groups, holding a role, in the Assigned to dropdown. Loaded when opened. */
const RoleHoldersList = ({ roleID, source }: Props) => {
    const api = useApi();
    const handleError = useErrorHandler();
    const [loading, withLoading] = useLoading(true);
    const [holders, setHolders] = useState<RoleHolder[]>([]);

    useEffect(() => {
        const load = async () => {
            try {
                const allHolders = await getAllRoleHolders(api, roleID);
                setHolders(allHolders.filter((holder) => holder.Source === source));
            } catch (error) {
                handleError(error);
            }
        };
        void withLoading(load());
    }, []);

    if (loading) {
        return (
            <div className="flex justify-center p-4">
                <CircleLoader />
            </div>
        );
    }

    if (source === ROLE_SOURCE.GROUP) {
        return (
            <ul className="unstyled my-0 py-2">
                {holders.map((holder) => {
                    const memberCount = holder.SourceGroupMemberCount ?? 0;
                    return (
                        <li key={holder.SourceID} className="px-4 py-1 text-break">
                            {holder.SourceDisplayName}{' '}
                            <span className="color-weak">
                                {c('Info').ngettext(
                                    msgid`(${memberCount} member)`,
                                    `(${memberCount} members)`,
                                    memberCount
                                )}
                            </span>
                        </li>
                    );
                })}
            </ul>
        );
    }

    return (
        <ul className="unstyled my-0 py-2">
            {holders.map((holder) => (
                <li key={holder.SourceID} className="px-4 py-1 text-break" title={holder.SourceEmail ?? undefined}>
                    {holder.SourceDisplayName || holder.SourceEmail}
                </li>
            ))}
        </ul>
    );
};

export default RoleHoldersList;
