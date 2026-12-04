import { useMemo } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { Loader } from '@proton/atoms/Loader/Loader';
import type { ModalProps } from '@proton/components/components/modalTwo/Modal';
import ModalTwo from '@proton/components/components/modalTwo/Modal';
import ModalTwoContent from '@proton/components/components/modalTwo/ModalContent';
import ModalTwoHeader from '@proton/components/components/modalTwo/ModalHeader';
import { getLumoTierFeatures } from '@proton/payments-hooks/features/lumo';
import { useSubscriptionModal } from '@proton/payments-hooks/subscription/subscriptionModalContext';
import { CYCLE, PLANS, PLAN_NAMES } from '@proton/payments/core/constants';
import type { LumoTierPlan } from '@proton/payments/core/subscription/lumo-purchase-rules';
import { SUBSCRIPTION_STEPS } from '@proton/payments/core/subscription/subscription-modal-constants';
import { LUMO_UPSELL_PATHS } from '@proton/shared/lib/constants';
import lumoCatIdea from '@proton/styles/assets/img/lumo/lumo-cat-idea.svg';

import { LUMO_UPGRADE_TRIGGER_CLASS } from '../../constants';
import type { LimitFeature, UpsellFeature } from '../../features/plan/lumoLimitUpsell';
import {
    getIncludedFeatureUpsellCopy,
    getLimitUpsellCopy,
    getLimitUpsellFeatureIds,
    getLimitUpsellMove,
    getPlanLimit,
    isIncludedFeature,
} from '../../features/plan/lumoLimitUpsell';
import { useLumoEntitlementCatalog } from '../../features/plan/useLumoEntitlementCatalog';
import { useLumoLimits } from '../../features/plan/useLumoLimits';
import { useLumoPlan } from '../../providers/LumoPlanProvider';
import { openLumoUpsellModal } from '../../upsells/providers/LumoUpsellModalProvider';
import { sendSubscriptionModalSubscribedEvent } from '../../util/telemetry';
import { useNativeComposerVisibilityApi } from '../Composer/hooks/useNativeComposerVisibilityApi';
import { type IconName, LumoIcon } from '../LumoIcon/LumoIcon';

const SEE_ALL_PLANS_PATHS: Record<UpsellFeature, LUMO_UPSELL_PATHS> = {
    projects: LUMO_UPSELL_PATHS.PROJECT_LIMIT,
    skills: LUMO_UPSELL_PATHS.SKILL_LIMIT,
    'skill-sets': LUMO_UPSELL_PATHS.SKILL_LIMIT,
    schedules: LUMO_UPSELL_PATHS.SCHEDULE_LIMIT,
};

/** Figma: calendar-clock for schedules, folder for skills and projects. */
const LIMIT_ROW_ICONS: Record<UpsellFeature, IconName> = {
    projects: 'Folder',
    skills: 'Folder',
    'skill-sets': 'Folder',
    schedules: 'CalendarClock',
};

/** Figma icon per plan card feature. */
const FEATURE_ICONS: Record<string, IconName> = {
    'lumo-more-usage': 'Zap',
    'lumo-twice-basic-usage': 'Zap',
    'lumo-five-times-plus-usage': 'Zap',
    'lumo-extended-image-generation': 'Image',
    'lumo-maximum-image-generation': 'Image',
    'lumo-api-access': 'KeyRound',
};

const CURRENT_LIMIT_KEYS: Record<LimitFeature, 'maxProjects' | 'maxActiveSkills' | 'maxSchedules'> = {
    projects: 'maxProjects',
    skills: 'maxActiveSkills',
    schedules: 'maxSchedules',
} as const;

/** The plan card features the popup lists after its limit row, by id. */
const getPlanFeatures = (ids: string[]): { text: string; icon: IconName }[] => {
    const plans: LumoTierPlan[] = [PLANS.LUMO_BASIC, PLANS.LUMO, PLANS.LUMO_ULTRA];
    const all = plans.flatMap((plan) => {
        return getLumoTierFeatures(plan);
    });
    return ids.flatMap((id) => {
        const feature = all.find((candidate) => {
            return candidate.id === id;
        });
        return feature ? [{ text: feature.text, icon: FEATURE_ICONS[id] ?? 'Check' }] : [];
    });
};

interface Props extends ModalProps {
    feature: UpsellFeature;
    plan: LumoTierPlan;
}

/**
 * The limit popup with `LumoPlans2026` on, for users who can buy a plan (Figma `Lumo-Product-UI` node 3433:36465), for
 * both counted limits and features the user's plan doesn't include (skill sets):
 * "Upgrade to <plan>" opens checkout, "See all plans" the Lumo plans modal.
 */
export const LumoLimitUpsellModal = ({ feature, plan, ...modalProps }: Props) => {
    const [openSubscriptionModal, loadingSubscriptionModal] = useSubscriptionModal();
    const { lumoTier } = useLumoPlan();
    const { limits } = useLumoLimits();
    const isIncluded = isIncludedFeature(feature);
    const { entitlementCatalog, isLoading: isCatalogLoading } = useLumoEntitlementCatalog(!isIncluded);
    useNativeComposerVisibilityApi({ hideComposer: Boolean(modalProps.open) });

    const move = getLimitUpsellMove(lumoTier, plan);
    const copy = isIncludedFeature(feature)
        ? getIncludedFeatureUpsellCopy(feature, move)
        : getLimitUpsellCopy({
              feature,
              move,
              currentLimit: limits[CURRENT_LIMIT_KEYS[feature]],
              nextLimit: getPlanLimit(entitlementCatalog, plan, feature),
          });
    const features = useMemo(() => {
        return [
            { text: copy.limitRow, icon: LIMIT_ROW_ICONS[feature] },
            ...getPlanFeatures(getLimitUpsellFeatureIds(move)),
        ];
    }, [copy.limitRow, feature, move]);

    const handleUpgrade = () => {
        void openSubscriptionModal({
            step: SUBSCRIPTION_STEPS.CHECKOUT,
            disablePlanSelection: true,
            maximumCycle: CYCLE.YEARLY,
            plan,
            onSubscribed: () => {
                modalProps.onClose?.();
                sendSubscriptionModalSubscribedEvent();
            },
        });
    };

    const handleSeeAllPlans = () => {
        modalProps.onClose?.();
        openLumoUpsellModal(SEE_ALL_PLANS_PATHS[feature]);
    };

    if (isCatalogLoading) {
        return <Loader />;
    }

    return (
        <ModalTwo {...modalProps}>
            <ModalTwoHeader />
            <ModalTwoContent className="mb-6">
                <div className="flex flex-column flex-nowrap items-center gap-2.5 text-center">
                    <img
                        src={lumoCatIdea}
                        alt={
                            // translator: Accessible description of an upgrade illustration. ${PLAN_NAMES[plan]} is the plan sold, e.g. "Lumo Plus".
                            c('collider_2025:Alt text').t`Get ${PLAN_NAMES[plan]}`
                        }
                        width={140}
                        height={132}
                    />
                    <h2 className="m-0 lumo-headline-small lumo-color-glyph">{copy.title}</h2>
                    <p className="m-0 lumo-body-large lumo-color-glyph-mid">{copy.description}</p>
                    <ul className="unstyled m-0 mt-1.5 w-full flex flex-column flex-nowrap gap-3 px-5 py-4 text-left">
                        {features.map(({ text, icon }) => {
                            return (
                                <li className="flex flex-nowrap items-center gap-2.5" key={text}>
                                    <LumoIcon
                                        aria-hidden
                                        className="shrink-0 lumo-color-glyph-brand-text"
                                        name={icon}
                                        size={18}
                                    />
                                    <span className="lumo-body-large lumo-color-glyph">{text}</span>
                                </li>
                            );
                        })}
                    </ul>
                    <Button
                        color="norm"
                        fullWidth
                        loading={loadingSubscriptionModal}
                        onClick={handleUpgrade}
                        className={LUMO_UPGRADE_TRIGGER_CLASS}
                    >
                        {copy.upgradeAction}
                    </Button>
                    <Button shape="ghost" color="weak" fullWidth onClick={handleSeeAllPlans}>
                        {c('collider_2025:Action').t`See all plans`}
                    </Button>
                </div>
            </ModalTwoContent>
        </ModalTwo>
    );
};
