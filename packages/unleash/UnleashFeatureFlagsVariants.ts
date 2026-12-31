import type { useVariant as useUnleashVariant } from '@unleash/proxy-client-react';

import type { FeatureFlag } from './UnleashFeatureFlags';

/**
 * List of feature flags with a variant.
 */
export const FLAGS_WITH_VARIANT = [
    'VPNDashboard',
    'DriveDashboard',
    'WebApiRateLimiter',
    'MaxContactsImport',
    'ShowLiteAppCheckoutV2',
    'CheckoutAddonsPlacement',
    'MeetSpotlightType',
    'OrganizationLevelEasySwitch',
    'B2BAlwaysOnWindowsRelease',
    'MeetScreenShareAudioSupportedElectronVersion',
    'InboxBringYourOwnEmailCleanupExperiment',
    'PingOMaticEventLoopInterval',
    'OnboardingStepsExperiment',
    'PostSignupSurveyExperiment',
    'BookmarkNudgeExperiment',
    'UpgradePageMailPlusMonthlyExperiment',
    'BYOEFreeTrial',
    'LumoHappinessPrompt',
] satisfies FeatureFlag[];

/**
 * Flags with variants.
 * @description Union type of the list of feature flags with a variant.
 *
 * Naming convention: `${FlagName}Variant`
 */
export type VPNDashboardVariant = 'Control' | 'A' | 'B';
export type DriveDashboardVariant = 'A' | 'B';
export type MeetSpotlightTypeVariant = 'no-cta' | 'cta';
export type WebApiRateLimiterVariant = 'Config';
export type MaxContactsImportVariant = 'Config';
export type ShowLiteAppCheckoutV2Variant = 'A' | 'B';
export type OrganizationLevelEasySwitchVariant = 'Config';
export type B2BAlwaysOnWindowsReleaseVariant = 'version';
export type MeetScreenShareAudioSupportedElectronVersionVariant = 'version';
export type PingOMaticEventLoopIntervalVariant = 'Config';
export type CheckoutAddonsPlacementVariant = 'default' | 'optional' | 'no-addons';
export type InboxBringYourOwnEmailCleanupExperimentVariant = 'Control' | 'Treatment';
export type OnboardingStepsExperimentVariant = 'Control' | 'Treatment1' | 'Treatment2' | 'Treatment3' | 'Treatment4';
export type PostSignupSurveyExperimentVariant = 'Control' | 'Treatment1' | 'Treatment2' | 'Treatment3' | 'Treatment4';
export type BookmarkNudgeExperimentVariant = 'Control' | 'Treatment';
export type UpgradePageMailPlusMonthlyExperimentVariant = 'Control' | 'MailPlusMonthlyFirst';
export type BYOEFreeTrialVariant = 'Card' | 'Cardless';
export type LumoHappinessPromptVariant = 'Config';

/**
 * @description Union type of the list of feature flags with a variant.
 *
 * Based on `FLAG_VARIANTS` list.
 */
export type FeatureFlagsWithVariant = (typeof FLAGS_WITH_VARIANT)[number];

type VariantReturnType<TVariantNameValue extends string> = Partial<
    // If flag is disabled, the variant name is 'disabled'
    Omit<ReturnType<typeof useUnleashVariant>, 'name'> & { name?: TVariantNameValue | 'disabled' }
>;

/**
 * @description Map of feature flags with a variant.
 * Register your new variant here.
 */
type FeatureFlagVariantMap = {
    LumoHappinessPrompt: VariantReturnType<LumoHappinessPromptVariant>;
    VPNDashboard: VariantReturnType<VPNDashboardVariant>;
    DriveDashboard: VariantReturnType<DriveDashboardVariant>;
    WebApiRateLimiter: VariantReturnType<WebApiRateLimiterVariant>;
    MaxContactsImport: VariantReturnType<MaxContactsImportVariant>;
    ShowLiteAppCheckoutV2: VariantReturnType<ShowLiteAppCheckoutV2Variant>;
    OrganizationLevelEasySwitch: VariantReturnType<OrganizationLevelEasySwitchVariant>;
    MeetSpotlightType: VariantReturnType<MeetSpotlightTypeVariant>;
    B2BAlwaysOnWindowsRelease: VariantReturnType<B2BAlwaysOnWindowsReleaseVariant>;
    MeetScreenShareAudioSupportedElectronVersion: VariantReturnType<MeetScreenShareAudioSupportedElectronVersionVariant>;
    InboxBringYourOwnEmailCleanupExperiment: VariantReturnType<InboxBringYourOwnEmailCleanupExperimentVariant>;
    PingOMaticEventLoopInterval: VariantReturnType<PingOMaticEventLoopIntervalVariant>;
    OnboardingStepsExperiment: VariantReturnType<OnboardingStepsExperimentVariant>;
    PostSignupSurveyExperiment: VariantReturnType<PostSignupSurveyExperimentVariant>;
    CheckoutAddonsPlacement: VariantReturnType<CheckoutAddonsPlacementVariant>;
    BookmarkNudgeExperiment: VariantReturnType<BookmarkNudgeExperimentVariant>;
    UpgradePageMailPlusMonthlyExperiment: VariantReturnType<UpgradePageMailPlusMonthlyExperimentVariant>;
    BYOEFreeTrial: VariantReturnType<BYOEFreeTrialVariant>;
};

/**
 * @param FlagName - The feature flag name
 * @description Returns the Unleash variant value based on the declared `FeatureFlagsWithVariant` names
 */
export type FeatureFlagVariant<FlagName extends FeatureFlagsWithVariant> = FlagName extends keyof FeatureFlagVariantMap
    ? FeatureFlagVariantMap[FlagName]
    : unknown;
