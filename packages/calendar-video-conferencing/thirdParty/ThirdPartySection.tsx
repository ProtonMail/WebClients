import { c } from 'ttag';

import { OAUTH_PROVIDER } from '@proton/activation/src/interface';
import { useOAuthToken } from '@proton/activation/src/logic/oauthToken/hooks';
import { DashboardCard, DashboardCardContent } from '@proton/atoms/DashboardCard/DashboardCard';
import { DashboardGrid, DashboardGridSectionHeader } from '@proton/atoms/DashboardGrid/DashboardGrid';
import { BRAND_NAME, CALENDAR_APP_NAME } from '@proton/shared/lib/constants';
import ZoomLogo from '@proton/styles/assets/img/brand/zoom.svg';

import { ProviderAction } from './ThirdPartyComponents';
import { SupportedProviders } from './interface';

/** Third-party apps and services, on Data and privacy (account and VPN settings): a card with the Zoom connection */
export const ThirdPartySection = () => {
    const [token, loading] = useOAuthToken();
    const hasZoom = token?.some(({ Provider }) => Provider === OAUTH_PROVIDER.ZOOM);

    return (
        <DashboardGrid>
            <DashboardGridSectionHeader
                title={c('Title').t`Third-party apps and services`}
                subtitle={c('Description').t`Connect your ${BRAND_NAME} Account to another service.`}
            />
            <DashboardCard>
                <DashboardCardContent>
                    <div className="flex items-center flex-nowrap gap-3">
                        <img src={ZoomLogo} alt="" className="h-6 w-6 shrink-0" />
                        <div className="flex-1 flex flex-column">
                            <span className="text-semibold">{c('Service provider').t`Zoom`}</span>
                            <p className="m-0 text-sm color-weak">{c('Description')
                                .t`Add video conferencing links to ${CALENDAR_APP_NAME} events`}</p>
                        </div>
                        {/* Nothing until the connections are loaded, so a connected user never sees Connect */}
                        {!loading && <ProviderAction provider={SupportedProviders.zoom} connected={hasZoom} />}
                    </div>
                </DashboardCardContent>
            </DashboardCard>
        </DashboardGrid>
    );
};
