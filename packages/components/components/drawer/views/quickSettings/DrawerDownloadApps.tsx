import { c } from 'ttag';

import { useConfig } from '@proton/app-context/useConfig';
import { ButtonLike } from '@proton/atoms/Button/ButtonLike';
import { APPS, CALENDAR_APP_NAME, MAIL_APP_NAME } from '@proton/shared/lib/constants';
import { isElectronMail } from '@proton/shared/lib/helpers/desktop';
import { useIsNgc } from '@proton/theme/NgcThemeProvider';

import SettingsLink from '../../../link/SettingsLink';

const appName = {
    [APPS.PROTONMAIL]: MAIL_APP_NAME,
    [APPS.PROTONCALENDAR]: CALENDAR_APP_NAME,
};

const DrawerDownloadApps = () => {
    const { APP_NAME } = useConfig();
    const isNgc = useIsNgc();

    // Avoid showing the button if not in supported apps, also to make typescript happy
    if (APP_NAME !== APPS.PROTONMAIL && APP_NAME !== APPS.PROTONCALENDAR) {
        return null;
    }

    // We return null here instead of the wrapper to still mark spotlight as seen
    if (isElectronMail) {
        return null;
    }

    return (
        <ButtonLike
            as={SettingsLink}
            path="/get-the-apps"
            app={APP_NAME}
            data-testid="drawer-quick-settings:download-apps-button"
            shape="outline"
            color={isNgc ? 'weak' : undefined}
            className={isNgc ? 'button-secondary-weak button-secondary-weak-darker' : undefined}
            fullWidth
        >{c('Title').t`Get the ${appName[APP_NAME]} apps`}</ButtonLike>
    );
};

export default DrawerDownloadApps;
