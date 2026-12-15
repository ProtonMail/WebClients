import { getHasPlusPlan, getPlanFromPlanIDs, getPlanNameFromIDs } from '@proton/shared/lib/payments/plan/helpers';
import type { PlansMap } from '@proton/shared/lib/payments/plan/interface';
import { hasVisionary } from '@proton/shared/lib/payments/subscription/helpers/plan-matching';
import isTruthy from '@proton/utils/isTruthy';

import { type ADDON_NAMES, ADDON_PREFIXES, PLANS } from '../constants';
import type { PlanIDs } from '../interface';
import { getSupportedAddons, hasAddonFromPlanIDs, isAddonType } from '../plan/addons';
import { clearPlanIDs, getMeetSeatsForPlan } from '../planIDs';
import { getPlan } from './helpers';
import { isManagedExternally } from './helpers/external-management';
import { getPlanIDs } from './helpers/plan-ids';
import type { Subscription } from './interface';
import { shouldReplaceB2CLumoPlanWithAddon } from './lumo-purchase-rules';
import type { MultiSubscriptionContext } from './multi-subscription-context';
import { getChangedSubscriptionTerm } from './purchase-eligibility';
import { SelectedPlan } from './selected-plan';

const isLumoPlanReplacedByAddon = (
    newPlanName: PLANS | ADDON_NAMES | undefined,
    multiSubscriptionContext: MultiSubscriptionContext
): boolean => {
    if (!multiSubscriptionContext.lumoMultiSubscriptions) {
        return newPlanName === PLANS.LUMO;
    }

    return shouldReplaceB2CLumoPlanWithAddon(multiSubscriptionContext, newPlanName);
};

function isForbiddenLumoPlus({
    changedSubscription,
    newPlanName,
    plansMap,
    multiSubscriptionContext,
}: {
    changedSubscription: Subscription | undefined;
    newPlanName: PLANS | ADDON_NAMES | undefined;
    plansMap: PlansMap;
    multiSubscriptionContext: MultiSubscriptionContext;
}) {
    if (!changedSubscription || !isLumoPlanReplacedByAddon(newPlanName, multiSubscriptionContext)) {
        return false;
    }
    const currentPlanIDs = getPlanIDs(changedSubscription);
    // If the current plan is legacy VPN, we delete it and move to vpn 2024 since it has the lumo addon.
    if (currentPlanIDs[PLANS.VPN]) {
        delete currentPlanIDs[PLANS.VPN];
        currentPlanIDs[PLANS.VPN2024] = 1;
    }
    const currentPlanSupportedAddons = getSupportedAddons(currentPlanIDs);

    const currentPlanKey = getPlanNameFromIDs(currentPlanIDs);
    const currentPlan = currentPlanKey ? plansMap[currentPlanKey] : undefined;
    const lumoAddonForCurrentPlan = (Object.keys(currentPlanSupportedAddons) as ADDON_NAMES[]).find((key) =>
        isAddonType(key, ADDON_PREFIXES.LUMO)
    );
    const lumoAddon = lumoAddonForCurrentPlan ? plansMap[lumoAddonForCurrentPlan as keyof typeof plansMap] : undefined;
    if (currentPlan && lumoAddon) {
        const newPlanIDs = {
            ...currentPlanIDs,
            [lumoAddon.Name]: currentPlanIDs[lumoAddon.Name] || 1, // Keep current addons or add at least one.
        };
        const currentPlanSelected = SelectedPlan.createNormalized(
            newPlanIDs,
            plansMap,
            changedSubscription.Cycle,
            changedSubscription.Currency
        );

        return {
            planName: currentPlanSelected.getPlanName(),
            planIDs: currentPlanSelected.planIDs,
        };
    }
    return false;
}

function isForbiddenMeetPlus({
    changedSubscription,
    newPlanName,
    newPlanIDs,
    plansMap,
}: {
    changedSubscription: Subscription | undefined;
    newPlanName: PLANS | ADDON_NAMES | undefined;
    newPlanIDs?: PlanIDs;
    plansMap: PlansMap;
}) {
    if (!changedSubscription) {
        return false;
    }

    // Case 1: user picks Meet plan → stay on current plan and add the meet addon
    if (newPlanName === PLANS.MEET) {
        const currentPlanIDs = getPlanIDs(changedSubscription);
        // If the current plan is legacy VPN, we delete it and move to vpn 2024 since it has the meet addon.
        if (currentPlanIDs[PLANS.VPN]) {
            delete currentPlanIDs[PLANS.VPN];
            currentPlanIDs[PLANS.VPN2024] = 1;
        }
        const currentPlanSupportedAddons = getSupportedAddons(currentPlanIDs);
        const currentPlanKey = getPlanNameFromIDs(currentPlanIDs);
        const currentPlan = currentPlanKey ? plansMap[currentPlanKey] : undefined;
        const meetAddonForCurrentPlan = (Object.keys(currentPlanSupportedAddons) as ADDON_NAMES[]).find((key) =>
            isAddonType(key, ADDON_PREFIXES.MEET)
        );
        const meetAddon = meetAddonForCurrentPlan
            ? plansMap[meetAddonForCurrentPlan as keyof typeof plansMap]
            : undefined;
        if (currentPlan && meetAddon) {
            const changedSubscriptionPlan = SelectedPlan.createNormalized(
                currentPlanIDs,
                plansMap,
                changedSubscription.Cycle,
                changedSubscription.Currency
            );
            const updatedPlanIDs = {
                ...currentPlanIDs,
                [meetAddon.Name]: getMeetSeatsForPlan(changedSubscriptionPlan, currentPlanIDs[meetAddon.Name] || 1),
            };
            const currentPlanSelected = SelectedPlan.createNormalized(
                updatedPlanIDs,
                plansMap,
                changedSubscription.Cycle,
                changedSubscription.Currency
            );
            return {
                planName: currentPlanSelected.getPlanName(),
                planIDs: currentPlanSelected.planIDs,
            };
        }
        return false;
    }

    // Case 2: current plan is Meet → switch to the new plus plan and add the meet addon.
    // Skip if mobile (multi-subs path) or if the meet addon is already present in newPlanIDs.
    if (
        newPlanIDs &&
        !isManagedExternally(changedSubscription) &&
        !hasAddonFromPlanIDs(ADDON_PREFIXES.MEET, clearPlanIDs(newPlanIDs))
    ) {
        const currentPlanIDs = getPlanIDs(changedSubscription);
        const currentPlanName = getPlanNameFromIDs(currentPlanIDs);
        if (currentPlanName === PLANS.MEET && getHasPlusPlan(newPlanName)) {
            const newPlanSupportedAddons = getSupportedAddons(newPlanIDs);
            const meetAddonForNewPlan = (Object.keys(newPlanSupportedAddons) as ADDON_NAMES[]).find((key) =>
                isAddonType(key, ADDON_PREFIXES.MEET)
            );
            const meetAddon = meetAddonForNewPlan ? plansMap[meetAddonForNewPlan as keyof typeof plansMap] : undefined;
            if (meetAddon) {
                const updatedPlanIDs = {
                    ...newPlanIDs,
                    [meetAddon.Name]: newPlanIDs[meetAddon.Name] || 1,
                };
                const newPlanSelected = SelectedPlan.createNormalized(
                    updatedPlanIDs,
                    plansMap,
                    changedSubscription.Cycle,
                    changedSubscription.Currency
                );
                return {
                    planName: newPlanSelected.getPlanName(),
                    planIDs: newPlanSelected.planIDs,
                };
            }
        }
    }

    return false;
}

function isForbiddenPlusToPlus({
    changedSubscription,
    newPlanIDs,
}: {
    changedSubscription: Subscription | undefined;
    newPlanIDs: PlanIDs;
}): boolean {
    if (!changedSubscription) {
        return false;
    }
    const newPlanName = getPlanNameFromIDs(newPlanIDs);
    const subscribedPlans = [getPlan(changedSubscription)].filter(isTruthy).filter(
        /**
         Ignore pass lifetime, they should always be allowed to change to another plus plan
         **/ (plan) => plan.Name !== PLANS.PASS_LIFETIME
    );
    const isSubscribedToAPlusPlan = subscribedPlans.some((subscribedPlan) => getHasPlusPlan(subscribedPlan.Name));
    const isNotSamePlanName = !subscribedPlans.some((subscribedPlan) => subscribedPlan.Name === newPlanName);

    const allowPlusToPlusTransitions = [
        {
            // Going from any plan
            from: ['*'],
            // To Pass lifetime
            to: [PLANS.PASS_LIFETIME],
        },
        {
            // Going from Drive 200 GB or Drive 1 TB
            from: [PLANS.DRIVE, PLANS.DRIVE_1TB],
            // To Drive 200 GB or Drive 1 TB should be allowed
            to: [PLANS.DRIVE, PLANS.DRIVE_1TB],
        },
        {
            // Going from VPN Plus or Pass plus
            from: [PLANS.VPN, PLANS.VPN2024, PLANS.PASS],
            // To VPN + Pass bundle
            to: [PLANS.VPN_PASS_BUNDLE],
        },
        {
            // Going from legacy vpn
            from: [PLANS.VPN],
            // To new vpn
            to: [PLANS.VPN2024],
        },
    ];
    const allowPlusToPlusTransition = allowPlusToPlusTransitions.some(({ from, to }) => {
        return subscribedPlans.some(
            (subscribedPlan) =>
                subscribedPlan.Name &&
                newPlanName &&
                (from.includes(subscribedPlan.Name) || from.includes('*')) &&
                to.includes(newPlanName)
        );
    });
    const isNewPlanAPlusPlan = getHasPlusPlan(newPlanName);

    const isSubscribedToLumoPlus = subscribedPlans.some((subscribedPlan) => subscribedPlan.Name === PLANS.LUMO);
    const newPlanIDsHaveLumoAddon =
        hasAddonFromPlanIDs(ADDON_PREFIXES.LUMO, clearPlanIDs(newPlanIDs)) && isNewPlanAPlusPlan;
    const lumoPlusToAnotherPlusWithLumoAddon = isSubscribedToLumoPlus && newPlanIDsHaveLumoAddon;

    // case for multi-subs. If user has Lumo Plus on mobile then they are ALLOWED to buy other Plus plans on web. After
    // that, they will have one mobile and one web subscription.
    const lumoPlusMobileToAnotherPlus =
        isSubscribedToLumoPlus && isNewPlanAPlusPlan && isManagedExternally(changedSubscription);

    const isSubscribedToMeetPlus = subscribedPlans.some((subscribedPlan) => subscribedPlan.Name === PLANS.MEET);
    const newPlanIDsHaveMeetAddon =
        hasAddonFromPlanIDs(ADDON_PREFIXES.MEET, clearPlanIDs(newPlanIDs)) && isNewPlanAPlusPlan;
    const meetPlusToAnotherPlusWithMeetAddon = isSubscribedToMeetPlus && newPlanIDsHaveMeetAddon;

    // case for multi-subs. If user has Meet Plus on mobile then they are ALLOWED to buy other Plus plans on web.
    const meetPlusMobileToAnotherPlus =
        isSubscribedToMeetPlus && isNewPlanAPlusPlan && isManagedExternally(changedSubscription);

    return Boolean(
        isSubscribedToAPlusPlan &&
        isNewPlanAPlusPlan &&
        isNotSamePlanName &&
        !allowPlusToPlusTransition &&
        !lumoPlusToAnotherPlusWithLumoAddon &&
        !lumoPlusMobileToAnotherPlus &&
        !meetPlusToAnotherPlusWithMeetAddon &&
        !meetPlusMobileToAnotherPlus
    );
}

function isVisionaryDowngrade({
    changedSubscription,
    planIDs,
}: {
    changedSubscription: Subscription | undefined;
    planIDs: PlanIDs;
}) {
    const userSelectedVisionary = (planIDs[PLANS.VISIONARY] ?? 0) > 0;
    return !!changedSubscription && hasVisionary(changedSubscription) && !userSelectedVisionary;
}

export function getIsPlanTransitionForbidden({
    plansMap,
    planIDs,
    multiSubscriptionContext,
}: {
    planIDs: PlanIDs;
    plansMap: PlansMap;
    multiSubscriptionContext: MultiSubscriptionContext;
}) {
    const changedSubscription = getChangedSubscriptionTerm(multiSubscriptionContext, planIDs);
    const newPlan = getPlanFromPlanIDs(plansMap, planIDs);
    const newPlanName = newPlan?.Name;

    const lumoForbidden = isForbiddenLumoPlus({ plansMap, changedSubscription, newPlanName, multiSubscriptionContext });
    if (lumoForbidden) {
        return { type: 'lumo-plus', newPlanIDs: lumoForbidden.planIDs, newPlanName: lumoForbidden.planName } as const;
    }

    const meetForbidden = isForbiddenMeetPlus({ plansMap, changedSubscription, newPlanName, newPlanIDs: planIDs });
    if (meetForbidden) {
        return { type: 'meet-plus', newPlanIDs: meetForbidden.planIDs, newPlanName: meetForbidden.planName } as const;
    }

    if (isForbiddenPlusToPlus({ changedSubscription, newPlanIDs: planIDs })) {
        return { type: 'plus-to-plus', newPlanName } as const;
    }

    if (isVisionaryDowngrade({ changedSubscription, planIDs })) {
        return { type: 'visionary-downgrade' } as const;
    }

    return null;
}
