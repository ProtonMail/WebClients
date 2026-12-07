import type { ComponentPropsWithoutRef, ReactNode, Ref } from 'react';
import { useId, useRef } from 'react';

import { c } from 'ttag';

import { useUser } from '@proton/account/user/hooks';
import { useConfig } from '@proton/app-context/useConfig';
import { Tooltip } from '@proton/atoms/Tooltip/Tooltip';
import { useSubscriptionForApp } from '@proton/payments-hooks/ui/hooks/useSubscriptionForApp';
import type { Subscription } from '@proton/payments/core/subscription/interface';
import { getUpgradePath } from '@proton/payments/core/subscription/upsell';
import { getAppName } from '@proton/shared/lib/apps/helper';
import type { APP_NAMES } from '@proton/shared/lib/constants';
import { SHARED_UPSELL_PATHS, UPSELL_COMPONENT } from '@proton/shared/lib/constants';
import {
    isElectronMail,
    isElectronMeet,
    isElectronOnLinux,
    isElectronOnMac,
    isElectronOnWindows,
} from '@proton/shared/lib/helpers/desktop';
import humanSize from '@proton/shared/lib/helpers/humanSize';
import { getUpsellRefFromApp } from '@proton/shared/lib/helpers/ref';
import type { UserModel } from '@proton/shared/lib/interfaces/User';
import { getAppSpace, getCanAddStorage, getSpace } from '@proton/shared/lib/user/storage';
import clsx from '@proton/utils/clsx';
import percentage from '@proton/utils/percentage';

import UserDropdown from '../../containers/heading/UserDropdown';
import useActiveBreakpoint from '../../hooks/useActiveBreakpoint';
import { useIsNgc } from '../../hooks/useIsNgc';
import useFocusTrap from '../focus/useFocusTrap';
import SettingsLink from '../link/SettingsLink';
import { getMeterColor } from '../progress/Meter';
import Hamburger from './Hamburger';
import SidebarStorageMeter from './SidebarStorageMeter';

const Storage = ({
    appSpace,
    app,
    user,
    subscription,
    version,
    wavyMeter,
}: {
    appSpace: ReturnType<typeof getAppSpace>;
    app: APP_NAMES;
    user: UserModel;
    subscription: Subscription | undefined;
    version?: ReactNode;
    wavyMeter?: boolean;
}) => {
    const spacePercentage = percentage(appSpace.maxSpace, appSpace.usedSpace);
    const spacePercentagePrecision = Math.ceil(spacePercentage * 10000) / 10000;

    const canAddStorage = getCanAddStorage({ user, subscription });

    const upsellRef = getUpsellRefFromApp({
        app,
        feature: SHARED_UPSELL_PATHS.STORAGE,
        component: UPSELL_COMPONENT.BUTTON,
        fromApp: app,
    });

    const humanUsedSpace = humanSize({ bytes: appSpace.usedSpace });
    const humanMaxSpace = humanSize({ bytes: appSpace.maxSpace });

    const storageText = (
        <>
            <span
                className={clsx([
                    'used-space text-bold',
                    `color-${wavyMeter ? 'primary' : getMeterColor(spacePercentagePrecision)}`,
                ])}
                style={{ '--signal-success': 'initial' }}
                // Used by Drive E2E tests
                data-testid="app-used-space"
            >
                {humanUsedSpace}
            </span>
            &nbsp;/&nbsp;<span className="max-space">{humanMaxSpace}</span>
        </>
    );

    return (
        <>
            <SidebarStorageMeter
                label={`${c('Storage').t`Your current storage:`} ${humanUsedSpace} / ${humanMaxSpace}`}
                value={spacePercentagePrecision}
                wavy={wavyMeter}
            />
            <div className="flex flex-nowrap justify-space-between py-2">
                <span>
                    {canAddStorage ? (
                        <Tooltip title={c('Storage').t`Upgrade storage`}>
                            <SettingsLink
                                path={getUpgradePath({ user, subscription }, upsellRef)}
                                className="app-infos-storage text-no-decoration text-xs m-0"
                            >
                                {storageText}
                            </SettingsLink>
                        </Tooltip>
                    ) : (
                        <span className="app-infos-storage text-xs m-0">{storageText}</span>
                    )}
                </span>
                <span className="app-infos-compact">{version}</span>
            </div>
        </>
    );
};

interface Props extends ComponentPropsWithoutRef<'aside'> {
    app: APP_NAMES;
    logo?: ReactNode;
    /**
     * Expanded is only for mobile
     */
    expanded?: boolean;
    onToggleExpand?: () => void;
    primary?: ReactNode;
    children?: ReactNode;
    version?: ReactNode;
    hasAppLinks?: boolean;
    appsDropdown: ReactNode | null;
    /**
     * Extra content that will be rendered below the storage meter and version.
     */
    footerVariant?: 'full' | 'minimal' | 'hidden';
    preFooter?: ReactNode;
    postFooter?: ReactNode;
    /**
     * If `true`, the sidebar children container will grow to the maximum
     * available size.
     *
     * This is the default behavior, set this to `false` if you want the footer
     * to stick to the content.
     *
     * @default true
     */
    growContent?: boolean;
    /**
     * Only when collapse button is present
     */
    collapsed?: boolean;
    wide?: boolean;
    navigationRef?: Ref<HTMLDivElement>;
    wavyMeter?: boolean;
    /** Used exlusively on Mail for Desktop App. Indicates whether draggable areas should be disabled if composers are in focus.  */
    hasComposerInFocus?: boolean;
}

const Sidebar = ({
    app,
    expanded = false,
    appsDropdown,
    onToggleExpand,
    hasAppLinks = true,
    logo,
    primary,
    children,
    version,
    preFooter,
    postFooter,
    growContent = true,
    footerVariant = 'full',
    collapsed = false,
    wide = false,
    className,
    navigationRef,
    wavyMeter = false,
    hasComposerInFocus = false,
    ...rest
}: Props) => {
    const rootRef = useRef<HTMLElement>(null);
    const generatedId = useId();
    const sidebarId = rest.id ?? generatedId;
    const focusTrapProps = useFocusTrap({
        active: expanded,
        rootRef,
    });
    const { APP_NAME } = useConfig();
    const [user] = useUser();
    const [subscription] = useSubscriptionForApp(app);
    const appSpace = getAppSpace(getSpace(user), app);
    const { viewportWidth } = useActiveBreakpoint();
    const isNgc = useIsNgc();

    return (
        <>
            <aside
                className={clsx(
                    'sidebar flex flex-nowrap flex-column no-print outline-none',
                    isNgc && 'ui-prominent canvas-border canvas-radius',
                    collapsed && 'sidebar--collapsed',
                    wide && 'sidebar--wide',
                    className
                )}
                data-expanded={expanded}
                {...rest}
                id={sidebarId}
                {...focusTrapProps}
                ref={rootRef}
            >
                <Hamburger
                    sidebarId={sidebarId}
                    expanded={expanded}
                    onToggle={onToggleExpand}
                    className="md:hidden shrink-0 absolute right-0 mr-5 mt-2 opacity-0 focus:opacity-100 bg-norm"
                />

                <h1 className="sr-only">{getAppName(APP_NAME)}</h1>

                {!isElectronMail && !isElectronMeet && (
                    <div
                        className={clsx(
                            'logo-container hidden md:flex shrink-0 justify-space-between items-center flex-nowrap gap-0.5',
                            collapsed && 'self-center border-bottom mb-3'
                        )}
                    >
                        {logo}

                        <div
                            className={clsx('hidden md:block w-custom h-custom grow-0 shrink-0', collapsed && 'my-2')}
                            style={{ '--w-custom': '2.25rem', '--h-custom': collapsed ? '2.4rem' : '2.25rem' }}
                        >
                            {appsDropdown}
                        </div>
                    </div>
                )}

                {isElectronOnMac && (
                    <div className="flex flex-column">
                        <div
                            className={clsx(
                                'sidebar-header flex justify-end px-4 z-1',
                                isElectronMeet ? 'pt-11 pb-3' : 'py-3',
                                hasComposerInFocus && 'ignore-drag'
                            )}
                        >
                            {isElectronMail && appsDropdown}
                        </div>
                        {primary && <div className="px-4 pb-2">{primary}</div>}
                    </div>
                )}

                {(isElectronOnWindows || isElectronOnLinux) && (
                    <div
                        className={clsx(
                            'sidebar-header flex flex-nowrap gap-4 items-center justify-between my-3 px-3',
                            isElectronMeet && 'pt-8'
                        )}
                    >
                        {primary && <div className="shrink-0 flex-1 hidden md:block">{primary}</div>}
                        {isElectronMail && <div className="shrink-0">{appsDropdown}</div>}
                    </div>
                )}

                {viewportWidth['<=small'] && (
                    <div className="px-3 shrink-0 md:hidden">
                        <UserDropdown app={APP_NAME} hasAppLinks={hasAppLinks} />
                    </div>
                )}

                {primary && !isElectronMail && !isElectronMeet ? (
                    <div className="px-3 pb-2 shrink-0 hidden md:block">{primary}</div>
                ) : null}
                <div className="mt-1 md:mt-0" aria-hidden="true" />
                <div
                    className={clsx(
                        growContent ? 'flex-1' : 'grow-0',
                        'flex-nowrap flex flex-column pb-2 md:mt-2',
                        !collapsed && 'overflow-overlay'
                    )}
                    tabIndex={-1}
                    ref={navigationRef}
                >
                    {children}
                </div>
                {footerVariant === 'full' && appSpace.maxSpace > 0 && (
                    <div className="shrink-0 app-infos px-3 mt-2">
                        {preFooter}
                        <Storage
                            appSpace={appSpace}
                            app={app}
                            user={user}
                            subscription={subscription}
                            version={version}
                            wavyMeter={wavyMeter}
                        />
                        {postFooter}
                    </div>
                )}
                {footerVariant === 'minimal' && (
                    <div className={clsx('border-top', collapsed && 'hidden')}>
                        <div className="text-center py-2 px-3">{version}</div>
                    </div>
                )}
            </aside>
            {
                // mobile backdrop
                // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
                expanded ? <div className="sidebar-backdrop" onClick={onToggleExpand}></div> : undefined
            }
        </>
    );
};

export default Sidebar;
