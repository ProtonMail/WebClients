import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { usePopperAnchor } from '@proton/atoms/Popper/usePopperAnchor';
import Dropdown from '@proton/components/components/dropdown/Dropdown';
import DropdownMenu from '@proton/components/components/dropdown/DropdownMenu';
import DropdownMenuButton from '@proton/components/components/dropdown/DropdownMenuButton';
import useLoading from '@proton/hooks/useLoading';
import { IcThreeDotsVertical } from '@proton/icons/icons/IcThreeDotsVertical';

interface Props {
    /** Set when the viewer may duplicate the role */
    onDuplicate?: () => Promise<void>;
}

/** The ⋮ menu of a row of the Admin roles table, with the actions the viewer may run. */
const AdminRoleActions = ({ onDuplicate }: Props) => {
    const { anchorRef, isOpen, toggle, close } = usePopperAnchor<HTMLButtonElement>();
    const [duplicating, withDuplicating] = useLoading();

    if (!onDuplicate) {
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
                    <DropdownMenuButton
                        className="text-left"
                        onClick={() => {
                            close();
                            void withDuplicating(onDuplicate());
                        }}
                    >
                        {c('Action').t`Duplicate`}
                    </DropdownMenuButton>
                </DropdownMenu>
            </Dropdown>
        </>
    );
};

export default AdminRoleActions;
