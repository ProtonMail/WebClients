import { useEffect } from 'react';

import AppsDropdown, { UnAuthenticatedAppsDropdown } from '@proton/components/containers/app/AppsDropdown';
import { APPS } from '@proton/shared/lib/constants';

interface Props {
    isSignedIn: boolean;
    /** Called once the menu's button is on the page */
    onReady: () => void;
}

/** The menu of Proton's apps, with every product's logo: `AppsMenuButton` loads it only when it is wanted. */
const AppsMenu = ({ isSignedIn, onReady }: Props) => {
    useEffect(onReady, []);
    return isSignedIn ? (
        <AppsDropdown app={APPS.PROTONTRANSLATE} />
    ) : (
        <UnAuthenticatedAppsDropdown app={APPS.PROTONTRANSLATE} />
    );
};

export default AppsMenu;
