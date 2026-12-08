import { c } from 'ttag';

import { PAYMENT_METHOD_TYPES } from '@proton/payments/core/constants';
import type { Currency, PaymentStatus, PlainPaymentMethodType } from '@proton/payments/core/interface';

import Field from '../../components/container/Field';
import Label from '../../components/label/Label';
import PaymentSelector from './PaymentSelector';

interface Props {
    paymentMethodType?: PlainPaymentMethodType;
    amount: number;
    onChangeAmount: (value: number) => void;
    currency: Currency;
    onChangeCurrency: (currency: Currency) => void;
    disableCurrencySelector: boolean;
    paymentStatus: PaymentStatus;
    presetWholeAmounts?: number[];
    onOtherAmountInvalid?: (invalid: boolean) => void;
}

const AmountRow = ({
    paymentMethodType,
    amount,
    onChangeAmount,
    currency,
    onChangeCurrency,
    disableCurrencySelector,
    paymentStatus,
    presetWholeAmounts,
    onOtherAmountInvalid,
}: Props) => {
    if (paymentMethodType === PAYMENT_METHOD_TYPES.CASH) {
        return null;
    }

    return (
        <div className="my-4">
            <Label className="mb-2 block text-bold" id="id_desc_amount">{c('Label').t`Amount`}</Label>
            <Field>
                <PaymentSelector
                    paymentStatus={paymentStatus}
                    amount={amount}
                    onChangeAmount={onChangeAmount}
                    currency={currency}
                    onChangeCurrency={onChangeCurrency}
                    disableCurrencySelector={disableCurrencySelector}
                    presetWholeAmounts={presetWholeAmounts}
                    onOtherAmountInvalid={onOtherAmountInvalid}
                />
            </Field>
        </div>
    );
};

export default AmountRow;
