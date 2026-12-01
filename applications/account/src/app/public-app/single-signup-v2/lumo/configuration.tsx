import { c } from 'ttag';

import LumoLogo from '@proton/components/components/logo/LumoLogo';
import {
    getAccessToAdvancedAI,
    getChatHistory,
    getDailyChats,
    getDataProtectionCompliance,
    getFavourites,
    getLumoApiAccess,
    getLumoFree2026Features,
    getLumoFree2026FeaturesIntro,
    getLumoTierFeatures,
    getLumoTierFeaturesIntro,
    getNeverUsedForTraining,
    getNoLogsPolicy,
    getUploadAndQuery,
    getWebSearchAccess,
    getZeroAccessEncryption,
} from '@proton/components/containers/payments/features/lumo';
import {
    PlanCardFeatureList,
    PlanCardFeaturesIntro,
} from '@proton/components/containers/payments/subscription/PlanCardFeatures';
import { IcAlias } from '@proton/icons/icons/IcAlias';
import { IcCheckmark } from '@proton/icons/icons/IcCheckmark';
import { IcEyeSlash } from '@proton/icons/icons/IcEyeSlash';
import { IcLock } from '@proton/icons/icons/IcLock';
import { IcMagnifier } from '@proton/icons/icons/IcMagnifier';
import { IcMapPin } from '@proton/icons/icons/IcMapPin';
import { ADDON_NAMES, CYCLE, PLANS } from '@proton/payments/core/constants';
import type { LumoTierPlan } from '@proton/payments/core/subscription/lumo-purchase-rules';
import { APPS, BRAND_NAME, LUMO_APP_NAME, LUMO_SHORT_APP_NAME } from '@proton/shared/lib/constants';
import { Audience } from '@proton/shared/lib/interfaces/Subscription';
import type { FreePlanDefault, PlansMap } from '@proton/shared/lib/payments/plan/interface';
import isTruthy from '@proton/utils/isTruthy';

import { ACCOUNT_PATHS } from '../../../accountPaths';
import { SignupType } from '../../signup/interfaces';
import type { BenefitItem } from '../Benefits';
import Benefits from '../Benefits';
import FeatureListPlanCardSubSection from '../FeatureListPlanCardSubSection';
import LetsTalkSubSection from '../LetsTalkSubsection';
import { planCardFeatureProps } from '../PlanCardSelector';
import SignupHeaderV2 from '../SignupHeaderV2';
import {
    getBenefits,
    getBuiltInEncryptionBenefit,
    getEncryptedFeature,
    getJoinString,
    getNoLogsFeature,
} from '../configuration/helper';
import CustomStep from '../defaultCustomStep/CustomStep';
import type { PlanParameters, SignupConfiguration } from '../interface';
import setupAccount from '../mail/account-setup.svg';
import { getCustomMailFeatures } from '../mail/configuration';

const getBuiltInEuropeFeature = () => ({
    id: 'built-in-europe',
    left: <IcMapPin size={6} className="color-primary" />,
    text: c('collider_2025: Feature').t`Built and based in Europe`,
});

const getNoLogsBenefit = (): BenefitItem => {
    return {
        id: 'no-logs',
        text: getNoLogsPolicy().text,
        icon: {
            component: IcEyeSlash,
        },
    };
};

const getNoModelTrainingBenefit = (): BenefitItem => {
    return {
        id: 'no-model-training',
        text: getNeverUsedForTraining().text,
        icon: {
            component: IcAlias,
        },
    };
};

const getOpenSourceBenefit = (): BenefitItem => {
    return {
        id: 'open-source',
        text: c('collider_2025: Info').t`Open source`,
        icon: {
            component: IcMagnifier,
        },
    };
};

const getLumoBenefits = (): BenefitItem[] => {
    return [getBuiltInEncryptionBenefit(), getNoLogsBenefit(), getNoModelTrainingBenefit(), getOpenSourceBenefit()];
};

const getFreeLumoFeatures = () => {
    return [
        getDailyChats('limited'),
        getWebSearchAccess(),
        getChatHistory('basic'),
        getFavourites('limited'),
        getUploadAndQuery('small'),
    ];
};

const getLumoPlusFeatures = () => {
    return [
        getDailyChats('unlimited'),
        getWebSearchAccess(),
        getChatHistory('full'),
        getFavourites('unlimited'),
        getUploadAndQuery('large'),
        getAccessToAdvancedAI(true),
    ];
};

const getLumoBusinessBenefits = (): BenefitItem[] => {
    return [
        {
            id: 'zero-access-encryption',
            text: getZeroAccessEncryption().text,
            icon: {
                component: IcLock,
            },
        },
        {
            id: 'unlimited-chats',
            text: getDailyChats('unlimited').text,
            icon: {
                component: IcCheckmark,
            },
        },
        {
            id: 'web-search-access',
            text: getWebSearchAccess().text,
            icon: {
                component: IcCheckmark,
            },
        },
        {
            id: 'full-chat-history',
            text: getChatHistory('full').text,
            icon: {
                component: IcCheckmark,
            },
        },
        {
            id: 'file-analysis',
            text: getUploadAndQuery('large').text,
            icon: {
                component: IcCheckmark,
            },
        },
        {
            id: 'advanced-models',
            text: getAccessToAdvancedAI(true).text,
            icon: {
                component: IcCheckmark,
            },
        },
        {
            id: 'never-used-for-training',
            text: getNeverUsedForTraining().text,
            icon: {
                component: IcCheckmark,
            },
        },
        {
            id: 'data-protection-compliance',
            text: getDataProtectionCompliance().text,
            icon: {
                component: IcCheckmark,
            },
        },
    ];
};

const getLumoBusinessFeatures = (isLumoPlans2026Enabled: boolean) => {
    const features = getLumoBusinessBenefits().map(({ id, text }) => ({
        id,
        text,
        included: true,
    }));

    return isLumoPlans2026Enabled ? [...features, getLumoApiAccess(PLANS.LUMO_BUSINESS)] : features;
};

const LumoTierFeaturesIntro = ({ text }: { text: string }) => {
    return <PlanCardFeaturesIntro text={text} className="text-sm color-weak" iconSize={4} iconClassName="mr-1" />;
};

const getLumoTierPlanCard = (plan: LumoTierPlan, type: 'standard' | 'best') => {
    return {
        plan,
        subsection: (
            <>
                <LumoTierFeaturesIntro text={getLumoTierFeaturesIntro(plan)} />
                <PlanCardFeatureList {...planCardFeatureProps} features={getLumoTierFeatures(plan)} />
            </>
        ),
        type,
        guarantee: true,
    };
};

const getB2CPlanCards = (isLumoPlans2026Enabled: boolean) => {
    const freePlanCard = {
        plan: PLANS.FREE,
        subsection: isLumoPlans2026Enabled ? (
            <>
                <LumoTierFeaturesIntro text={getLumoFree2026FeaturesIntro()} />
                <PlanCardFeatureList {...planCardFeatureProps} features={getLumoFree2026Features()} />
            </>
        ) : (
            <PlanCardFeatureList {...planCardFeatureProps} features={getFreeLumoFeatures()} />
        ),
        type: 'standard' as const,
        guarantee: false,
    };

    if (isLumoPlans2026Enabled) {
        return [
            freePlanCard,
            getLumoTierPlanCard(PLANS.LUMO_BASIC, 'standard'),
            getLumoTierPlanCard(PLANS.LUMO, 'best'),
            getLumoTierPlanCard(PLANS.LUMO_ULTRA, 'standard'),
        ];
    }

    return [
        freePlanCard,
        {
            plan: PLANS.LUMO,
            subsection: <PlanCardFeatureList {...planCardFeatureProps} features={getLumoPlusFeatures()} />,
            type: 'best' as const,
            guarantee: true,
        },
    ];
};

export const getLumoConfiguration = ({
    defaultPlan,
    plansMap,
    freePlan,
    audience,
    planParameters,
    isNewB2BPlanEnabled,
    isLumoPlans2026Enabled,
    signupParameters,
}: {
    defaultPlan?: string;
    plansMap?: PlansMap;
    freePlan: FreePlanDefault;
    audience: Audience.B2B | Audience.B2C;
    planParameters: PlanParameters | undefined;
    isNewB2BPlanEnabled: boolean;
    isLumoPlans2026Enabled: boolean;
    signupParameters?: { trial?: boolean };
}): SignupConfiguration => {
    const logo = <LumoLogo variant="wordmark-only" />;

    const appName = LUMO_APP_NAME;

    const title = (
        <SignupHeaderV2>
            {audience === Audience.B2B
                ? c('collider_2025: Info').t`AI assistant that respects business confidentiality`
                : c('collider_2025: Info').t`AI assistant that respects your privacy`}
        </SignupHeaderV2>
    );

    const features = [getNoLogsFeature(), getEncryptedFeature({ e2ee: false }), getBuiltInEuropeFeature()];

    const planCards: SignupConfiguration['planCards'] = {
        [Audience.B2B]: [
            {
                plan: PLANS.LUMO_BUSINESS,
                subsection: (
                    <PlanCardFeatureList
                        {...planCardFeatureProps}
                        features={getLumoBusinessFeatures(isLumoPlans2026Enabled)}
                    />
                ),
                type: 'standard' as const,
                guarantee: true,
            },
            isNewB2BPlanEnabled
                ? {
                      plan: PLANS.BUNDLE_BIZ_2025,
                      subsection: (
                          <FeatureListPlanCardSubSection
                              description={c('lumo_signup_2025: Info')
                                  .t`Protect your entire business. Get ${LUMO_SHORT_APP_NAME} Professional with all ${BRAND_NAME} for Business apps and premium features.`}
                              features={
                                  <PlanCardFeatureList
                                      {...planCardFeatureProps}
                                      features={getCustomMailFeatures(plansMap?.[PLANS.BUNDLE_BIZ_2025], freePlan)}
                                  />
                              }
                          />
                      ),
                      type: 'best' as const,
                      guarantee: true,
                  }
                : {
                      plan: PLANS.BUNDLE_PRO_2024,
                      addons: { [ADDON_NAMES.LUMO_BUNDLE_PRO_2024]: 1 },
                      subsection: (
                          <FeatureListPlanCardSubSection
                              description={c('lumo_signup_2025: Info')
                                  .t`Protect your entire business. Get ${LUMO_SHORT_APP_NAME} Professional with all ${BRAND_NAME} for Business apps and premium features.`}
                              features={
                                  <PlanCardFeatureList
                                      {...planCardFeatureProps}
                                      features={getCustomMailFeatures(plansMap?.[PLANS.BUNDLE_PRO_2024], freePlan)}
                                  />
                              }
                          />
                      ),
                      type: 'best' as const,
                      guarantee: true,
                  },
            {
                subsection: <LetsTalkSubSection app="lumo" signupParameters={signupParameters} mode="logos" />,
                type: 'standard' as const,
                guarantee: true,
                interactive: false,
            },
        ],
        [Audience.B2C]: getB2CPlanCards(isLumoPlans2026Enabled),
    };

    const benefits = (() => {
        const benefitItems =
            planParameters?.defined && audience === Audience.B2B ? getLumoBusinessBenefits() : getLumoBenefits();

        return (
            benefitItems && (
                <div>
                    <div className="text-lg text-semibold">{getBenefits(appName)}</div>
                    <Benefits className="mt-5 mb-5" features={benefitItems} />
                    <div>{getJoinString(audience)}</div>
                </div>
            )
        );
    })();

    return {
        logo,
        title,
        features,
        benefits,
        planCards,
        audience,
        audiences: [
            {
                value: Audience.B2C,
                locationDescriptor: {
                    pathname: ACCOUNT_PATHS.LUMO_SIGNUP,
                },
                title: c('lumo_signup_2025: title').t`For individuals`,
                defaultPlan: PLANS.LUMO,
            },
            {
                value: Audience.B2B,
                locationDescriptor: {
                    pathname: ACCOUNT_PATHS.LUMO_SIGNUP_B2B,
                },
                title: c('lumo_signup_2025: title').t`For businesses`,
                defaultPlan: PLANS.BUNDLE_PRO_2024,
            },
        ].filter(isTruthy),
        signupTypes: [SignupType.External, SignupType.Proton],
        generateMnemonic: true,
        defaults: (() => {
            const plans = {
                [Audience.B2C]: planCards[Audience.B2C].map((it) => it.plan).filter(isTruthy),
                [Audience.B2B]: planCards[Audience.B2B].map((it) => it.plan).filter(isTruthy),
            }[audience];

            if (defaultPlan && plans.includes(defaultPlan as PLANS)) {
                return {
                    plan: defaultPlan as PLANS,
                    cycle: CYCLE.YEARLY,
                };
            }

            if (audience === Audience.B2B) {
                return isNewB2BPlanEnabled
                    ? {
                          plan: PLANS.BUNDLE_BIZ_2025,
                          cycle: CYCLE.YEARLY,
                      }
                    : {
                          plan: PLANS.BUNDLE_PRO_2024,
                          addons: { [ADDON_NAMES.LUMO_BUNDLE_PRO_2024]: 1 },
                          cycle: CYCLE.YEARLY,
                      };
            }

            return {
                plan: PLANS.LUMO,
                cycle: CYCLE.YEARLY,
            };
        })(),
        onboarding: {
            user: false,
            signup: true,
        },
        product: APPS.PROTONLUMO,
        shortProductAppName: LUMO_SHORT_APP_NAME,
        productAppName: LUMO_APP_NAME,
        setupImg: <img src={setupAccount} alt="" />,
        preload: (
            <>
                <link rel="prefetch" href={setupAccount} as="image" />
            </>
        ),
        CustomStep,
        cycles: [CYCLE.MONTHLY, CYCLE.YEARLY],
    };
};
