import { useEffect } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import type { ModalProps } from '@proton/atoms/Modal/Modal';
import { Modal as ModalTwo } from '@proton/atoms/Modal/Modal';
import { ModalContent as ModalTwoContent } from '@proton/atoms/Modal/ModalContent';
import { ModalFooter as ModalTwoFooter } from '@proton/atoms/Modal/ModalFooter';
import { ModalHeader as ModalTwoHeader } from '@proton/atoms/Modal/ModalHeader';
import type { MaybeFreeSubscription } from '@proton/payments/core/subscription/helpers';
import type { Subscription } from '@proton/payments/core/subscription/interface';
import { isPaidSubscription } from '@proton/payments/core/type-guards';
import { SubscriptionPlatform } from '@proton/shared/lib/payments/subscription/constants';
import isTruthy from '@proton/utils/isTruthy';

interface InAppPurchaseModalProps extends ModalProps {
    subscriptions: Subscription[];
    onClose: NonNullable<ModalProps['onClose']>;
}

export function getSubscriptionManagerName(externalCode: SubscriptionPlatform): string {
    if (externalCode === SubscriptionPlatform.Android) {
        return 'Google Play';
    } else if (externalCode === SubscriptionPlatform.iOS) {
        return 'Apple App Store';
    }

    return '';
}

const getBoldSubscriptions = () => (
    <span className="text-bold" key="subscriptions">{c('Subscription change warning').t`Subscriptions`}</span>
);

export const InAppText = ({ subscription }: { subscription: MaybeFreeSubscription }) => {
    const subscriptions = getBoldSubscriptions();

    let firstLine: string;
    let secondLine: string | string[];
    if (isPaidSubscription(subscription) && subscription.External === SubscriptionPlatform.Android) {
        firstLine = c('Subscription change warning')
            .t`Your plan was purchased using an Android app. So to make changes to your plan or update your payment details, you’ll need to go to the Google Play Store.`;
        secondLine = c('Subscription change warning')
            .jt`Just sign in to your Play Store account, then press ${subscriptions}.`;
    } else {
        firstLine = c('Subscription change warning')
            .t`Your plan was purchased using an iOS app. So to make changes to your plan or update your payment details, you’ll need to go to the Apple App Store.`;

        secondLine = c('Subscription change warning')
            .jt`Just sign in to your Apple App Store account, then select ${subscriptions}.`;
    }

    return (
        <>
            <p data-testid="InAppPurchaseModal/text">{firstLine}</p>
            <p className="mt-4">{secondLine}</p>
        </>
    );
};

const BothStoresText = () => {
    const subscriptions = getBoldSubscriptions();

    return (
        <>
            <p data-testid="InAppPurchaseModal/text">
                {c('Subscription change warning')
                    .t`Your plans were purchased using the Android and iOS apps. So to make changes to your plans or update your payment details, you’ll need to go to the store you used for each plan.`}
            </p>
            <p className="mt-4">
                {c('Subscription change warning')
                    .jt`For Google Play: sign in to your Play Store account, then press ${subscriptions}.`}
            </p>
            <p className="mt-4">
                {c('Subscription change warning')
                    .jt`For Apple App Store: sign in to your Apple App Store account, then select ${subscriptions}.`}
            </p>
        </>
    );
};

const storePlatforms = [SubscriptionPlatform.Android, SubscriptionPlatform.iOS];

const getOneSubscriptionPerStore = (subscriptions: Subscription[]): Subscription[] =>
    storePlatforms
        .map((platform) => subscriptions.find((subscription) => subscription.External === platform))
        .filter(isTruthy);

const getTitle = ([firstStoreSubscription, ...otherStoreSubscriptions]: Subscription[]): string => {
    if (otherStoreSubscriptions.length > 0) {
        return c('Subscription change warning').t`Manage your subscriptions on Google Play and Apple App Store`;
    }

    const subscriptionManager = getSubscriptionManagerName(firstStoreSubscription.External);

    // translator: subscriptionManager currently can be "Google Play" or "Apple App Store"
    return c('Subscription change warning').t`Manage your subscription on ${subscriptionManager}`;
};

const InAppPurchaseModal = ({ subscriptions, ...rest }: InAppPurchaseModalProps) => {
    const storeSubscriptions = getOneSubscriptionPerStore(subscriptions);
    const shouldClose = storeSubscriptions.length === 0;

    useEffect(() => {
        if (shouldClose) {
            rest.onClose();
        }
    }, [shouldClose]);

    if (shouldClose) {
        return null;
    }

    return (
        <ModalTwo size="large" {...rest}>
            <ModalTwoHeader title={getTitle(storeSubscriptions)}></ModalTwoHeader>
            <ModalTwoContent>
                {storeSubscriptions.length > 1 ? (
                    <BothStoresText />
                ) : (
                    <InAppText subscription={storeSubscriptions[0]} />
                )}
            </ModalTwoContent>
            <ModalTwoFooter>
                <Button
                    className="mx-auto"
                    color="norm"
                    onClick={rest.onClose}
                    data-testid="InAppPurchaseModal/onClose"
                >
                    {c('Subscription change warning').t`Got it`}
                </Button>
            </ModalTwoFooter>
        </ModalTwo>
    );
};

export default InAppPurchaseModal;
