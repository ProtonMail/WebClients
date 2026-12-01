import { c } from 'ttag';

import MeetLogo from '@proton/components/components/logo/MeetLogo';
import { getCalendarAppointmentSchedulingText } from '@proton/components/containers/payments/features/calendar';
import type { PlanCardFeatureDefinition } from '@proton/components/containers/payments/features/interface';
import { getPrivateAIChatFeature } from '@proton/components/containers/payments/features/lumo';
import {
    getDataRetentionPoliciesFeature,
    getNDomainsFeatureText,
} from '@proton/components/containers/payments/features/mail';
import {
    FREE_MAX_ACTIVE_MEETINGS,
    FREE_MAX_PARTICIPANTS,
    PAID_MAX_PARTICIPANTS,
    PAID_PREMIUM_MAX_PARTICIPANTS,
    getMaxMeetingsPerDayText,
    getMaxMeetingsText,
    getMaxParticipantsText,
    getMeetAppsText,
    getMeetBuiltInChatText,
    getMeetMeetingRecordingText,
    getMeetScreenSharingText,
    getMeetingMaxLengthText,
    getVideoMeetingsFeature,
} from '@proton/components/containers/payments/features/meet';
import { getVPNWithNetShieldFeature } from '@proton/components/containers/payments/features/vpn';
import { PlanCardFeatureList } from '@proton/components/containers/payments/subscription/PlanCardFeatures';
import { IcAlias } from '@proton/icons/icons/IcAlias';
import { IcEyeSlash } from '@proton/icons/icons/IcEyeSlash';
import { IcMagnifier } from '@proton/icons/icons/IcMagnifier';
import { CYCLE, PLANS } from '@proton/payments/core/constants';
import { APPS, MEET_APP_NAME, MEET_SHORT_APP_NAME } from '@proton/shared/lib/constants';
import humanSize from '@proton/shared/lib/helpers/humanSize';
import { everythingInPlanOrAppNamePlusText } from '@proton/shared/lib/i18n/ttag';
import { Audience } from '@proton/shared/lib/interfaces/Subscription';
import type { Plan, PlansMap } from '@proton/shared/lib/payments/plan/interface';
import clsx from '@proton/utils/clsx';
import isTruthy from '@proton/utils/isTruthy';

import { ACCOUNT_PATHS } from '../../../accountPaths';
import { SignupType } from '../../signup/interfaces';
import type { BenefitItem } from '../Benefits';
import Benefits from '../Benefits';
import { planCardFeatureProps } from '../PlanCardSelector';
import SignupHeaderV2 from '../SignupHeaderV2';
import { getBenefits, getBuiltInEncryptionBenefit, getGenericFeatures, getJoinString } from '../configuration/helper';
import CustomStep from '../defaultCustomStep/CustomStep';
import type { SignupConfiguration } from '../interface';
import setupAccount from '../mail/account-setup.svg';

const getNoLogsBenefit = (): BenefitItem => {
    return {
        id: 'no-logs',
        text: c('meet_2025: Info').t`Strict no-logs policy`,
        icon: {
            component: IcEyeSlash,
        },
    };
};

const neverUsedForTrainingText = () => {
    return c('meet_2025: Info').t`Data never used for AI training`;
};

const getNoModelTrainingBenefit = (): BenefitItem => {
    return {
        id: 'no-model-training',
        text: neverUsedForTrainingText(),
        icon: {
            component: IcAlias,
        },
    };
};

const getOpenSourceBenefit = (): BenefitItem => {
    return {
        id: 'open-source',
        text: c('meet_2025: Info').t`Open source`,
        icon: {
            component: IcMagnifier,
        },
    };
};

const getMeetBenefits = (): BenefitItem[] => {
    return [getBuiltInEncryptionBenefit(), getNoLogsBenefit(), getNoModelTrainingBenefit(), getOpenSourceBenefit()];
};

const getStorageFeature = (bytes: number): PlanCardFeatureDefinition => {
    const size = humanSize({ bytes, fraction: 0, unitOptions: { max: 'TB' } });

    return {
        id: 'storage',
        text: c('new_plans: feature').jt`${size} storage`,
        tooltip: c('wallet_signup_2024: Info').t`Encrypted email and file storage`,
        included: true,
    };
};

const getSecureCalendarFeature = (): PlanCardFeatureDefinition => {
    return {
        id: 'secure-calendar',
        text: c('meet_2025: Info').t`Secure calendar`,
        included: true,
    };
};

const getCloudStorageAndFileSharingFeature = (): PlanCardFeatureDefinition => {
    return {
        id: 'cloud-storage-and-file-sharing',
        text: c('meet_2025: Info').t`Cloud storage and file sharing`,
        included: true,
    };
};

const getDocumentAndSpreadsheetEditorFeature = (): PlanCardFeatureDefinition => {
    return {
        id: 'document-and-spreadsheet-editor',
        text: c('meet_2025: Info').t`Document & spreadsheet editor`,
        included: true,
    };
};

const getPasswordManagerWithTeamVaultsFeature = (): PlanCardFeatureDefinition => {
    return {
        id: 'password-manager-with-team-vaults',
        text: c('meet_2025: Info').t`Password manager with team vaults`,
        included: true,
    };
};

const getEmailWritingAssistantFeature = (): PlanCardFeatureDefinition => {
    return {
        id: 'email-writing-assistant',
        text: c('meet_2025: Info').t`Email writing assistant`,
        included: true,
    };
};

const getFreeMeetFeatures = () => {
    return [
        {
            id: 'meeting-max-length',
            text: getMeetingMaxLengthText('free'),
            included: true,
        },
        {
            id: 'max-participants',
            text: getMaxParticipantsText(FREE_MAX_PARTICIPANTS),
            included: true,
        },
        {
            id: 'max-active-meetings',
            text: getMaxMeetingsText(FREE_MAX_ACTIVE_MEETINGS),
            included: true,
        },
        {
            id: 'meet-apps',
            text: getMeetAppsText(),
            included: true,
        },
        {
            id: 'screen-sharing',
            text: getMeetScreenSharingText(),
            included: true,
        },
        {
            id: 'built-in-chat',
            text: getMeetBuiltInChatText(),
            included: true,
        },
    ];
};

const getMeetBusinessFeatures = (): PlanCardFeatureDefinition[] => {
    return [
        { id: 'meeting-max-length', text: getMeetingMaxLengthText('paid'), included: true },
        { id: 'max-participants', text: getMaxParticipantsText(PAID_MAX_PARTICIPANTS), included: true },
        { id: 'max-meetings-per-day', text: getMaxMeetingsPerDayText('unlimited'), included: true },
        { id: 'meet-apps', text: getMeetAppsText(), included: true },
        { id: 'screen-sharing', text: getMeetScreenSharingText(), included: true },
        { id: 'built-in-chat', text: getMeetBuiltInChatText(), included: true },
        { id: 'calendar-appointment-scheduling', text: getCalendarAppointmentSchedulingText(25), included: true },
        { id: 'meeting-recording', text: getMeetMeetingRecordingText(), included: true },
    ];
};

const getMeetBundleProFeatures = (plan?: Plan) => {
    if (!plan) {
        return [];
    }
    return [
        getStorageFeature(plan.MaxSpace),
        {
            id: 'n-domains',
            text: getNDomainsFeatureText(plan.MaxDomains),
            included: true,
        },
        getSecureCalendarFeature(),
        getCloudStorageAndFileSharingFeature(),
        getDocumentAndSpreadsheetEditorFeature(),
        getVPNWithNetShieldFeature(),
        getPasswordManagerWithTeamVaultsFeature(),
    ];
};

const getMeetBundleBizFeatures = (plan?: Plan) => {
    if (!plan) {
        return [];
    }
    return [
        getStorageFeature(plan.MaxSpace),
        {
            id: 'n-domains',
            text: getNDomainsFeatureText(plan.MaxDomains),
            included: true,
        },
        getVideoMeetingsFeature(PAID_PREMIUM_MAX_PARTICIPANTS),
        getPrivateAIChatFeature(),
        getEmailWritingAssistantFeature(),
        getDataRetentionPoliciesFeature(true),
    ];
};

export const getMeetConfiguration = ({
    defaultPlan,
    plansMap,
    isLargeViewport,
    isNewB2BPlanEnabled,
}: {
    defaultPlan?: string;
    plansMap?: PlansMap;
    isLargeViewport: boolean;
    isNewB2BPlanEnabled: boolean;
}): SignupConfiguration => {
    const logo = <MeetLogo variant="wordmark-only" />;
    const appName = MEET_APP_NAME;

    const title = (
        <SignupHeaderV2>{c('meet_2025: Info').t`Private video calls for the conversations that matter`}</SignupHeaderV2>
    );

    const features = getGenericFeatures(isLargeViewport, Audience.B2B);
    const meetProPlan = plansMap?.[PLANS.MEET_BUSINESS];
    const bundleProPlan = plansMap?.[PLANS.BUNDLE_PRO_2024];
    const bundleBizPlan = plansMap?.[PLANS.BUNDLE_BIZ_2025];

    const CustomizeFeatureSubSection = ({
        title,
        description,
        features,
    }: {
        title?: string;
        description?: string;
        features: PlanCardFeatureDefinition[];
    }) => (
        <div>
            <div className={clsx(planCardFeatureProps.className, planCardFeatureProps.itemClassName, 'text-left')}>
                {description ?? everythingInPlanOrAppNamePlusText(title ?? '')}
            </div>
            <PlanCardFeatureList {...planCardFeatureProps} features={features} />
        </div>
    );
    const planCards: SignupConfiguration['planCards'] = {
        [Audience.B2B]: [
            {
                plan: PLANS.MEET_BUSINESS,
                subsection: (
                    <CustomizeFeatureSubSection
                        description={c('meet_2025: Info').t`Includes these features:`}
                        features={getMeetBusinessFeatures()}
                    />
                ),
                type: 'standard' as const,
                guarantee: true,
            },
            {
                plan: PLANS.BUNDLE_PRO_2024,
                subsection: (
                    <CustomizeFeatureSubSection
                        title={meetProPlan?.Title}
                        features={getMeetBundleProFeatures(bundleProPlan)}
                    />
                ),
                type: 'best' as const,
                guarantee: true,
                defaultPlan: PLANS.BUNDLE_PRO_2024,
            },
            isNewB2BPlanEnabled && {
                plan: PLANS.BUNDLE_BIZ_2025,
                subsection: (
                    <CustomizeFeatureSubSection
                        title={bundleProPlan?.Title}
                        features={getMeetBundleBizFeatures(bundleBizPlan)}
                    />
                ),
                type: 'standard' as const,
                guarantee: true,
            },
        ].filter(isTruthy),
        [Audience.B2C]: [
            {
                plan: PLANS.FREE,
                subsection: <PlanCardFeatureList {...planCardFeatureProps} features={getFreeMeetFeatures()} />,
                type: 'standard' as const,
                guarantee: false,
            },
        ].filter(isTruthy),
    };

    const benefits = (() => {
        const benefitItems = getMeetBenefits();

        return (
            benefitItems && (
                <div>
                    <div className="text-lg text-semibold">{getBenefits(appName)}</div>
                    <Benefits className="mt-5 mb-5" features={benefitItems} />
                    <div>{getJoinString(Audience.B2B)}</div>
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
        audience: Audience.B2B,
        audiences: [
            {
                value: Audience.B2B,
                locationDescriptor: {
                    pathname: ACCOUNT_PATHS.MEET_SIGNUP_B2B,
                },
                title: c('meet_signup_2025: title').t`For businesses`,
                defaultPlan: PLANS.BUNDLE_PRO_2024,
            },
        ].filter(isTruthy),
        signupTypes: [SignupType.External, SignupType.Proton],
        generateMnemonic: true,
        defaults: (() => {
            const plans = planCards[Audience.B2B].map((it) => it.plan).filter(isTruthy);

            if (defaultPlan && plans.includes(defaultPlan as PLANS)) {
                return {
                    plan: defaultPlan as PLANS,
                    cycle: CYCLE.YEARLY,
                };
            }

            return {
                plan: PLANS.BUNDLE_PRO_2024,
                cycle: CYCLE.YEARLY,
            };
        })(),
        onboarding: {
            user: false,
            signup: true,
        },
        product: APPS.PROTONMEET,
        shortProductAppName: MEET_SHORT_APP_NAME,
        productAppName: MEET_APP_NAME,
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
