import { c } from 'ttag';

import { usePopperAnchor } from '@proton/atoms/Popper/usePopperAnchor';
import Dropdown from '@proton/components/components/dropdown/Dropdown';
import DropdownButton from '@proton/components/components/dropdown/DropdownButton';
import DropdownMenu from '@proton/components/components/dropdown/DropdownMenu';
import DropdownMenuButton from '@proton/components/components/dropdown/DropdownMenuButton';
import withPermissionGuard from '@proton/components/components/orgPermissions/withPermissionGuard';
import { IcPen } from '@proton/icons/icons/IcPen';
import { IcThreeDotsVertical } from '@proton/icons/icons/IcThreeDotsVertical';
import { IcTrash } from '@proton/icons/icons/IcTrash';

const GuardedUpdateMenuButton = withPermissionGuard('account.gateway.update')(DropdownMenuButton);
const GuardedDeleteMenuButton = withPermissionGuard('account.gateway.delete')(DropdownMenuButton);
const menuTooltip = { wrapperClassName: 'block' };

interface Props {
    onEdit: () => void;
    onDelete: () => void;
}

export const GatewayActionsMenu = ({ onEdit, onDelete }: Props) => {
    const { anchorRef, isOpen, toggle, close } = usePopperAnchor<HTMLButtonElement>();

    return (
        <>
            <DropdownButton
                ref={anchorRef}
                isOpen={isOpen}
                onClick={toggle}
                icon
                shape="ghost"
                size="small"
                title={c('Title').t`Open actions dropdown`}
            >
                <IcThreeDotsVertical />
            </DropdownButton>
            <Dropdown isOpen={isOpen} anchorRef={anchorRef} onClose={close} originalPlacement="bottom-end">
                <DropdownMenu>
                    <GuardedUpdateMenuButton className="text-left" onClick={onEdit} tooltip={menuTooltip}>
                        <IcPen className="mr-2" />
                        {c('Action').t`Edit`}
                    </GuardedUpdateMenuButton>
                    <div className="dropdown-item-hr" />
                    <GuardedDeleteMenuButton
                        className="text-left color-danger"
                        onClick={onDelete}
                        tooltip={menuTooltip}
                    >
                        <IcTrash className="mr-2" />
                        {c('Action').t`Delete`}
                    </GuardedDeleteMenuButton>
                </DropdownMenu>
            </Dropdown>
        </>
    );
};
