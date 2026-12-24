import { useState } from 'react';

import { c } from 'ttag';

import { useGroupMembers } from '@proton/account/groupMembers/hooks';
import { getMembersByEmail } from '@proton/account/members/actions';
import { useMembers } from '@proton/account/members/hooks';
import { MemberUnprivatizationMode, getMemberUnprivatizationMode } from '@proton/account/members/memberUnprivatization';
import { Button } from '@proton/atoms/Button/Button';
import Autocomplete from '@proton/components/components/autocomplete/Autocomplete';
import { IcChevronDown } from '@proton/icons/icons/IcChevronDown';
import { getInitials } from '@proton/shared/lib/helpers/string';
import { GROUP_MEMBER_TYPE } from '@proton/shared/lib/interfaces/GroupMember';
import type { EnhancedMember } from '@proton/shared/lib/interfaces/Member';
import clsx from '@proton/utils/clsx';

import type { RoleGroup } from './AdminRoleGroupsTab';
import { InviteLabel, Person, RemoveButton, TabLoader, getMemberCount } from './RoleHolderRows';

export interface RoleUser {
    /** Member ID */
    ID: string;
    Name: string;
    Email: string;
}

const toRoleUser = ({ ID, Name, Addresses }: EnhancedMember): RoleUser => ({
    ID,
    Name,
    Email: Addresses?.[0]?.Email ?? '',
});

/** Roles can be assigned once the invitation is accepted, as in the Edit user modal, and nobody can change their own */
const isCandidate = (member: EnhancedMember) =>
    !member.Self && getMemberUnprivatizationMode(member).mode !== MemberUnprivatizationMode.MagicLinkInvite;

/** A group holding the role, which opens on its members: they hold the role through it and can't be removed here. */
const GroupUsers = ({
    group,
    membersByEmail,
    directIDs,
}: {
    group: RoleGroup;
    membersByEmail: Map<string, EnhancedMember>;
    directIDs: Set<string>;
}) => {
    const [groupMembers] = useGroupMembers(group.ID);
    const [isOpen, setIsOpen] = useState(false);

    // Undefined while the members load, when they fail to and when the current user may not read them
    const users =
        groupMembers &&
        Object.values(groupMembers).flatMap(({ Email, Type }) => {
            const member = Type === GROUP_MEMBER_TYPE.EXTERNAL || !Email ? undefined : membersByEmail.get(Email);
            // Users holding the role directly are listed above
            return member && !directIDs.has(member.ID) ? [toRoleUser(member)] : [];
        });
    if (users?.length === 0) {
        return null;
    }

    const memberCount = users ? users.length : group.MemberCount;
    const groupName = group.Name;
    const toggle = () => setIsOpen((open) => !open);
    return (
        <div className="border-bottom border-weak">
            <div className="flex flex-nowrap items-center gap-2" style={{ padding: '0.5rem 0' }}>
                <button
                    type="button"
                    aria-expanded={isOpen}
                    className="flex flex-nowrap items-center flex-1 gap-2 text-left"
                    style={{
                        border: 0,
                        background: 'transparent',
                        font: 'inherit',
                        color: 'inherit',
                        padding: 0,
                        paddingInlineStart: 'var(--space-2)',
                        cursor: users ? 'pointer' : 'default',
                        minHeight: '2rem',
                        minWidth: 0,
                    }}
                    disabled={!users}
                    onClick={toggle}
                >
                    <span className="flex-1 text-semibold text-ellipsis">{groupName}</span>
                    {memberCount !== undefined && (
                        <span className="color-weak shrink-0">{getMemberCount(memberCount)}</span>
                    )}
                </button>
                {users && (
                    <Button
                        icon
                        shape="ghost"
                        color="weak"
                        size="small"
                        className="shrink-0"
                        tabIndex={-1}
                        aria-hidden="true"
                        onClick={toggle}
                    >
                        <IcChevronDown className={clsx(isOpen && 'rotateX-180')} />
                    </Button>
                )}
            </div>
            {isOpen && users && (
                <ul className="unstyled m-0 pb-2 flex flex-column gap-3">
                    {users.map((user) => {
                        const userName = user.Name || user.Email;
                        return (
                            <Person
                                key={user.ID}
                                name={user.Name}
                                email={user.Email}
                                action={
                                    <RemoveButton
                                        name={userName}
                                        title={c('Info').t`${userName} has this role through ${groupName}`}
                                    />
                                }
                            />
                        );
                    })}
                </ul>
            )}
        </div>
    );
};

interface Props {
    /** The members holding the role directly, in the draft */
    assigned: RoleUser[];
    /** The groups holding the role, in the draft: their members hold it too */
    groups: RoleGroup[];
    readOnly: boolean;
    onChange: (assigned: RoleUser[]) => void;
}

/** The users that hold the role, directly or through a group, with a search to add more. */
const AdminRoleUsersTab = ({ assigned, groups, readOnly, onChange }: Props) => {
    const [members] = useMembers();
    const [search, setSearch] = useState('');

    if (!members) {
        return <TabLoader />;
    }

    const assignedIDs = new Set(assigned.map(({ ID }) => ID));
    const selfID = members.find(({ Self }) => Self)?.ID;
    const candidates = members.filter((member) => !assignedIDs.has(member.ID) && isCandidate(member)).map(toRoleUser);
    const membersByEmail = getMembersByEmail(members);
    const sortedAssigned = [...assigned].sort((a, b) =>
        (a.Name || a.Email).localeCompare(b.Name || b.Email, undefined, { sensitivity: 'base' })
    );

    return (
        <div className="flex flex-column gap-4">
            <p className="color-weak m-0">{c('Info').t`Assign this role to users by name or email.`}</p>
            {!readOnly && (
                <div className="field-two-container">
                    <InviteLabel htmlFor="admin-role-invite-users">{c('Label').t`Invite people`}</InviteLabel>
                    <Autocomplete
                        id="admin-role-invite-users"
                        value={search}
                        onChange={setSearch}
                        onSelect={(user: RoleUser | string) => {
                            // Enter without a highlighted suggestion selects the typed text
                            if (typeof user === 'string') {
                                return;
                            }
                            setSearch('');
                            onChange([...assigned, user]);
                        }}
                        options={candidates}
                        getData={({ Name, Email }: RoleUser) => `${Name} ${Email}`}
                        renderOption={({ Name, Email }: RoleUser) => (
                            <span className="flex flex-nowrap items-center gap-3">
                                <span
                                    className="inline-flex items-center justify-center shrink-0 rounded text-sm"
                                    style={{ width: 32, height: 32, background: 'var(--background-strong)' }}
                                    aria-hidden="true"
                                >
                                    {getInitials(Name || Email)}
                                </span>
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
                {sortedAssigned.length > 0 && (
                    <ul className="unstyled m-0 flex flex-column gap-3">
                        {sortedAssigned.map((user) => (
                            <Person
                                key={user.ID}
                                name={user.Name}
                                email={user.Email}
                                action={
                                    !readOnly &&
                                    user.ID !== selfID && (
                                        <RemoveButton
                                            name={user.Name || user.Email}
                                            onClick={() => onChange(assigned.filter(({ ID }) => ID !== user.ID))}
                                        />
                                    )
                                }
                            />
                        ))}
                    </ul>
                )}
                {groups.map((group) => (
                    <GroupUsers key={group.ID} group={group} membersByEmail={membersByEmail} directIDs={assignedIDs} />
                ))}
            </div>
        </div>
    );
};

export default AdminRoleUsersTab;
