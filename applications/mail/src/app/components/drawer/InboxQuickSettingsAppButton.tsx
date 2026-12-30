import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { NotificationDot } from '@proton/atoms/NotificationDot/NotificationDot';
import { Tooltip } from '@proton/atoms/Tooltip/Tooltip';
import { ThemeColor } from '@proton/colors/types';
import type { Props as DrawerAppButtonProps } from '@proton/components/components/drawer/drawerAppButtons/DrawerAppButton';
import DrawerAppButton from '@proton/components/components/drawer/drawerAppButtons/DrawerAppButton';
import useDrawer from '@proton/components/hooks/drawer/useDrawer';
import useQuickSettingsReminders from '@proton/components/hooks/drawer/useQuickSettingsReminders';
import { IcCogDrawer } from '@proton/icons/icons/IcCogDrawer';
import { DRAWER_NATIVE_APPS } from '@proton/shared/lib/drawer/interfaces';
import type { Optional } from '@proton/shared/lib/interfaces/utils';

interface Props extends Optional<Omit<DrawerAppButtonProps, 'tooltipText' | 'buttonContent'>, 'onClick'> {
    ngcDesign?: boolean;
}

// Required to avoid showing desktop app spotlight on other apps
export const InboxQuickSettingsAppButton = ({ onClick, ngcDesign = false }: Props) => {
    const { toggleDrawerApp } = useDrawer();

    const reminders = useQuickSettingsReminders();

    const notificationDotColor = [ThemeColor.Danger, ThemeColor.Warning].find((color) => reminders.includes(color));

    const handleClick = () => {
        onClick?.();
        toggleDrawerApp({ app: DRAWER_NATIVE_APPS.QUICK_SETTINGS })();
    };

    if (ngcDesign) {
        return (
            <Tooltip title={c('Title').t`Settings`} originalPlacement="bottom">
                <Button
                    className="button-secondary-weak topnav-listItem-button flex relative"
                    key="toggle-settings-drawer-app-button"
                    data-testid="settings-drawer-app-button:settings-icon"
                    onClick={handleClick}
                    shape="solid"
                    color="weak"
                    size="medium"
                    icon
                >
                    <IcCogDrawer size={5} alt={c('Action').t`Toggle settings`} className="m-auto" />
                    {notificationDotColor && (
                        <NotificationDot
                            className="top-0 right-0 notification-dot--top-right absolute"
                            color={notificationDotColor}
                            alt={c('Action').t`Attention required`}
                        />
                    )}
                </Button>
            </Tooltip>
        );
    }

    return (
        <DrawerAppButton
            key="toggle-settings-drawer-app-button"
            tooltipText={c('Title').t`Settings`}
            tooltipPlacement="bottom"
            data-testid="settings-drawer-app-button:settings-icon"
            buttonContent={<IcCogDrawer size={5} />}
            onClick={handleClick}
            alt={c('Action').t`Toggle settings`}
            aria-controls="drawer-app-proton-settings"
            notificationDotColor={notificationDotColor}
        />
    );
};
