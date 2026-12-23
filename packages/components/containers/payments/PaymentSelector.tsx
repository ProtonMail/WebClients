import { useState } from 'react';

import { c } from 'ttag';

import { useUser } from '@proton/account/user/hooks';
import { Label } from '@proton/atoms/Label/Label';
import { useMultiSubscriptionContext } from '@proton/payments-hooks/react-extensions/useMultiSubscriptionContext';
import {
    getAvailableCurrencies,
    getCurrencyFormattingConfig,
    getNaiveCurrencyRate,
} from '@proton/payments/core/currencies';
import type { Currency, PaymentStatus } from '@proton/payments/core/interface';
import { isNumber } from '@proton/shared/lib/helpers/validators';

import { InputField as InputFieldTwo } from '../../components/v2/field/InputField';
import AmountButton from './AmountButton';
import CurrencySelector from './CurrencySelector';
import { getAmountButtonProps } from './getAmountButtonProps';

const DEFAULT_PRESET_USD_CENTS = [500, 1000, 5000, 10000];

const isInvalidAmount = (value: string) => value !== '' && !isNumber(value);

interface Props {
    currency: Currency;
    amount: number;
    onChangeCurrency: (currency: Currency) => void;
    onChangeAmount: (amount: number) => void;
    disableCurrencySelector: boolean;
    paymentStatus: PaymentStatus;
    presetWholeAmounts?: number[];
    onOtherAmountInvalid?: (invalid: boolean) => void;
}

const PaymentSelector = ({
    currency,
    amount,
    onChangeCurrency,
    onChangeAmount,
    disableCurrencySelector,
    paymentStatus,
    presetWholeAmounts,
    onOtherAmountInvalid,
}: Props) => {
    const multiSubscriptionContext = useMultiSubscriptionContext();
    const [user] = useUser();

    const [inputValue, setInputValue] = useState('');

    const { divisor } = getCurrencyFormattingConfig(currency);

    const getAmounts = (currency: Currency) =>
        presetWholeAmounts
            ? presetWholeAmounts.map((value) => value * getCurrencyFormattingConfig(currency).divisor)
            : DEFAULT_PRESET_USD_CENTS.map((value) => Math.floor(value * getNaiveCurrencyRate(currency)));

    const handleChangeAmount = (value: number) => {
        setInputValue('');
        onOtherAmountInvalid?.(false);
        onChangeAmount(value);
    };

    const handleChangeCurrency = (newCurrency: Currency) => {
        onChangeCurrency(newCurrency);
        setInputValue('');

        // select the lowest amount
        const newAmounts = getAmounts(newCurrency);
        handleChangeAmount(newAmounts[0]);
    };

    const amounts = getAmounts(currency);

    return (
        <>
            <div className="flex gap-4 justify-space-between mb-4 flex-column md:flex-row">
                {amounts.map((value) => (
                    <div key={value} className="md:flex-1 mb-2 md:mb-0">
                        <AmountButton
                            {...getAmountButtonProps({ value, amount, currency, inWholeUnits: !!presetWholeAmounts })}
                            aria-describedby="id_desc_amount id_desc_currency"
                            className="w-full"
                            onSelect={() => handleChangeAmount(value)}
                        />
                    </div>
                ))}
            </div>
            <div className="flex gap-4 justify-space-between flex-column md:flex-row">
                <div className="md:flex-1 mb-2 md:mb-0">
                    <Label htmlFor="otherAmount" className="sr-only">{c('Label').t`Other amount`}</Label>
                    <InputFieldTwo
                        className="w-full"
                        onChange={({ target }) => {
                            setInputValue(target.value);
                            onOtherAmountInvalid?.(isInvalidAmount(target.value));
                            onChangeAmount(isNumber(target.value) ? Number(target.value) * divisor : 0);
                        }}
                        value={inputValue}
                        error={isInvalidAmount(inputValue) ? c('Error').t`Enter a whole number` : undefined}
                        id="otherAmount"
                        placeholder={c('Placeholder').t`Other`}
                        assistContainerClassName="assist-container--no-min-height"
                        data-testid="other-amount"
                    />
                </div>
                <div className="md:flex-1 mb-2 md:mb-0">
                    <CurrencySelector
                        currencies={getAvailableCurrencies({ paymentStatus, user, multiSubscriptionContext })}
                        mode="select-two"
                        className="w-full"
                        id="id_desc_currency"
                        currency={currency}
                        onSelect={handleChangeCurrency}
                        disabled={disableCurrencySelector}
                    />
                </div>
            </div>
        </>
    );
};

export default PaymentSelector;
