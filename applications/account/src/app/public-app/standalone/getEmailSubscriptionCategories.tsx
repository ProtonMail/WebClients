import { c } from 'ttag';

import { getEmailSubscriptionsMap } from '@proton/components/containers/account/constants/email-subscriptions';
import type { NEWSLETTER_SUBSCRIPTIONS_BITS } from '@proton/shared/lib/helpers/newsletter';
import isTruthy from '@proton/utils/isTruthy';

export const getEmailSubscriptionCategories = (news: NEWSLETTER_SUBSCRIPTIONS_BITS[]) => {
    const emailSubscriptionMap = getEmailSubscriptionsMap();
    const categoryTitles = news
        .map((newsKind) => emailSubscriptionMap[newsKind]?.title)
        .filter((title) => isTruthy(title));

    if (!categoryTitles.length) {
        return null;
    }

    const allCategoryTitlesExceptTheLastOne = categoryTitles.slice(0, -1).join(', ');
    const lastCategoryTitle = categoryTitles[categoryTitles.length - 1];

    return categoryTitles.length > 1
        ? c('news').t`${allCategoryTitlesExceptTheLastOne} and ${lastCategoryTitle}`
        : lastCategoryTitle;
};
