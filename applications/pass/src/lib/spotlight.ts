import { store } from 'proton-pass-web/app/Store/store';
import { SPOTLIGHT_STORAGE_KEY, getSpotlightStorageKey } from 'proton-pass-web/lib/storage';

import { authStore } from '@proton/pass/lib/auth/store';
import {
    createAccessTokensDiscoveryRule,
    createAliasDiscoveryRules,
    createAliasSyncEnableRule,
    createAutotypeRules,
    createB2BRule,
    createExtensionInstallBarRule,
    createFileAttachmentsDiscoveryRule,
    createItemSharingRule,
    createMonitorLearnMoreRule,
    createNativeAutofillDiscoveryRule,
    createPaymentMethodNudgeRule,
    createPendingShareAccessRule,
    createProtonAnniversary2025Rule,
    createSSOChangeLockRule,
    createSecurityRule,
    createSshAgentInstructionsRules,
    createTrialRule,
    createUserRenewalRule,
    createWelcomeModalRule,
    createWelcomeRule,
} from '@proton/pass/lib/spotlight/rules';
import type { SpotlightProxy } from '@proton/pass/lib/spotlight/service';
import { createSpotlightService } from '@proton/pass/lib/spotlight/service';
import { prop } from '@proton/pass/utils/fp/lens';
import { pipe } from '@proton/pass/utils/fp/pipe';
import { logger } from '@proton/pass/utils/logger';

export const migrate = (activeStorageKey: string) => {
    if (activeStorageKey !== SPOTLIGHT_STORAGE_KEY) {
        const legacy = localStorage.getItem(SPOTLIGHT_STORAGE_KEY);
        const active = localStorage.getItem(activeStorageKey);

        if (legacy) {
            logger.info(`[Onboarding] Migrated spotlight data to "${activeStorageKey}"`);
            localStorage.removeItem(SPOTLIGHT_STORAGE_KEY);
            if (!active) localStorage.setItem(activeStorageKey, legacy);
        }
    }
};

export const spotlight = createSpotlightService({
    getStorageKey: () => getSpotlightStorageKey(authStore.getLocalID()),
    migrate,
    storage: localStorage,
    rules: [
        /* The order below defines the priority for spotlight display (first rule with `when` returning `true`).
         * Rules displayed as spotlight should be defined above the "invisible" rules
         * otherwise they may never be displayed, as an "invisible" rule may return `true` first */
        createPendingShareAccessRule(store),
        createPaymentMethodNudgeRule(store),
        createTrialRule(store),
        createSecurityRule(store),
        createAliasSyncEnableRule(store),
        createUserRenewalRule(store),

        /* "Invisible" rules not displayed as spotlight should be defined at the bottom */
        createWelcomeRule(),
        createWelcomeModalRule(),
        createB2BRule(store),
        createMonitorLearnMoreRule(),
        createSSOChangeLockRule(),
        createItemSharingRule(),
        ...createAliasDiscoveryRules(store),
        createFileAttachmentsDiscoveryRule(store),
        createProtonAnniversary2025Rule(),
        createAccessTokensDiscoveryRule(),
        createExtensionInstallBarRule(),
        ...(DESKTOP_BUILD ? createAutotypeRules() : []),
        ...(DESKTOP_BUILD ? [createSshAgentInstructionsRules()] : []),
        ...(DESKTOP_BUILD ? [createNativeAutofillDiscoveryRule()] : []),
    ],
});

/** Acknowledgments are held in memory and re-prompt on their own cadence, so a
 * message cannot be seen twice in a session. Clears both for QA purposes. */
if (ENV === 'development') (globalThis as any)['qa::spotlight_reset'] = () => spotlight.reset();

export const spotlightProxy: SpotlightProxy = {
    check: pipe(spotlight.checkMessage, prop('enabled')),
    acknowledge: spotlight.acknowledge,
};
