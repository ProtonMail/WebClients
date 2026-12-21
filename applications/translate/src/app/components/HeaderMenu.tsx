import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { usePopperAnchor } from '@proton/atoms/Popper/usePopperAnchor';
import Dropdown from '@proton/components/components/dropdown/Dropdown';
import DropdownMenu from '@proton/components/components/dropdown/DropdownMenu';
import DropdownMenuButton from '@proton/components/components/dropdown/DropdownMenuButton';
import DropdownMenuLink from '@proton/components/components/dropdown/DropdownMenuLink';
import SettingsLink from '@proton/components/components/link/SettingsLink';

import type { NavItem } from '../lib/navigation';
import { ThemeChoices } from './ThemeMenu';
import { IconMenu } from './icons';

const renderItem = (item: NavItem) => {
    if ('settingsPath' in item) {
        return (
            <DropdownMenuLink key={item.key} as={SettingsLink} path={item.settingsPath} target="_blank">
                {item.label}
            </DropdownMenuLink>
        );
    }
    if ('href' in item) {
        return (
            <DropdownMenuLink key={item.key} href={item.href}>
                {item.label}
            </DropdownMenuLink>
        );
    }
    return (
        <DropdownMenuButton key={item.key} className="text-left" onClick={item.onClick}>
            {item.label}
        </DropdownMenuButton>
    );
};

interface Props {
    headerItems: NavItem[];
    footerItems: NavItem[];
}

/** On a phone: the header's and the footer's links in one menu, and the theme. */
export const HeaderMenu = ({ headerItems, footerItems }: Props) => {
    const { anchorRef, isOpen, toggle, close } = usePopperAnchor<HTMLButtonElement>();
    const label = c('Label').t`Menu`;

    return (
        <>
            <Button
                ref={anchorRef}
                icon
                shape="ghost"
                color="weak"
                className="translate-header__menu shrink-0"
                onClick={toggle}
                aria-label={label}
                title={label}
                aria-expanded={isOpen}
            >
                <IconMenu size={5} />
            </Button>
            <Dropdown isOpen={isOpen} anchorRef={anchorRef} onClose={close} originalPlacement="bottom-start">
                <DropdownMenu>{headerItems.map(renderItem)}</DropdownMenu>
                <hr className="my-2" />
                <DropdownMenu>{footerItems.map(renderItem)}</DropdownMenu>
                <hr className="my-2" />
                <p className="m-0 px-3 py-1 lumo-body-small lumo-color-glyph-mid">{c('Label').t`Appearance`}</p>
                <ThemeChoices onChoose={close} />
            </Dropdown>
        </>
    );
};
