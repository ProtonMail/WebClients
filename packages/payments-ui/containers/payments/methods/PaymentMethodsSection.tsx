import { c } from 'ttag';

import { useAllSubscriptions } from '@proton/account/allSubscriptions/hooks';
import { usePaymentMethods } from '@proton/account/paymentMethods/hooks';
import { useConfig } from '@proton/app-context/useConfig';
import type { ButtonProps } from '@proton/atoms/Button/Button';
import { Button } from '@proton/atoms/Button/Button';
import { Loader } from '@proton/atoms/Loader/Loader';
import useModalState from '@proton/components/components/modalTwo/useModalState';
import SettingsParagraph from '@proton/components/containers/account/SettingsParagraph';
import SettingsSection from '@proton/components/containers/account/SettingsSection';
import { useRedirectToAccountApp } from '@proton/components/containers/desktop/useRedirectToAccountApp';
import InAppPurchaseModal from '@proton/components/containers/payments/subscription/InAppPurchaseModal';
import { IcBrandPaypal } from '@proton/icons/icons/IcBrandPaypal';
import { IcCreditCard } from '@proton/icons/icons/IcCreditCard';
import { useMultiSubscriptionContext } from '@proton/payments-hooks/react-extensions/useMultiSubscriptionContext';
import { PAYMENT_METHOD_TYPES } from '@proton/payments/core/constants';
import { getAvailableSubscriptionActions } from '@proton/payments/core/subscription/purchase-eligibility';
import { APPS, type APP_NAMES } from '@proton/shared/lib/constants';
import { getKnowledgeBaseUrl } from '@proton/shared/lib/helpers/url';

import EditCardModal from '../../../ui/containers/EditCardModal';
import { PayPalModal } from '../PayPalModal';
import PaymentMethodsTable from './PaymentMethodsTable';

const AddPaypalButton = ({ onClick, ...rest }: ButtonProps) => {
    return (
        <Button shape="outline" onClick={onClick} {...rest}>
            <IcBrandPaypal className="mr-2" />
            <span>{c('Action').t`Add PayPal`}</span>
        </Button>
    );
};

const PaymentMethodsSection = ({ app }: { app: APP_NAMES }) => {
    const { APP_NAME } = useConfig();
    const [paymentMethods = [], loadingPaymentMethods] = usePaymentMethods();
    const [creditCardModalProps, setCreditCardModalOpen, renderCreditCardModal] = useModalState();
    const [paypalV5ModalProps, setPaypalV5ModalOpen, renderPaypalV5Modal] = useModalState();
    const [inAppPurchaseModalProps, setInAppPurchaseModalOpen, renderInAppPurchaseModal] = useModalState();
    const [subscriptions, loadingSubscriptions] = useAllSubscriptions();
    const redirectToAccountApp = useRedirectToAccountApp();
    const multiSubscriptionContext = useMultiSubscriptionContext();

    if (loadingPaymentMethods || loadingSubscriptions || !subscriptions) {
        return <Loader />;
    }

    const learnMoreUrl =
        APP_NAME === APPS.PROTONVPN_SETTINGS
            ? 'https://protonvpn.com/support/payment-options/'
            : getKnowledgeBaseUrl('/payment-options');

    const subscriptionActions = getAvailableSubscriptionActions(multiSubscriptionContext);

    const hasSavedPaypal = paymentMethods.some((method) => method.Type === PAYMENT_METHOD_TYPES.CHARGEBEE_PAYPAL);

    return (
        <SettingsSection>
            <SettingsParagraph learnMoreUrl={learnMoreUrl}>
                {c('Info for payment methods')
                    .t`You can add a payment method to have your subscription renewed automatically. Other payment methods are also available.`}
            </SettingsParagraph>
            <div className="mb-4">
                <Button
                    shape="outline"
                    className="mr-4"
                    onClick={() => {
                        if (redirectToAccountApp()) {
                            return;
                        }

                        if (!subscriptionActions.canModify) {
                            setInAppPurchaseModalOpen(true);
                            return;
                        }

                        setCreditCardModalOpen(true);
                    }}
                >
                    <IcCreditCard className="mr-2" />
                    <span>{c('Action').t`Add credit / debit card`}</span>
                </Button>
                {!hasSavedPaypal && (
                    <AddPaypalButton
                        onClick={() => {
                            if (redirectToAccountApp()) {
                                return;
                            }

                            if (!subscriptionActions.canModify) {
                                setInAppPurchaseModalOpen(true);
                                return;
                            }

                            setPaypalV5ModalOpen(true);
                        }}
                    />
                )}
            </div>
            <PaymentMethodsTable methods={paymentMethods} app={app} />
            {renderCreditCardModal && <EditCardModal editExistingCard={false} app={app} {...creditCardModalProps} />}
            {renderPaypalV5Modal && <PayPalModal app={app} {...paypalV5ModalProps} />}
            {renderInAppPurchaseModal && (
                <InAppPurchaseModal {...inAppPurchaseModalProps} subscriptions={subscriptions} />
            )}
        </SettingsSection>
    );
};

export default PaymentMethodsSection;
