import { c } from 'ttag';

import { PLANS } from '@proton/payments/core/constants';
import { BRAND_NAME, LUMO_APP_NAME, TRANSLATE_APP_NAME } from '@proton/shared/lib/constants';

/** Which paywall offers the plans: to a free account or a visitor, paid plans; to a paid account, plans with the Lumo API. */
export type PlanPair = 'paid' | 'api';

/** The first plan of each pair is the recommended one. */
export const PLAN_PAIRS: Record<PlanPair, readonly [PLANS, PLANS]> = {
    paid: [PLANS.LUMO_BASIC, PLANS.BUNDLE],
    api: [PLANS.LUMO_ULTRA, PLANS.LUMO_BUSINESS],
};

/**
 * Said beside the two plans: any paid plan unlocks Translate's paid features, not only these, and both come with Lumo.
 * Proton Unlimited comes with Lumo's free plan, so this promises Lumo, not more of it.
 */
export const getPlanPairNote = (pair: PlanPair) =>
    pair === 'paid'
        ? // translator: ${BRAND_NAME} is "Proton", ${TRANSLATE_APP_NAME} is "Proton Translate", ${LUMO_APP_NAME} is "Lumo"
          c('Info')
              .t`Any paid ${BRAND_NAME} plan unlocks ${TRANSLATE_APP_NAME}'s paid features. Both of these plans also give you ${LUMO_APP_NAME}, ${BRAND_NAME}'s private AI assistant.`
        : // translator: ${BRAND_NAME} is "Proton", ${LUMO_APP_NAME} is "Lumo"
          c('Info')
              .t`Both plans include ${LUMO_APP_NAME}, ${BRAND_NAME}'s private AI assistant, and the ${LUMO_APP_NAME} API, which pays for your translations.`;
