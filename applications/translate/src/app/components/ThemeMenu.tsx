import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { usePopperAnchor } from '@proton/atoms/Popper/usePopperAnchor';
import Dropdown from '@proton/components/components/dropdown/Dropdown';
import DropdownMenu from '@proton/components/components/dropdown/DropdownMenu';
import DropdownMenuButton from '@proton/components/components/dropdown/DropdownMenuButton';

import { useThemePreference } from '../hooks/useThemePreference';
import type { ThemePreference } from '../lib/themePreference';
import { setThemePreference } from '../providers/theme';
import { IconAppearance, IconCheck } from './icons';

const getChoices = (): { value: ThemePreference; label: string }[] => [
    { value: 'system', label: c('Option').t`System` },
    { value: 'light', label: c('Option').t`Light` },
    { value: 'dark', label: c('Option').t`Dark` },
];

/** The theme's choices, the current one checked: in the header's menu, and in the phone's. */
export const ThemeChoices = ({ onChoose }: { onChoose?: () => void }) => {
    const preference = useThemePreference();
    return (
        <DropdownMenu>
            {getChoices().map(({ value, label }) => (
                <DropdownMenuButton
                    key={value}
                    className="flex flex-nowrap items-center justify-space-between gap-4 text-left"
                    isSelected={preference === value}
                    aria-pressed={preference === value}
                    onClick={() => {
                        setThemePreference(value);
                        onChoose?.();
                    }}
                >
                    {label}
                    {preference === value && <IconCheck className="shrink-0" />}
                </DropdownMenuButton>
            ))}
        </DropdownMenu>
    );
};

/** Light, dark or as the system is: an icon in the header, as Settings is. */
export const ThemeMenu = () => {
    const { anchorRef, isOpen, toggle, close } = usePopperAnchor<HTMLButtonElement>();
    const label = c('Label').t`Appearance`;

    return (
        <>
            <Button
                ref={anchorRef}
                icon
                shape="ghost"
                color="weak"
                className="translate-header__link"
                onClick={toggle}
                aria-label={label}
                title={label}
                aria-expanded={isOpen}
            >
                <IconAppearance size={5} />
            </Button>
            <Dropdown isOpen={isOpen} anchorRef={anchorRef} onClose={close} originalPlacement="bottom-end">
                <ThemeChoices onChoose={close} />
            </Dropdown>
        </>
    );
};
