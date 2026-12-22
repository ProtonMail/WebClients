import { useEffect, useRef } from 'react';

import { useConfig } from '@proton/app-context/useConfig';
import type { PlanIDs } from '@proton/payments/core/interface';
import { checkoutTelemetry } from '@proton/payments/telemetry/telemetry';
import { APPS } from '@proton/shared/lib/constants';
import { getIsB2BAudienceFromPlanIDs } from '@proton/shared/lib/payments/plan/helpers';
import type { CheckoutAddonsPlacementVariant } from '@proton/unleash/UnleashFeatureFlagsVariants';
import { useVariant } from '@proton/unleash/useVariant';

import type { CustomiserMode } from './addonCustomizerHelpers';

/**
 * Checkout experiment CheckoutAddonsPlacement: where the optional add-ons (Meet, Lumo) go in the B2C checkout.
 * Signup, the lite app, B2B plans, a disabled flag or an unknown variant keep today's checkout (`default`).
 */
export const useCheckoutAddonsPlacement = (
    planIDs: PlanIDs,
    mode?: CustomiserMode
): { placement: CheckoutAddonsPlacementVariant; isActive: boolean } => {
    const { APP_NAME } = useConfig();
    const variantName = useVariant('CheckoutAddonsPlacement').name;

    if (mode === 'signup' || APP_NAME === APPS.PROTONACCOUNTLITE || getIsB2BAudienceFromPlanIDs(planIDs)) {
        return { placement: 'default', isActive: false };
    }

    if (variantName === 'default' || variantName === 'optional' || variantName === 'no-addons') {
        return { placement: variantName, isActive: true };
    }

    return { placement: 'default', isActive: false };
};

/** Reports the CheckoutAddonsPlacement arm once, the first time `visible` is true. */
export const useCheckoutAddonsPlacementEvent = (visible: boolean, placement: CheckoutAddonsPlacementVariant) => {
    const hasReportedRef = useRef(false);
    useEffect(() => {
        if (!visible || hasReportedRef.current) {
            return;
        }
        hasReportedRef.current = true;
        checkoutTelemetry.subscriptionContainer.reportCheckoutAddonsPlacementSeen({ variant: placement });
    }, [visible, placement]);
};
