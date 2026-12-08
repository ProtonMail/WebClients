import { c } from 'ttag';

import DropdownMenu from '@proton/components/components/dropdown/DropdownMenu';
import DropdownMenuButton from '@proton/components/components/dropdown/DropdownMenuButton';
import SimpleDropdown from '@proton/components/components/dropdown/SimpleDropdown';
import { IcPlus } from '@proton/icons/icons/IcPlus';
import type { User } from '@proton/shared/lib/interfaces/User';

import PublicUserItem from './PublicUserItem';

interface Props {
    User: User;
    onSwitch: () => void;
}

const SwitchAccountDropdown = ({ User, onSwitch }: Props) => (
    <SimpleDropdown
        as={PublicUserItem}
        originalPlacement="bottom-end"
        title={c('Action').t`Switch or add account`}
        User={User}
    >
        <DropdownMenu>
            <DropdownMenuButton className="flex flex-nowrap items-center gap-2 text-left" onClick={onSwitch}>
                <IcPlus />
                {c('Action').t`Switch or add account`}
            </DropdownMenuButton>
        </DropdownMenu>
    </SimpleDropdown>
);

export default SwitchAccountDropdown;
