import { useState } from 'react';

import { c } from 'ttag';

import { useGroups } from '@proton/account/groups/hooks';
import Autocomplete from '@proton/components/components/autocomplete/Autocomplete';
import type { Group } from '@proton/shared/lib/interfaces/Group';

import { GroupIcon, InviteLabel, RemoveButton, TabLoader, getMemberCount } from './RoleHolderRows';

export interface RoleGroup {
    ID: string;
    Name: string;
    Email: string;
    MemberCount?: number;
}

const toRoleGroup = ({ ID, Name, Address, MemberCount }: Group): RoleGroup => ({
    ID,
    Name,
    Email: Address.Email,
    MemberCount,
});

interface Props {
    /** The groups holding the role, in the draft */
    assigned: RoleGroup[];
    readOnly: boolean;
    onChange: (assigned: RoleGroup[]) => void;
}

/** The groups that hold the role, with a search to add more. */
const AdminRoleGroupsTab = ({ assigned, readOnly, onChange }: Props) => {
    const [groups] = useGroups();
    const [search, setSearch] = useState('');

    if (!groups) {
        return <TabLoader />;
    }

    const assignedIDs = new Set(assigned.map(({ ID }) => ID));
    const candidates = groups.filter(({ ID }) => !assignedIDs.has(ID)).map(toRoleGroup);

    return (
        <div className="flex flex-column gap-4">
            <p className="color-weak m-0">{c('Info').t`Assign this role to groups by name or email.`}</p>
            {!readOnly && (
                <div className="field-two-container">
                    <InviteLabel htmlFor="admin-role-invite-groups">{c('Label').t`Invite groups`}</InviteLabel>
                    <Autocomplete
                        id="admin-role-invite-groups"
                        value={search}
                        onChange={setSearch}
                        onSelect={(group: RoleGroup | string) => {
                            // Enter without a highlighted suggestion selects the typed text
                            if (typeof group === 'string') {
                                return;
                            }
                            setSearch('');
                            onChange([...assigned, group]);
                        }}
                        options={candidates}
                        getData={({ Name, Email }: RoleGroup) => `${Name} ${Email}`}
                        renderOption={({ Name, Email }: RoleGroup) => (
                            <span className="flex flex-nowrap items-center gap-3">
                                <GroupIcon />
                                <span className="flex flex-column min-w-0">
                                    <span className="text-ellipsis">{Name}</span>
                                    <span className="text-sm color-weak text-ellipsis">{Email}</span>
                                </span>
                            </span>
                        )}
                        placeholder={c('Placeholder').t`Enter name or email address`}
                    />
                </div>
            )}
            <div className="flex flex-column gap-4">
                {assigned.map((group) => (
                    <div key={group.ID} className="flex flex-nowrap items-center gap-3">
                        <GroupIcon />
                        <div className="flex-1 flex flex-column min-w-0">
                            <span className="text-ellipsis" title={group.Name}>
                                {group.Name}
                            </span>
                            {group.MemberCount !== undefined && (
                                <span className="text-sm color-weak">{getMemberCount(group.MemberCount)}</span>
                            )}
                        </div>
                        {!readOnly && (
                            <RemoveButton
                                name={group.Name}
                                onClick={() => onChange(assigned.filter(({ ID }) => ID !== group.ID))}
                            />
                        )}
                    </div>
                ))}
            </div>
        </div>
    );
};

export default AdminRoleGroupsTab;
