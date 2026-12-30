import { Dropdown } from '@proton/atoms/Dropdown/Dropdown';
import { DropdownButton } from '@proton/atoms/Dropdown/DropdownButton';
import { DropdownMenu } from '@proton/atoms/Dropdown/DropdownMenu';
import { usePopperAnchor } from '@proton/atoms/Popper/usePopperAnchor';

import type { DirectSharingRole } from '../interfaces';
import { DirectSharingRoles } from './helpers/DirectSharingRoles';
import { MemberRoleTranslations } from './helpers/DirectSharingTranslations';

export function DirectSharingRoleSelect({
    disabled,
    selectedRole,
    onChangeRole,
}: {
    disabled: boolean;
    selectedRole: DirectSharingRole;
    onChangeRole: (role: DirectSharingRole) => void;
}) {
    const { anchorRef, isOpen, toggle, close } = usePopperAnchor<HTMLButtonElement>();

    return (
        <>
            <DropdownButton
                disabled={disabled}
                className="self-center"
                ref={anchorRef}
                isOpen={isOpen}
                onClick={toggle}
                hasCaret
                shape="ghost"
                size="small"
            >
                {MemberRoleTranslations[selectedRole]}
            </DropdownButton>
            <Dropdown isOpen={isOpen} anchorRef={anchorRef} onClose={close}>
                <DropdownMenu>
                    <DirectSharingRoles onChangeRole={onChangeRole} selectedRole={selectedRole} />
                </DropdownMenu>
            </Dropdown>
        </>
    );
}
