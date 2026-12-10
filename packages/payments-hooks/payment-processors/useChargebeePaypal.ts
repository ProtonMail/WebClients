import { PAYMENT_METHOD_TYPES } from '@proton/payments/core/constants';
import type {
    AmountAndCurrency,
    ChargeableV5PaymentParameters,
    ChargebeeIframeEvents,
    ChargebeeIframeHandles,
} from '@proton/payments/core/interface';
import type { Api } from '@proton/shared/lib/interfaces/Api';

import { type WalletProcessorHook, useChargebeeWallet } from './useChargebeeWallet';
import { paypalWalletConfig } from './walletConfigs';

export interface ChargebeePaypalModalHandles {
    onAuthorize: () => void;
    onCancel: () => void;
    onClick: () => void;
    onFailure: (error: any) => void;
}

export interface Props {
    amountAndCurrency: AmountAndCurrency;
    onChargeable?: (data: ChargeableV5PaymentParameters) => Promise<unknown>;
}

export interface Dependencies {
    api: Api;
    handles: ChargebeeIframeHandles;
    events: ChargebeeIframeEvents;
    chargebeePaypalModalHandles: ChargebeePaypalModalHandles | undefined;
}

export type ChargebeePaypalProcessorHook = Omit<WalletProcessorHook, 'meta'> & {
    meta: { type: PAYMENT_METHOD_TYPES.CHARGEBEE_PAYPAL };
};

export const useChargebeePaypal = (
    props: Props,
    { api, handles, events, chargebeePaypalModalHandles }: Dependencies
): ChargebeePaypalProcessorHook => {
    const wallet = useChargebeeWallet(paypalWalletConfig, props, {
        api,
        handles,
        events,
        modalHandles: chargebeePaypalModalHandles,
    });

    return {
        ...wallet,
        meta: { type: PAYMENT_METHOD_TYPES.CHARGEBEE_PAYPAL },
    };
};
