import { Fragment, type PropsWithChildren } from 'react';

import { c } from 'ttag';

import { useUser } from '@proton/account/user/hooks';
import { Badge } from '@proton/components/components/badge/Badge';
import Price from '@proton/components/components/price/Price';
import Alert3DS from '@proton/components/containers/payments/Alert3ds';
import DefaultPaymentMethodMessage from '@proton/components/containers/payments/DefaultPaymentMethodMessage';
import { NoPaymentRequiredNote } from '@proton/components/containers/payments/subscription/modal-components/NoPaymentRequiredNote';
import useAuthentication from '@proton/components/hooks/useAuthentication';
import useStableLoading from '@proton/hooks/useStableLoading';
import { IcArrowOutFromRectangle } from '@proton/icons/icons/IcArrowOutFromRectangle';
import { IcBagPercent } from '@proton/icons/icons/IcBagPercent';
import { BilledUserInlineMessage } from '@proton/payments-hooks/client-extensions/billed-user/BilledUserInlineMessage';
import { BitcoinInfoMessage } from '@proton/payments-hooks/payment-methods/bitcoin/BitcoinInfoMessage';
import { PayPalInfoMessage } from '@proton/payments-hooks/payment-methods/paypal/PayPalInfoMessage';
import { usePayments } from '@proton/payments-hooks/ui/context/paymentsContext';
import type { usePaymentFacade } from '@proton/payments-ui/client-extensions/usePaymentFacade';
import PaymentMethodDetails from '@proton/payments-ui/containers/payments/methods/PaymentMethodDetails';
import { BitcoinView } from '@proton/payments-ui/payment-methods/bitcoin/BitcoinView';
import { PayPalView } from '@proton/payments-ui/payment-methods/paypal/PayPalView';
import { TaxFields } from '@proton/payments-ui/ui/billing-address/components/TaxFields';
import type { useTaxCountry } from '@proton/payments-ui/ui/billing-address/hooks/useTaxCountry';
import type { useVatNumber } from '@proton/payments-ui/ui/billing-address/hooks/useVatNumber';
import type { ProcessorsResetOnIframeUnmount } from '@proton/payments-ui/ui/components/ChargebeeIframe';
import {
    ChargebeeCreditCardWrapper,
    ChargebeeSavedCardWrapper,
} from '@proton/payments-ui/ui/components/ChargebeeWrapper';
import { IdealAccountHolderInput } from '@proton/payments-ui/ui/components/IdealAccountHolderInput';
import { type DirectDebitProps, SepaDirectDebit } from '@proton/payments-ui/ui/components/SepaDirectDebit';
import { PAYMENT_METHOD_TYPES } from '@proton/payments/core/constants';
import { savedMethodRequires3DS } from '@proton/payments/core/createPaymentToken';
import type { Currency, PlainPaymentMethodType } from '@proton/payments/core/interface';
import type { Subscription } from '@proton/payments/core/subscription/interface';
import { methodMatches } from '@proton/payments/core/type-guards';
import { isBilledUser } from '@proton/shared/lib/interfaces/User';

interface AmountProps {
    amount: number | undefined;
    currency: Currency;
}
const DiscountBadge = ({ currency, amount }: AmountProps) => {
    if (amount) {
        const positiveAmount = amount < 0 ? amount * -1 : amount;
        const discountAmount = amount ? (
            <Price currency={currency} key="discounted-amount">
                {positiveAmount}
            </Price>
        ) : null;
        return (
            <Badge type="success" className="flex gap-2 items-center">
                <IcBagPercent />
                <span>{c('Info').jt`You saved ${discountAmount} with an offer`}</span>
            </Badge>
        );
    }
};

const TotalAmount = ({ currency, amount }: AmountProps) => {
    if (amount) {
        const totalPrice = (
            <Price className="text-semibold" currency={currency} key={'total-price'}>
                {amount}
            </Price>
        );
        return <div>{c('Info').jt`Total: ${totalPrice}`}</div>;
    }
};

interface FooterTotalAmountProps {
    currency: Currency;
    discount: number | undefined;
    amountDue: number;
}

const TotalAmountWithDiscount = ({ amountDue, currency, discount }: FooterTotalAmountProps) => {
    return (
        <div className="flex flex-column items-center gap-3 my-4">
            <DiscountBadge currency={currency} amount={discount} />
            <TotalAmount currency={currency} amount={amountDue} />
        </div>
    );
};

interface Props {
    paymentFacade: ReturnType<typeof usePaymentFacade>;
    paymentMethodRequired: boolean;
    changedSubscription: Subscription | undefined;
    vatNumber: ReturnType<typeof useVatNumber> | undefined;
    taxCountry: ReturnType<typeof useTaxCountry>;
}

const PaymentMethodForm = ({
    paymentFacade,
    paymentMethodRequired,
    changedSubscription,
    children,
    vatNumber,
    taxCountry,
}: PropsWithChildren<Props>) => {
    const [user] = useUser();
    const { UID } = useAuthentication();
    const { checkoutUi, subscription } = usePayments();
    const { couponDiscount, checkResult, discountPerCycle } = checkoutUi;
    const {
        selectedMethodValue,
        iframeHandles,
        chargebeeCard,
        chargebeePaypal,
        chargebeeIdeal,
        directDebit,
        themeCode,
        showTaxCountry,
        bitcoinChargebee,
        amount,
        currency,
        methods,
        flow,
    } = paymentFacade;
    const sharedCbProps: Pick<DirectDebitProps, 'iframeHandles' | 'onInitialized'> & ProcessorsResetOnIframeUnmount = {
        iframeHandles,
        chargebeeCard,
        chargebeePaypal,
        directDebit,
    };

    const taxFields = (
        <TaxFields user={user} taxCountry={taxCountry} vatNumber={vatNumber} subscription={subscription} />
    );

    const { loading: loadingHookProps, ...bitcoinProps } = bitcoinChargebee;
    const loadingBitcoin = useStableLoading([loadingHookProps]);

    const savedMethod = methods.savedSelectedMethod;

    const discountAmount = discountPerCycle || couponDiscount;

    const renderNewMethodForm = (newMethod: PlainPaymentMethodType) => {
        switch (newMethod) {
            case PAYMENT_METHOD_TYPES.CHARGEBEE_CARD:
                return (
                    <>
                        <ChargebeeCreditCardWrapper
                            {...sharedCbProps}
                            themeCode={themeCode}
                            suffix={
                                <>
                                    {taxFields}
                                    <div className="flex flex-column items-center gap-3 my-4">
                                        <DiscountBadge amount={discountAmount} currency={currency} />
                                    </div>
                                </>
                            }
                            // if we don't let user select the tax country then we still need a fallback way to
                            // collect the card country and the postal code
                            showCountry={!showTaxCountry}
                        />
                        {children}
                        <Alert3DS />
                    </>
                );
            case PAYMENT_METHOD_TYPES.APPLE_PAY:
            case PAYMENT_METHOD_TYPES.GOOGLE_PAY:
                return (
                    <>
                        <div className="mt-2">{taxFields}</div>
                        <TotalAmountWithDiscount
                            amountDue={checkResult.AmountDue}
                            currency={currency}
                            discount={discountAmount}
                        />
                        {children}
                    </>
                );
            case PAYMENT_METHOD_TYPES.CHARGEBEE_SEPA_DIRECT_DEBIT:
                return (
                    <>
                        <TotalAmountWithDiscount
                            amountDue={checkResult.AmountDue}
                            currency={currency}
                            discount={discountAmount}
                        />
                        <SepaDirectDebit {...sharedCbProps} />

                        <div className="my-4">{taxFields}</div>
                        {children}
                    </>
                );
            case PAYMENT_METHOD_TYPES.CHARGEBEE_BITCOIN:
                if (!UID) {
                    return null;
                }
                if (isBilledUser(user)) {
                    return (
                        <>
                            <BilledUserInlineMessage />
                            {children}
                        </>
                    );
                }
                return (
                    <>
                        <BitcoinInfoMessage />
                        <BitcoinView
                            loading={loadingBitcoin || (!!taxCountry && !taxCountry.billingAddressValid)}
                            {...bitcoinProps}
                        />
                        <div className="mt-4">
                            {taxFields}
                            <TotalAmountWithDiscount
                                amountDue={checkResult.AmountDue}
                                currency={currency}
                                discount={discountAmount}
                            />
                        </div>
                        {children}
                    </>
                );
            case PAYMENT_METHOD_TYPES.CHARGEBEE_PAYPAL:
                return (
                    <>
                        {taxFields}
                        <PayPalView amount={amount} currency={currency}>
                            <div className="flex gap-2 items-center flex-nowrap mb-4">
                                <IcArrowOutFromRectangle className="color-weak shrink-0" size={8} />
                                <PayPalInfoMessage />
                            </div>
                        </PayPalView>
                        <TotalAmountWithDiscount
                            amountDue={checkResult.AmountDue}
                            currency={currency}
                            discount={discountAmount}
                        />
                        {children}
                    </>
                );
            case PAYMENT_METHOD_TYPES.CHARGEBEE_IDEAL:
                return (
                    <>
                        <IdealAccountHolderInput chargebeeIdeal={chargebeeIdeal} />
                        <div className="mt-2">{taxFields}</div>
                        <TotalAmountWithDiscount
                            amountDue={checkResult.AmountDue}
                            currency={currency}
                            discount={discountAmount}
                        />
                        {children}
                    </>
                );
            case PAYMENT_METHOD_TYPES.CASH:
            case PAYMENT_METHOD_TYPES.TOKEN:
                return null;
            default:
                newMethod satisfies never;
                return null;
        }
    };

    if (paymentMethodRequired && selectedMethodValue) {
        return (
            <div className="mt-4">
                {methodMatches(selectedMethodValue, Object.values(PAYMENT_METHOD_TYPES)) && (
                    <Fragment key={selectedMethodValue}>{renderNewMethodForm(selectedMethodValue)}</Fragment>
                )}
                {savedMethod && (
                    <>
                        <PaymentMethodDetails type={savedMethod.Type} details={savedMethod.Details} />
                        {taxFields}
                        {savedMethod.Type === PAYMENT_METHOD_TYPES.CHARGEBEE_CARD ? (
                            <div className="flex flex-column items-center gap-3 my-4">
                                <DiscountBadge amount={discountAmount} currency={currency} />
                            </div>
                        ) : (
                            <TotalAmountWithDiscount
                                amountDue={checkResult.AmountDue}
                                currency={currency}
                                discount={discountAmount}
                            />
                        )}
                        {children}
                        {savedMethod.Type === PAYMENT_METHOD_TYPES.CHARGEBEE_CARD && <Alert3DS />}
                        {savedMethodRequires3DS(savedMethod.Type) && <ChargebeeSavedCardWrapper {...sharedCbProps} />}
                    </>
                )}
                <>
                    {flow === 'subscription' && methods.savedMethods && (
                        <DefaultPaymentMethodMessage
                            className="my-4"
                            savedPaymentMethods={methods.savedMethods}
                            selectedPaymentMethod={selectedMethodValue}
                        />
                    )}
                </>
            </div>
        );
    } else {
        return (
            <div className="mt-4">
                <NoPaymentRequiredNote
                    hasPaymentMethod={!!methods.savedMethods?.length}
                    changedSubscription={changedSubscription}
                    taxFields={taxFields}
                />
                {children}
            </div>
        );
    }
};

export default PaymentMethodForm;
