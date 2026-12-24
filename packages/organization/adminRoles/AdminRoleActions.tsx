import { Fragment } from 'react';

import { c } from 'ttag';

import { type RoleActions, isOwnerRole } from '@proton/account/organizationRoles/helpers';
import { Button } from '@proton/atoms/Button/Button';
import { usePopperAnchor } from '@proton/atoms/Popper/usePopperAnchor';
import { Tooltip } from '@proton/atoms/Tooltip/Tooltip';
import Dropdown from '@proton/components/components/dropdown/Dropdown';
import DropdownMenu from '@proton/components/components/dropdown/DropdownMenu';
import DropdownMenuButton from '@proton/components/components/dropdown/DropdownMenuButton';
import useLoading from '@proton/hooks/useLoading';
import { IcThreeDotsVertical } from '@proton/icons/icons/IcThreeDotsVertical';
import type { OrganizationRoleDetail } from '@proton/shared/lib/interfaces/OrganizationRole';
import clsx from '@proton/utils/clsx';

import { AdminRoleModalTab } from './adminRoleModalTab';

interface Props {
    detail: OrganizationRoleDetail;
    actions: RoleActions;
    onEdit: (detail: OrganizationRoleDetail, tab: AdminRoleModalTab) => void;
    onDuplicate: (detail: OrganizationRoleDetail) => Promise<void>;
    onDelete: (detail: OrganizationRoleDetail) => void;
}

/** The ⋮ menu of a row of the Admin roles table, with the actions the viewer may run. */
const AdminRoleActions = ({
    detail,
    actions: { canEdit, canAssign, canDuplicate, showDelete, canDelete },
    onEdit,
    onDuplicate,
    onDelete,
}: Props) => {
    const { anchorRef, isOpen, toggle, close } = usePopperAnchor<HTMLButtonElement>();
    const [duplicating, withDuplicating] = useLoading();

    // Groups can't hold Organization Admin
    const canAssignGroups = canAssign && !isOwnerRole(detail.Role);

    // A greyed out Delete never shows the menu on its own
    if (!canEdit && !canAssign && !canDuplicate && !canDelete) {
        return null;
    }

    const item = (key: string, label: string, onClick: () => void, className?: string) => (
        <DropdownMenuButton
            key={key}
            className={clsx('text-left', className)}
            onClick={() => {
                close();
                onClick();
            }}
        >
            {label}
        </DropdownMenuButton>
    );

    // The menu's sections, each with the items the viewer may run, and a separator between non-empty sections
    const groups = [
        [
            canEdit && item('edit', c('Action').t`Edit`, () => onEdit(detail, AdminRoleModalTab.Name)),
            canEdit &&
                item('permissions', c('Action').t`Set permission`, () => onEdit(detail, AdminRoleModalTab.Permissions)),
            canAssignGroups &&
                item('groups', c('Action').t`Assign groups`, () => onEdit(detail, AdminRoleModalTab.Groups)),
            canAssign && item('users', c('Action').t`Assign users`, () => onEdit(detail, AdminRoleModalTab.Users)),
        ],
        [
            canDuplicate &&
                item('duplicate', c('Action').t`Duplicate`, () => {
                    void withDuplicating(onDuplicate(detail));
                }),
        ],
        [
            canDelete && item('delete', c('Action').t`Delete`, () => onDelete(detail), 'color-danger'),
            showDelete && !canDelete && (
                // A disabled button gets no hover, so the item only looks disabled to show its tooltip
                <Tooltip key="delete" title={c('Info').t`Predefined roles can't be deleted`} originalPlacement="left">
                    <DropdownMenuButton className="text-left" fakeDisabled aria-disabled="true">
                        <span>{c('Action').t`Delete`}</span>
                    </DropdownMenuButton>
                </Tooltip>
            ),
        ],
    ]
        .map((group) => group.filter(Boolean))
        .filter((group) => group.length > 0);

    return (
        <>
            <Button
                shape="ghost"
                color="weak"
                size="small"
                icon
                ref={anchorRef}
                onClick={toggle}
                loading={duplicating}
                title={c('Action').t`Actions`}
                aria-expanded={isOpen}
            >
                <IcThreeDotsVertical alt={c('Action').t`Actions`} />
            </Button>
            <Dropdown isOpen={isOpen} anchorRef={anchorRef} onClose={close} originalPlacement="bottom-end">
                <DropdownMenu>
                    {groups.map((group, index) => (
                        <Fragment key={index}>
                            {index > 0 && <div className="dropdown-item-hr" />}
                            {group}
                        </Fragment>
                    ))}
                </DropdownMenu>
            </Dropdown>
        </>
    );
};

export default AdminRoleActions;
