import { fromUnixTime } from 'date-fns';

import type { Subscription } from '@proton/payments/core/subscription/interface';
import { addDays } from '@proton/shared/lib/date-fns-utc';

export const hasSubscriptionStartedDaysAgo = (subscriptions: Subscription[], days: number, now = new Date()) =>
    subscriptions.some(
        (subscription) => !!subscription.PeriodStart && now > addDays(fromUnixTime(subscription.PeriodStart), days)
    );
