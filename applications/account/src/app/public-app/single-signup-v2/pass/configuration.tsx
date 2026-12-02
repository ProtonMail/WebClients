import { c } from 'ttag';

import AppsLogos from '@proton/components/components/appsLogos/AppsLogos';
import PassLogo from '@proton/components/components/logo/PassLogo';
import { PlanCardFeatureList } from '@proton/components/containers/payments/subscription/PlanCardFeatures';
import { IcAlias } from '@proton/icons/icons/IcAlias';
import { IcArrowUpFromSquare } from '@proton/icons/icons/IcArrowUpFromSquare';
import { IcArrowsSwitch } from '@proton/icons/icons/IcArrowsSwitch';
import { IcBrandProtonVpn } from '@proton/icons/icons/IcBrandProtonVpn';
import { IcBrandSimpleLogin } from '@proton/icons/icons/IcBrandSimpleLogin';
import { IcChevronsRight } from '@proton/icons/icons/IcChevronsRight';
import { IcCogWheel } from '@proton/icons/icons/IcCogWheel';
import { IcEyeSlash } from '@proton/icons/icons/IcEyeSlash';
import { IcGrid2 } from '@proton/icons/icons/IcGrid2';
import { IcKey } from '@proton/icons/icons/IcKey';
import { IcListBullets } from '@proton/icons/icons/IcListBullets';
import { IcLock } from '@proton/icons/icons/IcLock';
import { IcMagnifier } from '@proton/icons/icons/IcMagnifier';
import { IcMobile } from '@proton/icons/icons/IcMobile';
import { IcNote } from '@proton/icons/icons/IcNote';
import { IcPassPasskey } from '@proton/icons/icons/IcPassPasskey';
import { IcShield } from '@proton/icons/icons/IcShield';
import { IcUserPlus } from '@proton/icons/icons/IcUserPlus';
import { IcUsers } from '@proton/icons/icons/IcUsers';
import { getPassDarkWebMonitoring, getPassKeys, getPassMonitor } from '@proton/payments-hooks/features/highlights';
import type { PlanCardFeatureDefinition } from '@proton/payments-hooks/features/interface';
import {
    get2FAAuthenticator,
    get2FAAuthenticatorText,
    getActivityLogText,
    getAdvancedAliasFeatures,
    getDevices,
    getDevicesAndAliases,
    getFileAttachments,
    getLoginsAndNotes,
    getLoginsAndNotesText,
    getPassCli,
    getPassUsers,
    getPassUsersText,
    getSecureSharingText,
    getSecureVaultSharing,
    getSecureVaultSharingText,
    getTeamPoliciesText,
    getUnlimitedHideMyEmailAliasesText,
    getVaultSharing,
} from '@proton/payments-hooks/features/pass';
import {
    getPassB2BBasicSignupPlan,
    getPassBusinessSignupPlan,
    getPassEssentialsSignupPlan,
} from '@proton/payments-hooks/features/plan';
import {
    getAdvancedVPNCustomizations,
    getNetShield,
    getProtectDevices,
    getVPNSpeed,
} from '@proton/payments-hooks/features/vpn';
import { ADDON_NAMES, CYCLE, PLANS, PLAN_NAMES, TRIAL_MAX_USERS } from '@proton/payments/core/constants';
import {
    APPS,
    BRAND_NAME,
    CALENDAR_SHORT_APP_NAME,
    DRIVE_SHORT_APP_NAME,
    FAMILY_MAX_USERS,
    MAIL_SHORT_APP_NAME,
    PASS_APP_NAME,
    PASS_SHORT_APP_NAME,
    VPN_APP_NAME,
    VPN_CONNECTIONS,
    VPN_SHORT_APP_NAME,
} from '@proton/shared/lib/constants';
import { Audience } from '@proton/shared/lib/interfaces/Subscription';
import type { Plan, PlansMap } from '@proton/shared/lib/payments/plan/interface';
import onboardingFamilyPlan from '@proton/styles/assets/img/onboarding/familyPlan.svg';
import clsx from '@proton/utils/clsx';
import isTruthy from '@proton/utils/isTruthy';
import noop from '@proton/utils/noop';

import { ACCOUNT_PATHS } from '../../../accountPaths';
import type { SignupInviteParameters } from '../../signup/interfaces';
import { SignupType } from '../../signup/interfaces';
import type { BenefitItem } from '../Benefits';
import Benefits from '../Benefits';
import FeatureListPlanCardSubSection from '../FeatureListPlanCardSubSection';
import LetsTalkSubSection from '../LetsTalkSubsection';
import { planCardFeatureProps } from '../PlanCardSelector';
import SignupHeaderV2 from '../SignupHeaderV2';
import {
    getAliasesEmailProtectionBenefit,
    getBasedInSwitzerlandGDPRBenefit,
    getBenefits,
    getBundleVisionaryBenefits,
    getDeviceSyncBenefit,
    getGenericFeatures,
    getJoinString,
    getSwissPrivacyLawsBenefit,
    getTeamKnowsEncryptionBenefit,
    getUnlimitedPasswordsBenefit,
    getWorksOnAllDevicesBenefit,
} from '../configuration/helper';
import type { SignupConfiguration } from '../interface';
import { SignupMode } from '../interface';
import setupAccount from '../mail/account-setup.svg';
import CustomStep from './CustomStep';
import { getInfo } from './InstallExtensionStep';

const getPassBenefitsTitle = (plan: PLANS | undefined, audience?: Audience) => {
    if (plan === PLANS.PASS_FAMILY) {
        return getBenefits(`${PASS_SHORT_APP_NAME} Family`);
    }

    if (plan === PLANS.BUNDLE) {
        return getBenefits(BRAND_NAME);
    }

    if (audience === Audience.B2B) {
        return c('pass_signup_2023: Info').t`Password security your whole team will actually use`;
    }

    return c('Signup: Info').t`The only password manager with:`;
};

const getUserAccountsBenefit = (): BenefitItem => {
    return {
        id: 'user-accounts',
        text: getPassUsersText(6),
        icon: {
            component: IcUserPlus,
        },
    };
};

const getAdminPanelBenefit = (): BenefitItem => {
    return {
        id: 'admin-panel',
        text: c('pass_signup_2024: Info').t`Admin panel to manage users and subscription`,
        icon: {
            component: IcCogWheel,
        },
    };
};

const getAliasesBenefit = (): BenefitItem => {
    return {
        id: 'aliases',
        text: c('pass_signup_2023: Info').t`Aliases for email protection from breaches`,
        icon: {
            component: IcAlias,
        },
    };
};

const getSecureSharingBenefit = (): BenefitItem => {
    return {
        id: 'secure-sharing',
        text: getSecureSharingText(true),
        icon: {
            component: IcArrowUpFromSquare,
        },
    };
};

const get2FABenefit = (): BenefitItem => {
    return {
        id: '2fa',
        text: get2FAAuthenticatorText(),
        icon: {
            component: IcKey,
        },
    };
};

const getAlertsBenefit = (): BenefitItem => {
    return {
        id: 'alerts',
        text: c('pass_signup_2023: Info').t`Alerts for compromised emails and vulnerable passwords`,
        icon: {
            component: IcShield,
        },
    };
};

const getPasskeysBenefit = (): BenefitItem => {
    return {
        id: 'passkeys',
        text: c('pass_signup_2023: Info').t`Passkeys supported on all devices`,
        icon: {
            component: IcPassPasskey,
        },
    };
};

const getEncryptionBenefit = (): BenefitItem => {
    return {
        id: 'encryption',
        text: c('pass_signup_2023: Info').t`Secured by end-to-end encryption`,
        icon: {
            component: IcLock,
        },
    };
};

const getSecureVaultSharingBenefit = (): BenefitItem => {
    return {
        id: 'secure-vault-sharing',
        text: getSecureVaultSharingText(),
        icon: {
            component: IcLock,
        },
    };
};

const getAdvancedAliasBenefit = (): BenefitItem => {
    return {
        id: 'advanced-alias',
        text: c('pass_signup_2024: Info').t`Advanced alias features (powered by SimpleLogin)`,
        icon: {
            component: IcBrandSimpleLogin,
        },
    };
};

const getOpenSourceAndAuditedBenefit = (): BenefitItem => {
    return {
        id: 'open-source-and-audited',
        text: c('pass_signup_2023: Info').t`Open source and audited`,
        icon: {
            component: IcMagnifier,
        },
    };
};

const getB2BSecureAccountSharingBenefit = (): BenefitItem => {
    return {
        id: 'secure-account-sharing',
        text: c('pass_signup_2023: Info').t`Secure account sharing for teams`,
        icon: {
            component: IcArrowUpFromSquare,
        },
    };
};

const getB2BStrongUniquePasswordsBenefit = (): BenefitItem => {
    return {
        id: 'strong-unique-passwords',
        text: c('pass_signup_2023: Info').t`Strong unique passwords in one click`,
        icon: {
            component: IcKey,
        },
    };
};

const getB2BEndToEndEncryptedBenefit = (): BenefitItem => {
    return {
        id: 'end-to-end-encrypted',
        text: c('pass_signup_2023: Info').t`End-to-end encrypted`,
        icon: {
            component: IcLock,
        },
    };
};

const getB2BOpenSourceAndIndependentlyAuditedBenefit = (): BenefitItem => {
    return {
        id: 'open-source-and-independently-audited',
        text: c('pass_signup_2023: Info').t`Open source and independently audited`,
        icon: {
            component: IcMagnifier,
        },
    };
};

const getB2BSwissPrivacyLawBenefit = (): BenefitItem => {
    return {
        id: 'swiss-privacy-law',
        text: c('pass_signup_2023: Info').t`Protected by Swiss privacy law`,
        icon: {
            component: IcShield,
        },
    };
};

const getLoginsAndNotesBenefit = (): BenefitItem => {
    return {
        id: 'notes',
        text: getLoginsAndNotesText(),
        icon: {
            component: IcNote,
        },
    };
};

const getEmailAliasesBenefit = (): BenefitItem => {
    return {
        id: 'email-aliases',
        text: getUnlimitedHideMyEmailAliasesText(),
        icon: {
            component: IcEyeSlash,
        },
    };
};

const getSecureLinkAndVaultSharingBenefit = (): BenefitItem => {
    return {
        id: 'secure-vault-sharing',
        text: getSecureSharingText(true),
        icon: {
            component: IcArrowUpFromSquare,
        },
    };
};

const getTeamPoliciesBenefit = (): BenefitItem => {
    return {
        id: 'team-policies',
        text: getTeamPoliciesText(),
        icon: {
            component: IcUsers,
        },
    };
};

const getActivityLogBenefit = (): BenefitItem => {
    return {
        id: 'activity-log',
        text: getActivityLogText(),
        icon: {
            component: IcListBullets,
        },
    };
};

const getAdvancedAccountProtectionBenefit = (): BenefitItem => {
    return {
        id: 'advanced-account-protection',
        text: c('pass_signup_2024: Info').t`Advanced account protection`,
        icon: {
            component: IcLock,
        },
    };
};

const getAppsPassIncludedBenefit = (): BenefitItem => {
    return {
        id: 'apps-pass-included',
        text: c('Signup: Info').t`Mail, calendar, file storage, and VPN included`,
        icon: {
            component: IcGrid2,
        },
    };
};

const getAdvancedSecurityFeaturesBenefit = (): BenefitItem => {
    return {
        id: 'advanced-security-features',
        text: c('Signup: Info').t`Advanced security features by ${BRAND_NAME}`,
        icon: {
            component: IcShield,
        },
    };
};

const getPassBenefits = ({
    plan,
    audience,
    isPaidPass,
    hideIncludedProducts,
}: {
    plan: PLANS | undefined;
    audience?: Audience;
    isPaidPass: boolean;
    hideIncludedProducts: boolean;
}): BenefitItem[] => {
    if (plan === PLANS.BUNDLE || plan === PLANS.VISIONARY) {
        return getBundleVisionaryBenefits();
    }

    if (plan === PLANS.PASS_FAMILY) {
        return [
            getUserAccountsBenefit(),
            getAdminPanelBenefit(),
            getWorksOnAllDevicesBenefit(),
            getAliasesBenefit(),
            getAdvancedAliasBenefit(),
            getSecureSharingBenefit(),
            get2FABenefit(),
            getAlertsBenefit(),
            getPasskeysBenefit(),
            getEncryptionBenefit(),
        ];
    }

    if (plan === PLANS.PASS_PRO) {
        return [
            getOpenSourceAndAuditedBenefit(),
            getBasedInSwitzerlandGDPRBenefit(),
            getTeamKnowsEncryptionBenefit(),
            getLoginsAndNotesBenefit(),
            getEmailAliasesBenefit(),
            get2FABenefit(),
            getSecureLinkAndVaultSharingBenefit(),
        ];
    }

    if (plan === PLANS.PASS_BUSINESS || plan === PLANS.VPN_PASS_BUNDLE_BUSINESS) {
        return [
            getOpenSourceAndAuditedBenefit(),
            getBasedInSwitzerlandGDPRBenefit(),
            getTeamKnowsEncryptionBenefit(),
            getLoginsAndNotesBenefit(),
            getEmailAliasesBenefit(),
            get2FABenefit(),
            getSecureLinkAndVaultSharingBenefit(),
            getTeamPoliciesBenefit(),
            getActivityLogBenefit(),
            getAdvancedAccountProtectionBenefit(),
        ];
    }

    if (isPaidPass) {
        return [
            getAdvancedAliasBenefit(),
            getSecureVaultSharingBenefit(),
            getSwissPrivacyLawsBenefit(),
            !hideIncludedProducts && getAppsPassIncludedBenefit(),
            getAdvancedSecurityFeaturesBenefit(),
        ].filter(isTruthy);
    }

    if (audience === Audience.B2B) {
        return [
            getB2BSecureAccountSharingBenefit(),
            getB2BStrongUniquePasswordsBenefit(),
            getB2BEndToEndEncryptedBenefit(),
            getB2BOpenSourceAndIndependentlyAuditedBenefit(),
            getB2BSwissPrivacyLawBenefit(),
        ];
    }

    return [
        getUnlimitedPasswordsBenefit(),
        getDeviceSyncBenefit(),
        getAliasesEmailProtectionBenefit(),
        getPasskeysBenefit(),
        getEncryptionBenefit(),
    ];
};

/** Lists only what a plan adds to the previous card, so the same benefits are not repeated */
const EverythingFromFeatureList = ({
    planTitle,
    features,
}: {
    planTitle: string;
    features: PlanCardFeatureDefinition[];
}) => (
    <div>
        <div className={clsx(planCardFeatureProps.className, planCardFeatureProps.itemClassName, 'text-left')}>
            {c('pass_signup_2023: Info').t`Everything from ${planTitle}, plus...`}
        </div>
        <PlanCardFeatureList {...planCardFeatureProps} tooltip={true} features={features} />
    </div>
);

const getFreePassFeatures = () => {
    return [getPassUsers(1), getLoginsAndNotes(), getDevices(), getPassKeys(true)];
};

export const getCustomPassFeatures = ({ isLifetime }: { isLifetime?: boolean } = {}) => {
    return [
        isLifetime
            ? {
                  id: 'pass-lifetime-one-time-payment',
                  text: c('pass_signup_2024: Info').t`One-time payment, lifetime deal`,
                  included: true,
              }
            : null,
        get2FAAuthenticator(true),
        getDevicesAndAliases(),
        getPassKeys(true),
        getPassDarkWebMonitoring(),
        getFileAttachments(),
        getPassCli(),
    ].filter(isTruthy);
};

const getCustomPassKeyFeatures = ({ isLifetime }: { isLifetime?: boolean } = {}) => {
    return [
        isLifetime
            ? {
                  id: 'pass-lifetime-one-time-payment',
                  text: c('pass_signup_2024: Info').t`One-time payment, lifetime deal`,
                  included: true,
              }
            : null,
        isLifetime ? null : getPassUsers(1),
        getDevicesAndAliases(),
        get2FAAuthenticator(true),
        getSecureVaultSharing(true),
    ].filter(isTruthy);
};

export const getCustomPassFamilyFeatures = () => {
    return [
        getPassUsers(FAMILY_MAX_USERS),
        getDevicesAndAliases(),
        get2FAAuthenticator(true),
        getSecureVaultSharing(true),
        getAdvancedAliasFeatures(true),
        getPassKeys(true),
        getPassMonitor(true),
        getPassCli(),
    ];
};

const getCustomPassFamilyKeyFeatures = () => {
    return [
        getPassUsers(FAMILY_MAX_USERS),
        getDevicesAndAliases(),
        get2FAAuthenticator(true),
        getSecureVaultSharing(true),
    ];
};

/** Plan the B2B audience starts as a cardless trial, while the `PassB2BSignupAutoTrial` flag is on */
const PASS_B2B_AUTO_TRIAL_PLAN = PLANS.PASS_BUSINESS;

/**
 * Hides the plan selector and defaults B2B Pass signups to a cardless Pass Professional trial, while the
 * `PassB2BSignupAutoTrial` flag is on.
 *
 * Applies when no plan is selected, or when it is `passbasic2026`: Pass Basic isn't trial-eligible on the backend,
 * so that selection is upgraded to the Pass Professional trial. Any `trial`/`cardless` params also present are
 * overridden. Any other plan choice is deliberate and this backs off.
 *
 * The trial starts with its maximum of users, unless the link sets `users`.
 */
const getPassB2BAutoTrialOverrides = ({
    audience,
    preSelectedPlan,
    users,
    isFlagEnabled,
}: {
    audience: Audience;
    preSelectedPlan: string | undefined;
    users: number | undefined;
    isFlagEnabled: boolean;
}): SignupConfiguration['signupParametersOverrides'] => {
    if (!isFlagEnabled || audience !== Audience.B2B || (preSelectedPlan && preSelectedPlan !== PLANS.PASS_BASIC)) {
        return undefined;
    }
    return {
        preSelectedPlan: PASS_B2B_AUTO_TRIAL_PLAN,
        trial: true,
        cardless: true,
        users: users ?? TRIAL_MAX_USERS,
        isPassB2BAutoTrial: true,
    };
};

/** Member addons that bring the auto-trial plan to the trial's maximum of users, for the B2B audience tab.
 * Pass Professional includes 1 user. */
const PASS_B2B_AUTO_TRIAL_ADDONS = { [ADDON_NAMES.MEMBER_PASS_BUSINESS]: TRIAL_MAX_USERS - 1 };

/** Users a Pass Basic signup starts with, while the auto-trial is off */
const PASS_BASIC_DEFAULT_USERS = 10;

/** Member addons for the Pass Basic card's default users. Pass Basic includes 1 user. */
const PASS_BASIC_DEFAULT_ADDONS = { [ADDON_NAMES.MEMBER_PASS_BASIC]: PASS_BASIC_DEFAULT_USERS - 1 };

/** A `plan=passbasic2026` link starts with Pass Basic's default users, unless the link sets `users` */
const getPassBasicOverrides = ({
    audience,
    preSelectedPlan,
    users,
}: {
    audience: Audience;
    preSelectedPlan: string | undefined;
    users: number | undefined;
}): SignupConfiguration['signupParametersOverrides'] => {
    if (audience !== Audience.B2B || preSelectedPlan !== PLANS.PASS_BASIC) {
        return undefined;
    }
    return { users: users ?? PASS_BASIC_DEFAULT_USERS };
};

export const getPassConfiguration = ({
    showPassFamily,
    mode,
    audience,
    hideFreePlan,
    isLargeViewport,
    isPaidPass,
    isPaidPassVPNBundle,
    plansMap,
    plan,
    signupParameters,
}: {
    showPassFamily: boolean;
    mode: SignupMode;
    audience: Audience.B2B | Audience.B2C;
    hideFreePlan: boolean;
    isLargeViewport: boolean;
    isPaidPass: boolean;
    isPaidPassVPNBundle: boolean;
    plansMap?: PlansMap;
    plan: Plan | undefined;
    signupParameters?: {
        preSelectedPlan?: string;
        trial?: boolean;
        invite?: SignupInviteParameters;
        hideIncludedProducts?: boolean;
        isPassB2BAutoTrialFlagEnabled?: boolean;
        showPassBasic?: boolean;
        users?: number;
    };
}): SignupConfiguration => {
    const logo = <PassLogo />;

    const signupParametersOverrides =
        getPassB2BAutoTrialOverrides({
            audience,
            preSelectedPlan: signupParameters?.preSelectedPlan,
            users: signupParameters?.users,
            isFlagEnabled: !!signupParameters?.isPassB2BAutoTrialFlagEnabled,
        }) ??
        getPassBasicOverrides({
            audience,
            preSelectedPlan: signupParameters?.preSelectedPlan,
            users: signupParameters?.users,
        });
    const isPassB2BAutoTrial = !!signupParametersOverrides?.isPassB2BAutoTrial;

    const title = c('pass_signup_2023: Info').t`Encrypted password manager that also protects your identity`;
    const b2bTitle = c('pass_signup_2023: Info').t`Get the security and features your business needs`;
    const inviteTitle = c('pass_signup_2023: Info').t`You have been invited to join ${PASS_APP_NAME}`;
    const simpleLoginTitle = c('pass_signup_2023: Info').t`Start using ${PASS_APP_NAME}`;

    const features = getGenericFeatures(isLargeViewport);
    const planTitle = plansMap?.[PLANS.PASS_PRO]?.Title || PLAN_NAMES[PLANS.PASS_PRO];
    const passBasicTitle = plansMap?.[PLANS.PASS_BASIC]?.Title || PLAN_NAMES[PLANS.PASS_BASIC];
    const showPassBasic = !!signupParameters?.showPassBasic;

    const planCards: SignupConfiguration['planCards'] = {
        [Audience.B2B]: [
            showPassBasic && {
                plan: PLANS.PASS_BASIC,
                subsection: (
                    <FeatureListPlanCardSubSection
                        description={c('pass_signup_2023: Info').t`Free forever`}
                        features={
                            <PlanCardFeatureList
                                {...planCardFeatureProps}
                                tooltip={true}
                                features={getPassB2BBasicSignupPlan(plansMap?.[PLANS.PASS_BASIC]).features}
                            />
                        }
                    />
                ),
                type: 'standard' as const,
                guarantee: false,
                addons: PASS_BASIC_DEFAULT_ADDONS,
            },
            {
                plan: PLANS.PASS_PRO,
                subsection: (
                    <FeatureListPlanCardSubSection
                        description={c('pass_signup_2023: Info')
                            .t`Essential protection and secure collaboration for unlimited users`}
                        features={
                            showPassBasic ? (
                                <EverythingFromFeatureList
                                    planTitle={passBasicTitle}
                                    features={
                                        getPassEssentialsSignupPlan(plansMap?.[PLANS.PASS_PRO], {
                                            afterPassBasic: true,
                                        }).features
                                    }
                                />
                            ) : (
                                <PlanCardFeatureList
                                    {...planCardFeatureProps}
                                    tooltip={true}
                                    features={getPassEssentialsSignupPlan(plansMap?.[PLANS.PASS_PRO]).features}
                                />
                            )
                        }
                    />
                ),
                type: 'standard' as const,
                guarantee: false,
            },
            {
                plan: PLANS.PASS_BUSINESS,
                subsection: (
                    <FeatureListPlanCardSubSection
                        description={c('pass_signup_2023: Info')
                            .t`Advanced protection that goes beyond industry standards`}
                        features={
                            <EverythingFromFeatureList
                                planTitle={planTitle}
                                features={getPassBusinessSignupPlan(plansMap?.[PLANS.PASS_PRO]).features}
                            />
                        }
                    />
                ),
                type: 'best' as const,
                guarantee: true,
            },
            {
                subsection: (
                    <LetsTalkSubSection
                        app="pass"
                        signupParameters={{ ...signupParameters, ...signupParametersOverrides }}
                        mode="text"
                    />
                ),
                type: 'standard' as const,
                guarantee: true,
                interactive: false as const,
            },
        ].filter(isTruthy),
        [Audience.B2C]: [
            !hideFreePlan && {
                plan: PLANS.FREE,
                subsection: <PlanCardFeatureList {...planCardFeatureProps} features={getFreePassFeatures()} />,
                type: 'standard' as const,
                guarantee: false,
            },
            {
                plan: PLANS.PASS,
                subsection: (
                    <PlanCardFeatureList
                        {...planCardFeatureProps}
                        features={getCustomPassFeatures()}
                        keyFeatures={getCustomPassKeyFeatures()}
                    />
                ),
                type: 'best' as const,
                guarantee: true,
            },
            showPassFamily && {
                plan: PLANS.PASS_FAMILY,
                subsection: (
                    <PlanCardFeatureList
                        {...planCardFeatureProps}
                        features={getCustomPassFamilyFeatures()}
                        keyFeatures={getCustomPassFamilyKeyFeatures()}
                    />
                ),
                type: 'standard' as const,
                guarantee: true,
            },
            {
                plan: PLANS.BUNDLE,
                subsection: (
                    <>
                        <div className="color-weak text-left text-sm mb-1">
                            {c('Plan description')
                                .t`All premium features from ${BRAND_NAME} ${MAIL_SHORT_APP_NAME}, ${PASS_SHORT_APP_NAME}, ${VPN_SHORT_APP_NAME}, ${DRIVE_SHORT_APP_NAME}, and ${CALENDAR_SHORT_APP_NAME}`}
                        </div>
                        <AppsLogos
                            fullWidth
                            apps={[
                                APPS.PROTONMAIL,
                                APPS.PROTONCALENDAR,
                                APPS.PROTONDRIVE,
                                APPS.PROTONVPN_SETTINGS,
                                APPS.PROTONPASS,
                                APPS.PROTONDOCS,
                            ]}
                        />
                    </>
                ),
                type: 'standard' as const,
                guarantee: true,
            },
        ].filter(isTruthy),
    };

    const benefits = (() => {
        if (isPaidPassVPNBundle) {
            const getBenefitItems = (items: [PlanCardFeatureDefinition, BenefitItem['icon']['component']][]) => {
                return items.map(([item, component]): BenefitItem => ({
                    ...item,
                    icon: { component },
                }));
            };
            return (
                <div>
                    <div className="text-lg text-semibold">{getBenefits(PASS_APP_NAME)}</div>
                    <Benefits
                        className="mt-5 mb-5"
                        features={getBenefitItems([
                            [getLoginsAndNotes(), IcNote],
                            [getDevicesAndAliases(), IcMobile],
                            [get2FAAuthenticator(true), IcKey],
                            [getVaultSharing(10), IcArrowUpFromSquare],
                        ])}
                    />
                    <div className="text-lg text-semibold">{getBenefits(VPN_APP_NAME)}</div>
                    <Benefits
                        className="mt-5 mb-5"
                        features={getBenefitItems([
                            [getVPNSpeed('highest'), IcChevronsRight],
                            [getProtectDevices(VPN_CONNECTIONS), IcBrandProtonVpn],
                            [getNetShield(true), IcShield],
                            [getAdvancedVPNCustomizations(true), IcArrowsSwitch],
                        ])}
                    />
                    <div>{getJoinString()}</div>
                </div>
            );
        }

        // The Pass B2B auto-trial (welcome gift) flow subscribes to Pass Professional on trial, but
        // the signup summary should still read like a Pass Basic signup for that flow.
        const benefitsPlanName = isPassB2BAutoTrial ? PLANS.PASS_BASIC : (plan?.Name as PLANS);
        const benefitItems = getPassBenefits({
            plan: benefitsPlanName,
            audience,
            isPaidPass: isPassB2BAutoTrial ? false : isPaidPass,
            hideIncludedProducts: Boolean(signupParameters?.hideIncludedProducts),
        });
        const benefitTitle = getPassBenefitsTitle(benefitsPlanName, audience);

        return (
            benefitItems && (
                <div>
                    <div className="text-lg text-semibold">{benefitTitle}</div>
                    <Benefits className="mt-5 mb-5" features={benefitItems} />
                    <div>{getJoinString(audience)}</div>
                </div>
            )
        );
    })();

    return {
        logo,
        title: {
            [SignupMode.Default]: <SignupHeaderV2>{audience === Audience.B2B ? b2bTitle : title}</SignupHeaderV2>,
            [SignupMode.Invite]:
                signupParameters?.invite?.type === 'provisioning' ? (
                    <SignupHeaderV2>{b2bTitle}</SignupHeaderV2>
                ) : (
                    <SignupHeaderV2 className="max-w-full">{inviteTitle}</SignupHeaderV2>
                ),
            [SignupMode.MailReferral]: <SignupHeaderV2>{title}</SignupHeaderV2>,
            [SignupMode.PassSimpleLogin]: <SignupHeaderV2>{simpleLoginTitle}</SignupHeaderV2>,
        }[mode],
        features,
        benefits,
        planCards,
        audience,
        audiences: [
            {
                value: Audience.B2C,
                locationDescriptor: { pathname: ACCOUNT_PATHS.PASS_SIGNUP },
                title: c('pass_signup_2023: title').t`For individuals`,
                defaultPlan: PLANS.PASS,
            },
            {
                value: Audience.B2B,
                locationDescriptor: { pathname: ACCOUNT_PATHS.PASS_SIGNUP_B2B },
                title: c('pass_signup_2023: title').t`For businesses`,
                // Same cardless trial as a bare visit to the B2B signup URL (see getPassB2BAutoTrialOverrides)
                ...(signupParameters?.isPassB2BAutoTrialFlagEnabled
                    ? {
                          defaultPlan: PASS_B2B_AUTO_TRIAL_PLAN,
                          defaultAddons: PASS_B2B_AUTO_TRIAL_ADDONS,
                          trial: true,
                      }
                    : { defaultPlan: PLANS.PASS_BUSINESS }),
            },
        ],
        signupTypes: [SignupType.External, SignupType.Proton],
        generateMnemonic: true,
        defaults: {
            plan: (() => {
                if (mode === SignupMode.Invite || mode === SignupMode.PassSimpleLogin) {
                    return PLANS.FREE;
                }
                if (audience === Audience.B2B) {
                    return PLANS.PASS_BUSINESS;
                }
                return PLANS.PASS;
            })(),
            cycle: CYCLE.YEARLY,
        },
        onboarding: {
            user: true,
            signup: true,
        },
        product: APPS.PROTONPASS,
        shortProductAppName: PASS_SHORT_APP_NAME,
        productAppName: PASS_APP_NAME,
        setupImg: <img src={setupAccount} alt="" />,
        preload: (
            <>
                <link rel="prefetch" href={setupAccount} as="image" />
                {audience === Audience.B2B && <link rel="prefetch" href={onboardingFamilyPlan} as="image" />}
                {getInfo(null, noop).preload}
            </>
        ),
        CustomStep,
        cycles: [CYCLE.MONTHLY, CYCLE.YEARLY],
        signupParametersOverrides,
    };
};
