import { useEffect } from 'react';
import { useHistory, useLocation } from 'react-router-dom';

import { useUser } from '@proton/account/user/hooks';
import useModalState from '@proton/components/components/modalTwo/useModalState';
import { type APP_NAMES, APPS, SETUP_ADDRESS_ACTION } from '@proton/shared/lib/constants';
import { getRequiresAddressSetup } from '@proton/shared/lib/keys/setupAddress';

import SetupAddressModal from './SetupAddressModal';

interface Props {
    /** The settings' app. */
    app: APP_NAMES;
    /** The password page, which an account without the address can still use. */
    passwordPath: string;
    dashboardPath: string;
}

/**
 * Asks for the Proton address in the settings: on the pages of an app that needs one, and when another page asks for it
 * with the `action` location state, such as the username section's banner. In the location state, since pages remove
 * the `action` search parameters they don't handle.
 */
const SettingsSetupAddressModal = ({ app, passwordPath, dashboardPath }: Props) => {
    const [user] = useUser();
    const location = useLocation<{ action?: string } | undefined>();
    const history = useHistory();

    const requiresAddressSetup = getRequiresAddressSetup(app, user) && location.pathname !== passwordPath;
    const setupAddressApp = requiresAddressSetup
        ? app
        : location.state?.action === SETUP_ADDRESS_ACTION && APPS.PROTONMAIL;

    const [modalProps, setModalOpen, renderModal] = useModalState({
        // Once it has animated out: a page that needs the address is left for the dashboard, and the page shows
        // without the request for it
        onExit: () => {
            if (requiresAddressSetup) {
                history.replace(dashboardPath);
            } else if (location.state?.action) {
                history.replace({ ...location, state: undefined });
            }
        },
    });

    useEffect(() => {
        if (setupAddressApp && !renderModal) {
            setModalOpen(true);
        } else if (!setupAddressApp && modalProps.open) {
            // E.g. the user has the address now, or went back in the history
            setModalOpen(false);
        }
    }, [setupAddressApp]);

    if (!renderModal) {
        return null;
    }

    return <SetupAddressModal {...modalProps} app={setupAddressApp || app} onSuccess={() => setModalOpen(false)} />;
};

export default SettingsSetupAddressModal;
