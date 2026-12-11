import { isCardExpired } from '../cardDetails';
import { PAYMENT_METHOD_TYPES } from '../constants';
import type { AvailablePaymentMethod, PlainPaymentMethodType, SavedPaymentMethod } from '../interface';
import { type PaymentMethodsContext, isLumoCreditFlow } from './context';
import { isCurrencySupportedByMethod } from './helpers';
import { flowSupportsSepaDirectDebit } from './methods/sepaDirectDebit';
import { getPaymentMethodConfig, paymentMethodRegistry } from './registry';

export const isMethodTypeEnabled = (context: PaymentMethodsContext, methodType: PlainPaymentMethodType): boolean =>
    isCurrencySupportedByMethod(methodType, context.currency) && paymentMethodRegistry[methodType].isAvailable(context);

/** New (non-saved) methods available in this checkout, in registry order. */
export const getNewMethods = (context: PaymentMethodsContext): AvailablePaymentMethod[] =>
    Object.values(paymentMethodRegistry)
        .filter(({ type }) => isMethodTypeEnabled(context, type))
        .map(({ type }) => ({ type, value: type, isSaved: false, isDefault: false }));

/**
 * Formats the list of saved payment methods. It can be then used to render the list of payment methods.
 * Depending on your application, you might need to enrich the list with additional UI-specific information, e.g.
 * name of the payment method, or icon, etc.
 *
 * Only saveable vendors are kept: it's not possible to make Bitcoin/Cash a saved payment method.
 */
export const getUsedMethods = (context: PaymentMethodsContext): AvailablePaymentMethod[] => {
    const { paymentMethods, paymentStatus } = context;

    const isSavedMethodUsable = ({ Type }: SavedPaymentMethod) => {
        const config = getPaymentMethodConfig(Type);
        if (!config?.savable || !config.vendorStateKey || !paymentStatus.VendorStates[config.vendorStateKey]) {
            return false;
        }

        if (Type === PAYMENT_METHOD_TYPES.CHARGEBEE_IDEAL && isLumoCreditFlow(context)) {
            return false;
        }

        if (!isCurrencySupportedByMethod(Type, context.currency)) {
            return false;
        }

        // SEPA rides on the card vendor state, but is only offered in some flows
        return Type !== PAYMENT_METHOD_TYPES.CHARGEBEE_SEPA_DIRECT_DEBIT || flowSupportsSepaDirectDebit(context);
    };

    return paymentMethods.filter(isSavedMethodUsable).map((paymentMethod) => ({
        type: paymentMethod.Type,
        paymentMethodId: paymentMethod.ID,
        value: paymentMethod.ID,
        isSaved: true,
        isExpired: paymentMethod.Type === PAYMENT_METHOD_TYPES.CHARGEBEE_CARD && isCardExpired(paymentMethod.Details),
        isDefault: !!paymentMethod.IsDefault,
    }));
};
