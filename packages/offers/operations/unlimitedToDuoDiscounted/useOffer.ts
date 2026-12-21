import { useMemo } from 'react';
import { useLocation } from 'react-router';

import { useUser } from '@proton/account/user/hooks';
import { useConfig } from '@proton/app-context/useConfig';
import { useAutomaticCurrency } from '@proton/payments-hooks/client-extensions/useAutomaticCurrency';
import { useMultiSubscriptionContextWithLoading } from '@proton/payments-hooks/react-extensions/useMultiSubscriptionContextWithLoading';
import { PLANS } from '@proton/payments/core/constants';
import { CommonFeatureFlag } from '@proton/unleash/Flags';
import { useFlag } from '@proton/unleash/useFlag';

import OfferSubscription from '../../helpers/offerSubscription';
import { withResolvedRefs } from '../../helpers/withResolvedRefs';
import useOfferFlags from '../../hooks/useOfferFlags';
import type { Operation } from '../../interface';
import { findSubscriptionWithPlan } from '../../topnavbar/TopNavbarPostSignupPromo/common/helpers/eligibilityChecks';
import { configuration } from './configuration';
import { getIsEligible } from './eligibility';
import { useTryDuo2026Discount } from './useTryDuo2026Discount';
import { useUnlimitedToDuoDiscountedTelemetry } from './useUnlimitedToDuoDiscountedTelemetry';

export const useOffer = (): Operation => {
    const [user, loadingUser] = useUser();
    const [multiSubscriptionContext, loadingMultiSubscriptionContext] = useMultiSubscriptionContextWithLoading();
    const unlimitedSubscription = findSubscriptionWithPlan([PLANS.BUNDLE], multiSubscriptionContext.subscriptions);
    const protonConfig = useConfig();
    const { APP_NAME } = protonConfig;
    const { pathname } = useLocation();
    const [preferredCurrency, loadingCurrency] = useAutomaticCurrency();
    const { isHidden, loading: flagsLoading } = useOfferFlags(configuration);
    const enabled = useFlag(CommonFeatureFlag.UnlimitedToDuoDiscountedOffer);
    const {
        sendReportClickTopNavbar,
        sendReportClickUpsellButton,
        sendReportCloseOffer,
        sendReportClickHideOffer,
        sendReportUserSubscribed,
    } = useUnlimitedToDuoDiscountedTelemetry();

    const isEligible = getIsEligible({
        user,
        multiSubscriptionContext,
        protonConfig,
        offerConfig: configuration,
        preferredCurrency,
        pathname,
    });

    const isCandidate = enabled && !isHidden && isEligible;

    const { discount, loading: loadingDiscount } = useTryDuo2026Discount({ enabled: isCandidate });

    const isValid = isCandidate && !!discount;

    const config = useMemo(() => {
        const offerSubscription = unlimitedSubscription ? new OfferSubscription(unlimitedSubscription) : undefined;

        return {
            // Fills in the app the user is actually in, so the tracking ref distinguishes Mail from
            // Calendar and Drive.
            ...withResolvedRefs(configuration, APP_NAME, pathname, offerSubscription),
            topButtonDiscount: discount,
            tracking: {
                onTopNavbarClick: sendReportClickTopNavbar,
                onClickCloseButton: sendReportCloseOffer,
                onSelectDeal: sendReportClickUpsellButton,
                onHideOffer: sendReportClickHideOffer,
                onSubscribed: sendReportUserSubscribed,
            },
        };
    }, [
        discount,
        APP_NAME,
        pathname,
        unlimitedSubscription,
        sendReportClickTopNavbar,
        sendReportCloseOffer,
        sendReportClickUpsellButton,
        sendReportClickHideOffer,
        sendReportUserSubscribed,
    ]);

    return {
        isValid,
        config,
        isLoading: flagsLoading || loadingUser || loadingMultiSubscriptionContext || loadingCurrency || loadingDiscount,
        isEligible,
    };
};
