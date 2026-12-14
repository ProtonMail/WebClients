import type { MaybeNull } from '../utils';

export enum PassFeature {
    PassAccessTokens = 'PassAccessTokens',
    PassAutofillUrlAdvancedModes = 'PassAutofillUrlAdvancedModes',
    PassAutofillUrlRegex = 'PassAutofillUrlRegex',
    PassAutosaveRelatedOrigins = 'PassAutosaveRelatedOrigins',
    PassAutosaveSiteName = 'PassAutosaveSiteName',
    PassAllowCreditCardFreeUsers = 'PassAllowCreditCardFreeUsers',
    PassAutofillModelExperimentGroup = 'PassAutofillModelExperimentGroup',
    PassBasicAuthAutofill = 'PassBasicAuthAutofill',
    PassCompromisedPasswords = 'PassCompromisedPasswords',
    PassContentScriptPopoverKillSwitch = 'PassContentScriptPopoverKillSwitch',
    PassContextMenu = 'PassContextMenu',
    PassCreditCardWebAutofill = 'PassCreditCardWebAutofill',
    PassCustomTypeV1 = 'PassCustomTypeV1',
    PassDesktopAutotype = 'PassDesktopAutotype',
    PassDesktopBeta = 'PassDesktopBeta',
    PassDesktopSSHAgent = 'PassDesktopSSHAgent',
    PassDesktopUnlock = 'PassDesktopUnlock',
    PassEnableDesktopAutoUpdate = 'PassEnableDesktopAutoUpdate',
    PassExtensionCustomTLDs = 'PassExtensionCustomTLDs',
    PassFileAttachmentsEssentialsUpsell = 'PassFileAttachmentsEssentialsUpsell',
    PassFolder = 'PassFolder',
    PassForceSyncFolders = 'PassForceSyncFolders',
    PassGroupInvitesV1 = 'PassGroupInvitesV1',
    PassHideShowVault = 'PassHideShowVault',
    PassIFrameExtendedAutofill = 'PassIFrameExtendedAutofill',
    PassIFrameKillswitch = 'PassIFrameKillswitch',
    PassItemCloning = 'PassItemCloning',
    PassLessAggressiveUpsell = 'PassLessAggressiveUpsell',
    PassLiteUpgrade = 'PassLiteUpgrade',
    PassMonitorPerCheckExclusion = 'PassMonitorPerCheckExclusion',
    PassNavbarUpgradeToAccount = 'PassNavbarUpgradeToAccount',
    PassNewOnboarding = 'PassNewOnboarding',
    PassOnboardingUpgrade = 'PassOnboardingUpgrade',
    PassOrganizationLogo = 'PassOrganizationLogo',
    PassProtonAnniversaryPromo2025 = 'PassProtonAnniversaryPromo2025',
    PassRenameAdminToManager = 'PassRenameAdminToManager',
    Pass__V1_44__ShareWithExpiration = 'Pass__V1_44__ShareWithExpiration',
    Pass__V1_44__ShareWithHiddenPassword = 'Pass__V1_44__ShareWithHiddenPassword',
    PassUserEventsV1 = 'PassUserEventsV1',
    PassWebDesktopLifetimeBanner = 'PassWebDesktopLifetimeBanner',
    PassWebInternalAlpha = 'PassWebInternalAlpha',
    PassWebPrfUnlock = 'PassWebPrfUnlock',
    PassWeb__V1_41__RelevantSort = 'PassWeb__V1_41__RelevantSort',
}

export const PassFeaturesValues = Object.values(PassFeature);

/* Unleash response types */
type FeatureFlagPayload = {
    type: string;
    value: string;
};

export type FeatureFlagVariant = {
    name: string;
    enabled: boolean;
    payload: MaybeNull<FeatureFlagPayload>;
};

type FeatureFlagToggle = {
    name: string;
    variant: FeatureFlagVariant;
};

export type FeatureFlagsResponse = {
    Code: number;
    toggles: FeatureFlagToggle[];
};

export type AutofillModelExperimentGroup = 'control' | 'challenger';

const AutofillModelExperimentGroupValues: string[] = ['control', 'challenger'] satisfies AutofillModelExperimentGroup[];

export const isAutofillModelExperimentGroup = (name: string): name is AutofillModelExperimentGroup =>
    AutofillModelExperimentGroupValues.includes(name);

/** Used whenever the flag/variant is unavailable (disabled, not yet fetched,
 * or the features request failed/timed out). */
export const DEFAULT_AUTOFILL_MODEL_EXPERIMENT_GROUP: AutofillModelExperimentGroup = 'control';
