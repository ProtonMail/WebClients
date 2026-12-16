import { type ReactNode, useEffect, useMemo, useState } from 'react';

import { c, msgid } from 'ttag';

import { useGetGroupMembers } from '@proton/account/groupMembers/hooks';
import { useMembers } from '@proton/account/members/hooks';
import { useApi } from '@proton/app-context/useApi';
import { Button } from '@proton/atoms/Button/Button';
import { CircleLoader } from '@proton/atoms/CircleLoader/CircleLoader';
import { Collapsible } from '@proton/atoms/Collapsible/Collapsible';
import { CollapsibleContent } from '@proton/atoms/Collapsible/CollapsibleContent';
import { CollapsibleHeader } from '@proton/atoms/Collapsible/CollapsibleHeader';
import { CollapsibleHeaderIconButton } from '@proton/atoms/Collapsible/CollapsibleHeaderIconButton';
import ModalTwo from '@proton/components/components/modalTwo/Modal';
import ModalTwoContent from '@proton/components/components/modalTwo/ModalContent';
import ModalTwoFooter from '@proton/components/components/modalTwo/ModalFooter';
import ModalTwoHeader from '@proton/components/components/modalTwo/ModalHeader';
import type { ModalStateProps } from '@proton/components/components/modalTwo/useModalState';
import useErrorHandler from '@proton/components/hooks/useErrorHandler';
import useLoading from '@proton/hooks/useLoading';
import { IcChevronDown } from '@proton/icons/icons/IcChevronDown';
import { IcUsers } from '@proton/icons/icons/IcUsers';
import { getInitials } from '@proton/shared/lib/helpers/string';
import type { GroupMember } from '@proton/shared/lib/interfaces/GroupMember';
import {
    type OrganizationRoleDetail,
    ROLE_SOURCE,
    type RoleHolder,
} from '@proton/shared/lib/interfaces/OrganizationRole';

import { getAllRoleHolders, getGroupCount, getUserCount } from './helpers';

interface GroupHolder {
    holder: RoleHolder;
    members: GroupMember[];
}

const getAddressID = (member: GroupMember) => member.AddressID ?? member.AddressId;

// Square icons as in the prototype: initials on grey for people, the users icon on the primary tint for groups
const iconStyle = { width: '2rem', height: '2rem' };

const Person = ({ name, email }: { name: string | null | undefined; email: string | null }) => {
    const label = name || email || '';
    return (
        <li className="flex flex-nowrap items-center gap-3">
            <span
                className="flex items-center justify-center shrink-0 rounded text-sm"
                style={{ ...iconStyle, background: 'var(--background-strong)' }}
                aria-hidden="true"
            >
                {getInitials(label)}
            </span>
            <div className="flex-1 min-w-0">
                <div className="text-ellipsis" title={label}>
                    {label}
                </div>
                {name && email && (
                    <div className="text-sm color-weak text-ellipsis" title={email}>
                        {email}
                    </div>
                )}
            </div>
        </li>
    );
};

const GroupIcon = () => (
    <span
        className="flex items-center justify-center shrink-0 rounded"
        style={{ ...iconStyle, background: 'var(--primary-minor-2)', color: 'var(--primary)' }}
        aria-hidden="true"
    >
        <IcUsers />
    </span>
);

/** A group holding the role, which opens on its members. */
const GroupItem = ({
    holder,
    members,
    memberNameByAddressID,
}: GroupHolder & { memberNameByAddressID: { [addressID: string]: string } }) => (
    <li>
        <Collapsible>
            <CollapsibleHeader
                suffix={
                    members.length > 0 && (
                        <CollapsibleHeaderIconButton size="small">
                            <IcChevronDown />
                        </CollapsibleHeaderIconButton>
                    )
                }
            >
                <div className="flex flex-nowrap items-center gap-3">
                    <GroupIcon />
                    <div className="min-w-0">
                        <div className="text-ellipsis" title={holder.SourceDisplayName ?? ''}>
                            {holder.SourceDisplayName}
                        </div>
                        <div className="text-sm color-weak">{getUserCount(holder.SourceGroupMemberCount ?? 0)}</div>
                    </div>
                </div>
            </CollapsibleHeader>
            {members.length > 0 && (
                <CollapsibleContent>
                    <ul className="unstyled m-0 mt-3 pb-4 pl-11 flex flex-column gap-3">
                        {members.map((member) => (
                            <Person
                                key={member.ID}
                                name={memberNameByAddressID[getAddressID(member) ?? '']}
                                email={member.Email}
                            />
                        ))}
                    </ul>
                </CollapsibleContent>
            )}
        </Collapsible>
    </li>
);

/** A section of the dialog, closed until clicked, with a line under it. */
const Section = ({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) => (
    <Collapsible className="border-bottom border-weak">
        <CollapsibleHeader
            className="py-2"
            suffix={
                <CollapsibleHeaderIconButton size="small">
                    <IcChevronDown />
                </CollapsibleHeaderIconButton>
            }
        >
            <div>
                <div className="text-semibold">{title}</div>
                <div className="text-sm color-weak">{subtitle}</div>
            </div>
        </CollapsibleHeader>
        <CollapsibleContent>
            <ul className="unstyled m-0 pb-4 flex flex-column gap-3">{children}</ul>
        </CollapsibleContent>
    </Collapsible>
);

interface Props extends ModalStateProps {
    detail: OrganizationRoleDetail;
    /** Deletes the role; the dialog closes when it resolves and stays open when it throws */
    onDelete: () => Promise<void>;
}

/** Confirms the deletion of a custom role, listing who holds it directly or through a group. */
const DeleteAdminRoleModal = ({ detail, onDelete, onClose, ...modalProps }: Props) => {
    const api = useApi();
    const handleError = useErrorHandler();
    const getGroupMembers = useGetGroupMembers();
    const [members] = useMembers();
    const { Role } = detail;
    const hasHolders = detail.AssignmentUserCount + detail.AssignmentGroupCount > 0;
    const [loadingHolders, withLoadingHolders] = useLoading(hasHolders);
    const [deleting, withDeleting] = useLoading();
    const [users, setUsers] = useState<RoleHolder[]>([]);
    const [groups, setGroups] = useState<GroupHolder[]>([]);

    useEffect(() => {
        if (!hasHolders) {
            return;
        }
        const load = async () => {
            try {
                const holders = await getAllRoleHolders(api, Role.OrganizationRoleID);
                const groupHolders = holders.filter(({ Source }) => Source === ROLE_SOURCE.GROUP);
                // A group whose members fail to load comes back empty: it still shows with its member count
                const groupMembers = await Promise.all(groupHolders.map(({ SourceID }) => getGroupMembers(SourceID)));
                setUsers(holders.filter(({ Source }) => Source === ROLE_SOURCE.USER));
                setGroups(
                    groupHolders.map((holder, index) => ({
                        holder,
                        members: Object.values(groupMembers[index] ?? {}),
                    }))
                );
            } catch (error) {
                handleError(error);
            }
        };
        void withLoadingHolders(load());
    }, []);

    // Group members only come with their address: names come from the organization members
    const memberNameByAddressID = useMemo(() => {
        const result: { [addressID: string]: string } = {};
        for (const member of members ?? []) {
            for (const address of member.Addresses ?? []) {
                result[address.ID] = member.Name;
            }
        }
        return result;
    }, [members]);

    const groupUserCount = new Set(
        groups.flatMap(({ members }) => members.map((member) => getAddressID(member) ?? member.Email ?? member.ID))
    ).size;

    const roleName = (
        <strong key="role-name" className="text-break">
            {Role.Name}
        </strong>
    );

    const handleDelete = () => {
        withDeleting(onDelete())
            .then(() => onClose?.())
            .catch(handleError);
    };

    return (
        <ModalTwo size="medium" onClose={onClose} {...modalProps}>
            <ModalTwoHeader title={c('Title').t`Delete admin role?`} />
            <ModalTwoContent>
                <p className="m-0 mb-4">{c('Info').jt`Are you sure you want to delete the role ${roleName}?`}</p>
                {loadingHolders ? (
                    <div className="flex justify-center p-4">
                        <CircleLoader />
                    </div>
                ) : (
                    <>
                        {users.length > 0 && (
                            <Section title={getUserCount(users.length)} subtitle={c('Info').t`Assigned directly`}>
                                {users.map(({ SourceID, SourceDisplayName, SourceEmail }) => (
                                    <Person key={SourceID} name={SourceDisplayName} email={SourceEmail} />
                                ))}
                            </Section>
                        )}
                        {groups.length > 0 && (
                            <Section
                                title={getGroupCount(groups.length)}
                                subtitle={c('Info').ngettext(
                                    msgid`With ${groupUserCount} user assigned to the role via a group`,
                                    `With ${groupUserCount} users assigned to the role via a group`,
                                    groupUserCount
                                )}
                            >
                                {groups.map(({ holder, members }) => (
                                    <GroupItem
                                        key={holder.SourceID}
                                        holder={holder}
                                        members={members}
                                        memberNameByAddressID={memberNameByAddressID}
                                    />
                                ))}
                            </Section>
                        )}
                    </>
                )}
            </ModalTwoContent>
            <ModalTwoFooter>
                <Button onClick={onClose} disabled={deleting}>{c('Action').t`Cancel`}</Button>
                <Button color="danger" onClick={handleDelete} loading={deleting} disabled={loadingHolders}>
                    {c('Action').t`Delete`}
                </Button>
            </ModalTwoFooter>
        </ModalTwo>
    );
};

export default DeleteAdminRoleModal;
