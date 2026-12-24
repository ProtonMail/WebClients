import { useMemo } from 'react';

import { c, msgid } from 'ttag';

import { Loader } from '@proton/atoms/Loader/Loader';
import type { Group } from '@proton/shared/lib/interfaces/Group';
import type { GroupMember } from '@proton/shared/lib/interfaces/GroupMember';

import { GroupMemberItem } from './GroupMemberItem';
import type { GroupsManagementReturn } from './types';

interface Props {
    addressToMemberMap: GroupsManagementReturn['addressToMemberMap'];
    groupMembers: GroupMember[];
    loading: boolean;
    group: Group | undefined; // needs to be removed once GroupMemberItem doesn't need it
    groupHasOrgKeyRole: boolean;
    edit?: boolean;
    canChangeVisibility: boolean;
    showMailFeatures: boolean;
}

const compareMemberNames = (a: GroupMember, b: GroupMember) => {
    return a.Email?.localeCompare(b?.Email ?? '') ?? 0;
};
const getSortedGroupMembers = (members: GroupMember[]) => {
    return [...members].sort(compareMemberNames);
};

const GroupMemberList = ({
    addressToMemberMap,
    groupMembers,
    loading,
    group,
    groupHasOrgKeyRole,
    edit = false,
    canChangeVisibility,
    showMailFeatures,
}: Props) => {
    const sortedGroupMembers = useMemo(() => getSortedGroupMembers(groupMembers), [groupMembers]);

    if (loading) {
        return <Loader />;
    }

    if (!group) {
        return null;
    }

    const memberCount = groupMembers.length;

    return (
        <div className="flex flex-column gap-2">
            {!edit && (
                <p className="color-weak text-sm p-0 m-0" data-testid="group-members-count">
                    {c('Group member count').ngettext(
                        msgid`${memberCount} member`,
                        `${memberCount} members`,
                        memberCount
                    )}
                </p>
            )}
            <div className="flex flex-column gap-4">
                {sortedGroupMembers.map((memberData: GroupMember) => {
                    const member = addressToMemberMap[memberData?.AddressID ?? memberData?.AddressId ?? ''];
                    return (
                        <GroupMemberItem
                            key={memberData.ID}
                            group={group}
                            groupHasOrgKeyRole={groupHasOrgKeyRole}
                            groupMember={memberData}
                            member={member}
                            canChangeVisibility={canChangeVisibility}
                            showMailFeatures={showMailFeatures}
                        />
                    );
                })}
            </div>
        </div>
    );
};

export default GroupMemberList;
