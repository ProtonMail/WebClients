import type { Subscription } from '@proton/payments/core/subscription/interface';

export const isEntitlementCatalogNeededFor = (subscriptions: Subscription[] | undefined) => !!subscriptions?.length;
