import type { ReactNode } from 'react';
import { Redirect, useLocation } from 'react-router-dom';

import type { SectionConfig } from '@proton/components/containers/layout/interface';

import type { SecuritySettings } from '../routes';
import { getLegacySecurityRedirect } from './getLegacySecurityRedirect';

interface Props {
    path: string;
    security: SecuritySettings;
    /** The Data and privacy page */
    dataPrivacy: SectionConfig;
    /** What to render when the link has no subpage or section to open */
    fallback: ReactNode;
}

/**
 * For users without any Security subpage (e.g. VPN-only SSO accounts): `/security#third-party` and `#data-collection`
 * links still open those sections on Data and privacy
 */
const LegacySecurityRedirect = ({ path, security, dataPrivacy, fallback }: Props) => {
    const location = useLocation();
    const legacyRedirect = getLegacySecurityRedirect({
        hash: location.hash,
        search: location.search,
        path,
        security,
        dataPrivacy,
    });

    if (!legacyRedirect) {
        return <>{fallback}</>;
    }

    return <Redirect to={{ ...legacyRedirect, search: location.search }} />;
};

export default LegacySecurityRedirect;
