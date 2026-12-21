import { Suspense, lazy } from 'react';

import { clsx } from 'clsx';
import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { ButtonLike } from '@proton/atoms/Button/ButtonLike';
import { Tooltip } from '@proton/atoms/Tooltip/Tooltip';
import SettingsLink from '@proton/components/components/link/SettingsLink';
import { getAppHref } from '@proton/shared/lib/apps/helper';
import { APPS } from '@proton/shared/lib/constants';

import { useIsWide } from '../hooks/useIsWide';
import type { DocumentsActivity } from '../lib/documentQueue';
import type { NavItem } from '../lib/navigation';
import { getFooterItems, getHeaderItems } from '../lib/navigation';
import { useAccount } from '../providers/AccountProvider';
import { AppsMenuButton } from './AppsMenuButton';
import { HeaderMenu } from './HeaderMenu';
import { ThemeMenu } from './ThemeMenu';
import { TranslateLogo } from './TranslateLogo';
import { IconChevronDown, IconFile, IconGallery, IconGear, IconLanguage } from './icons';

import './Header.scss';

/** The account menu of a signed-in user, loaded only for one */
const UserDropdown = lazy(
    () => import(/* webpackChunkName: "account-menu" */ '@proton/components/containers/heading/UserDropdown')
);

export type TranslateMode = 'text' | 'image' | 'document';

interface Props {
    mode: TranslateMode;
    documentsActivity?: DocumentsActivity;
    onModeChange: (mode: TranslateMode) => void;
    onHome: () => void;
    onPrivacy: () => void;
}

const DocumentsStatus = ({ isTranslating, hasNews, translated, total }: DocumentsActivity) => {
    if (!isTranslating && !hasNews) {
        return null;
    }
    const status = isTranslating
        ? // translator: on the tab of Documents while another mode is open, e.g. "Translating: 1 of 3 done"
          c('Info').t`Translating: ${translated} of ${total} done`
        : // translator: on the tab of Documents while another mode is open, e.g. "3 of 3 translated"
          c('Info').t`${translated} of ${total} translated`;
    return (
        <>
            <span
                className={clsx(
                    'translate-header__activity shrink-0 radius-full',
                    isTranslating ? 'translate-header__activity--working' : 'translate-header__activity--news'
                )}
                aria-hidden="true"
                title={status}
            />
            <span className="sr-only">{status}</span>
        </>
    );
};

/** Settings is an icon, as in the other apps; the other links are text. */
const renderItem = (item: NavItem) => {
    if ('settingsPath' in item) {
        return (
            <Tooltip key={item.key} originalPlacement="bottom" title={item.label}>
                <ButtonLike
                    as={SettingsLink}
                    path={item.settingsPath}
                    target="_blank"
                    icon
                    shape="ghost"
                    color="weak"
                    className="translate-header__link"
                    aria-label={item.label}
                >
                    <IconGear size={5} />
                </ButtonLike>
            </Tooltip>
        );
    }
    if ('href' in item) {
        return (
            <ButtonLike
                key={item.key}
                as="a"
                href={item.href}
                target="_blank"
                rel="noopener noreferrer"
                shape="ghost"
                color="weak"
                className="translate-header__link"
            >
                {item.label}
            </ButtonLike>
        );
    }
    return (
        <Button key={item.key} onClick={item.onClick} shape="ghost" color="weak" className="translate-header__link">
            {item.label}
        </Button>
    );
};

export const Header = ({ mode, documentsActivity, onModeChange, onHome, onPrivacy }: Props) => {
    const { isSignedIn, signIn } = useAccount();
    const isWide = useIsWide();
    const headerItems = getHeaderItems({ isSignedIn });
    // The account menu already has Settings.
    const menuItems = headerItems.filter((item) => item.key !== 'settings');

    const modes: { value: TranslateMode; label: string; icon: typeof IconLanguage }[] = [
        { value: 'text', label: c('Label').t`Text`, icon: IconLanguage },
        { value: 'image', label: c('Label').t`Images`, icon: IconGallery },
        { value: 'document', label: c('Label').t`Documents`, icon: IconFile },
    ];

    return (
        <header className="translate-header items-center gap-2 md:gap-4 px-4 py-3">
            <div className="flex flex-nowrap items-center gap-2 md:gap-3">
                {!isWide && <HeaderMenu headerItems={menuItems} footerItems={getFooterItems({ onPrivacy })} />}
                <a
                    href="/"
                    className="translate-header__home flex shrink-0 color-inherit text-no-decoration radius-8"
                    onClick={(event) => {
                        // Without loading the app again. A click that opens another tab or window is left alone.
                        if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
                            event.preventDefault();
                            onHome();
                        }
                    }}
                >
                    <TranslateLogo variant="full" className="hidden lg:block shrink-0" />
                    <TranslateLogo variant="mark" className="lg:hidden shrink-0" />
                </a>
                <div className="translate-header__apps">
                    <AppsMenuButton isSignedIn={isSignedIn} />
                </div>
            </div>

            <nav className="flex flex-nowrap gap-1" aria-label={c('Label').t`Translation mode`}>
                {modes.map(({ value, label, icon: Icon }) => (
                    <button
                        key={value}
                        type="button"
                        aria-pressed={mode === value}
                        onClick={() => onModeChange(value)}
                        className="translate-header__mode flex flex-nowrap items-center gap-2 px-2 md:px-3 py-2 lumo-title-small"
                    >
                        <Icon size={5} className="translate-header__mode-icon shrink-0" />
                        {label}
                        {value === 'document' && documentsActivity && <DocumentsStatus {...documentsActivity} />}
                    </button>
                ))}
            </nav>

            <div className="flex flex-nowrap items-center justify-end gap-2 text-nowrap">
                {/* On a phone, the menu has it */}
                {isWide && <ThemeMenu />}
                {headerItems.map(renderItem)}
                {isSignedIn ? (
                    <>
                        <Suspense fallback={null}>
                            <UserDropdown
                                app={APPS.PROTONTRANSLATE}
                                dropdownIcon={<IconChevronDown />}
                                compact={!isWide}
                                // Signed out, the user stays here as a visitor instead of going to the sign-in page.
                                logoutRedirectUrl={getAppHref('/', APPS.PROTONTRANSLATE)}
                            />
                        </Suspense>
                    </>
                ) : (
                    <Button
                        onClick={() => signIn()}
                        color="norm"
                        shape="ghost"
                        className="translate-header__signin lumo-label-large"
                    >
                        {c('Action').t`Sign in`}
                    </Button>
                )}
            </div>
        </header>
    );
};
