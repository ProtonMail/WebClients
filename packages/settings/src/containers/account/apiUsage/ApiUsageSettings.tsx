import { useOrganization } from '@proton/account/organization/hooks';
import { useUser } from '@proton/account/user/hooks';
import PrivateMainSettingsArea from '@proton/components/containers/layout/PrivateMainSettingsArea';
import {
    type SectionConfig,
    SettingsCardMaxWidth,
    SettingsLayoutVariant,
} from '@proton/components/containers/layout/interface';
import { getIsLumoOrganizationAdmin } from '@proton/lumo-plans/lumoPlanState';
import { useApiUsageSummary } from '@proton/lumo-usage/useApiUsageSummary';

import ApiBalanceSection from './ApiBalanceSection';
import ApiKeysSection from './ApiKeysSection';
import ApiMembersSection from './ApiMembersSection';
import ApiUsageSection, { getApiUsageIntro } from './ApiUsageSection';
import type { ApiUsageApp } from './apiUsageApp';

/**
 * Whose API usage the page shows: an organization's admins see the whole organization's, everyone else their own.
 * The same check as Lumo's own usage page, so both ask for the same scope.
 */
export const useApiUsagePageData = () => {
    const [user] = useUser();
    const [organization] = useOrganization();
    const isOrganizationAdmin = getIsLumoOrganizationAdmin(user, organization);
    const summary = useApiUsageSummary(isOrganizationAdmin ? 'organization' : 'self');
    return { isOrganizationAdmin, summary };
};

/** The API usage page of Lumo's and Translate's settings: usage, balance, API keys and the members' API access. */
const ApiUsageSettings = ({ app, config }: { app: ApiUsageApp; config: SectionConfig }) => {
    const { isOrganizationAdmin, summary } = useApiUsagePageData();
    // The children follow the order of the section's subsections, which decide which are shown
    return (
        <PrivateMainSettingsArea
            config={{ ...config, description: getApiUsageIntro(app, isOrganizationAdmin) }}
            variant={SettingsLayoutVariant.Card}
            maxWidth={SettingsCardMaxWidth.Medium}
        >
            <ApiUsageSection app={app} summary={summary} />
            <ApiBalanceSection summary={summary} />
            <ApiKeysSection app={app} isOrganizationAdmin={isOrganizationAdmin} />
            <ApiMembersSection app={app} summary={summary} />
        </PrivateMainSettingsArea>
    );
};

export default ApiUsageSettings;
