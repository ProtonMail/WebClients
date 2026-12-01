import type { PlanCardFeatureIcon } from '@proton/payments-hooks/features/interface';
import type { Plan } from '@proton/shared/lib/payments/plan/interface';

export interface UpsellFeature {
    getText: (scribeToLumo?: boolean) => string;
    getTooltip?: () => string;
    icon: PlanCardFeatureIcon;
}

export interface UpsellFeatureGetter {
    (plan?: Plan): UpsellFeature | null;
}
