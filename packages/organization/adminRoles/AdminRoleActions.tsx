import { c } from 'ttag';

import type { RoleActions } from '@proton/account/organizationRoles/helpers';
import { Button } from '@proton/atoms/Button/Button';
import { usePopperAnchor } from '@proton/atoms/Popper/usePopperAnchor';
import { Tooltip } from '@proton/atoms/Tooltip/Tooltip';
import Dropdown from '@proton/components/components/dropdown/Dropdown';
import DropdownMenu from '@proton/components/components/dropdown/DropdownMenu';
import DropdownMenuButton from '@proton/components/components/dropdown/DropdownMenuButton';
import useLoading from '@proton/hooks/useLoading';
import { IcThreeDotsVertical } from '@proton/icons/icons/IcThreeDotsVertical';
import type { OrganizationRoleDetail } from '@proton/shared/lib/interfaces/OrganizationRole';

interface Props {
    detail: OrganizationRoleDetail;
    actions: RoleActions;
    onDuplicate: (detail: OrganizationRoleDetail) => Promise<void>;
    onDelete: (detail: OrganizationRoleDetail) => void;
}

/** The ⋮ menu of a row of the Admin roles table, with the actions the viewer may run. */
const AdminRoleActions = ({
    detail,
    actions: { canDuplicate, showDelete, canDelete },
    onDuplicate,
    onDelete,
}: Props) => {
    const { anchorRef, isOpen, toggle, close } = usePopperAnchor<HTMLButtonElement>();
    const [duplicating, withDuplicating] = useLoading();

    // A greyed out Delete never shows the menu on its own
    if (!canDuplicate && !canDelete) {
        return null;
    }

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
                    {canDuplicate && (
                        <DropdownMenuButton
                            className="text-left"
                            onClick={() => {
                                close();
                                void withDuplicating(onDuplicate(detail));
                            }}
                        >
                            {c('Action').t`Duplicate`}
                        </DropdownMenuButton>
                    )}
                    {canDuplicate && showDelete && <div className="dropdown-item-hr" />}
                    {canDelete && (
                        <DropdownMenuButton
                            className="text-left color-danger"
                            onClick={() => {
                                close();
                                onDelete(detail);
                            }}
                        >
                            {c('Action').t`Delete`}
                        </DropdownMenuButton>
                    )}
                    {showDelete && !canDelete && (
                        // A disabled button gets no hover, so the item only looks disabled to show its tooltip
                        <Tooltip title={c('Info').t`Predefined roles can't be deleted`} originalPlacement="left">
                            <DropdownMenuButton className="text-left" fakeDisabled aria-disabled="true">
                                <span>{c('Action').t`Delete`}</span>
                            </DropdownMenuButton>
                        </Tooltip>
                    )}
                </DropdownMenu>
            </Dropdown>
        </>
    );
};

export default AdminRoleActions;
