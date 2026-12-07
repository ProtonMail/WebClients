import { memo } from 'react';
import { useSelector } from 'react-redux';

import CustomLogo from '@proton/components/components/logo/CustomLogo';
import { APPS } from '@proton/shared/lib/constants';

import { useOrganizationLogo } from '../../../hooks/useOrganizationLogo';
import { selectOrganization } from '../../../store/selectors/organization';

/** Organization header of the extension menu: logo, organization name and the
 * "Proton Pass" wordmark. Renders nothing when the organization has no logo. */
export const MenuOrganization = memo(() => {
    const organization = useSelector(selectOrganization);
    const organizationLogo = useOrganizationLogo();

    if (!organizationLogo || !organization) return null;

    return (
        <>
            <div className="py-2 px-4">
                <CustomLogo
                    url={organizationLogo}
                    app={APPS.PROTONPASS}
                    organizationName={organization.Name}
                    organizationNameDataTestId="menu:organization-name"
                />
            </div>

            <hr className="mb-2 mx-4" aria-hidden="true" />
        </>
    );
});

MenuOrganization.displayName = 'MenuOrganizationMemo';
