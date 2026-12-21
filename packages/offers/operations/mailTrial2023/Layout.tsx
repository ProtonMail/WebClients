import { format, fromUnixTime } from 'date-fns';
import { c } from 'ttag';

import { useMultiSubscriptionContext } from '@proton/payments-hooks/react-extensions/useMultiSubscriptionContext';
import { PLANS, PLAN_NAMES } from '@proton/payments/core/constants';
import { dateLocale } from '@proton/shared/lib/i18n';

import OfferFooter from '../../components/shared/OfferFooter';
import OfferHeader from '../../components/shared/OfferHeader';
import OfferLayout from '../../components/shared/OfferLayout';
import OfferLoader from '../../components/shared/OfferLoader';
import OfferTitle from '../../components/shared/OfferTitle';
import Deals from '../../components/shared/deal/Deals';
import hasOffer from '../../helpers/hasOffer';
import type { OfferLayoutProps } from '../../interface';
import { getMailTrialSubscription } from './eligibility';

const Layout = (props: OfferLayoutProps) => {
    const { subscriptions } = useMultiSubscriptionContext();
    const { PeriodEnd = 0 } = getMailTrialSubscription(subscriptions) ?? {};
    const textDate = format(fromUnixTime(PeriodEnd), 'PPP', { locale: dateLocale });
    const planName = PLAN_NAMES[PLANS.MAIL];

    return hasOffer(props) ? (
        <OfferLayout {...props}>
            <OfferHeader {...props}>
                {/* translator: the full sentence is: Your Mail Plus free trial ends on April 29th */}
                <OfferTitle>{c('Title').t`Your ${planName} free trial ends on ${textDate}`}</OfferTitle>
                <p className="text-center">{c('Info')
                    .t`Upgrade now to get premium features, products and storage at a special price`}</p>
            </OfferHeader>

            <Deals {...props} />

            <OfferFooter {...props}>
                <p className="text-sm text-center mb-4 color-weak">{c('specialoffer: Footer')
                    .t`Your subscription will renew at the same rate every year.`}</p>
            </OfferFooter>
        </OfferLayout>
    ) : (
        <OfferLoader />
    );
};

export default Layout;
