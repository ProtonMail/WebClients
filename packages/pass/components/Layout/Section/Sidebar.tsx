import type { FC, PropsWithChildren } from 'react';

import CustomLogo from '@proton/components/components/logo/CustomLogo';
import PassForBusinessLogo from '@proton/components/components/logo/PassForBusinessLogo';
import PassLogo from '@proton/components/components/logo/PassLogo';
import { getAppName } from '@proton/shared/lib/apps/helper';
import { APPS } from '@proton/shared/lib/constants';

import { useOrganizationLogo } from '../../../hooks/useOrganizationLogo';
import { useOrganization } from '../../Organization/OrganizationProvider';
import { TitlebarDragRegion } from './TitlebarDragRegion';

import './Sidebar.scss';

export const Sidebar: FC<PropsWithChildren> = ({ children }) => {
    const organization = useOrganization();
    const organizationLogo = useOrganizationLogo();

    /* When the organization has a custom logo, it replaces the Pass logo and
     * carries the organization name with the "Proton Pass" wordmark below it. */
    const customLogo =
        organizationLogo && organization ? (
            <CustomLogo
                url={organizationLogo}
                app={APPS.PROTONPASS}
                organizationName={organization.organization.Name}
                organizationNameDataTestId="sidebar:organization-name"
            />
        ) : null;

    return (
        <div id="pass-sidebar" className="sidebar hidden lg:flex flex-nowrap flex-column outline-none bg-strong">
            <TitlebarDragRegion />
            <h1 className="sr-only">{getAppName(APPS.PROTONPASS)}</h1>
            <div className="w-full logo-container hidden md:flex shrink-0 justify-space-between items-center flex-nowrap">
                {customLogo ?? (organization ? <PassForBusinessLogo /> : <PassLogo />)}
            </div>

            <div className="mt-1 md:mt-0" aria-hidden="true" />
            <div className="flex-1 flex-nowrap flex flex-column overflow-overlay pb-2 md:mt-2" tabIndex={-1}>
                {children}
            </div>
        </div>
    );
};
