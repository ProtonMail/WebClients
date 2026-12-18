import type { SharedStartListening } from '@proton/redux-shared-store-types/interface';
import noop from '@proton/utils/noop';

import type { OrganizationState } from '../organization';
import { selectOrganization } from '../organization';

/**
 * Refetches the Unleash flags when organization.PlanName changes, so plan-targeted flags apply at once instead of
 * after the 10-minute refresh. It reads PlanName on purpose: Slim-API targets flags on organizationPlan, which is
 * organization.PlanName (OrganizationContextCustomizer), so a refetch on any other change returns the same flags.
 * Revisit when the backend can target every subscription of the organization (P2-2877).
 */
export const startListeningToPlanNameChange = (startListening: SharedStartListening<OrganizationState>) => {
    startListening({
        predicate: (_, currentState, previousState) => {
            const oldValue = selectOrganization(previousState);
            const newValue = selectOrganization(currentState);
            return !!(oldValue.meta.fetchedAt && oldValue.value?.PlanName !== newValue.value?.PlanName);
        },
        effect: (_, listenerApi) => {
            listenerApi.extra.unleashClient.stop();
            listenerApi.extra.unleashClient.start().catch(noop);
        },
    });
};
