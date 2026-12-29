import type { ReactNode } from 'react';
import { useRef } from 'react';

import { Button } from '@proton/atoms/Button/Button';
import type { Color } from '@proton/atoms/ButtonGroup/ButtonGroup';
import { useHotkeys } from '@proton/hooks/useHotkeys';
import { IcChevronDownFilled } from '@proton/icons/icons/IcChevronDownFilled';
import { IcChevronUpFilled } from '@proton/icons/icons/IcChevronUpFilled';
import { KeyboardKey } from '@proton/shared/lib/interfaces/Hotkeys';

interface Props {
    onToggleDropdown: () => void;
    onCloseDropdown?: () => void;
    dropdownTitle: ReactNode;
    buttonColor?: Color;
    dropdownExpanded?: boolean;
}

const DrawerAppHeaderCustomTitle = ({
    onToggleDropdown,
    onCloseDropdown,
    dropdownTitle,
    buttonColor,
    dropdownExpanded,
}: Props) => {
    const buttonRef = useRef<HTMLButtonElement>(null);

    useHotkeys(buttonRef, [
        [
            KeyboardKey.Escape,
            (e) => {
                e.stopPropagation();
                onCloseDropdown?.();
            },
        ],
    ]);

    return (
        <div className="flex flex-column iframe-header">
            <Button
                shape="ghost"
                size="small"
                color={buttonColor}
                ref={buttonRef}
                onClick={onToggleDropdown}
                className="drawer-header-button"
                aria-expanded={dropdownExpanded}
            >
                {dropdownTitle}
                {dropdownExpanded ? <IcChevronUpFilled className="ml-1" /> : <IcChevronDownFilled className="ml-1" />}
            </Button>
        </div>
    );
};

export default DrawerAppHeaderCustomTitle;
