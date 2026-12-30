import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { useUser } from '@proton/account/user/hooks';
import { useMultiSubscriptionContext } from '@proton/payments-hooks/react-extensions/useMultiSubscriptionContext';
import { MOCK_PAYMENT_STATUS } from '@proton/payments/testing/api-endpoints';
import { buildMultiSubscriptionContext } from '@proton/payments/testing/buildMultiSubscriptionContext';
import { getUserMock } from '@proton/payments/testing/data-user';

import { PaymentSelector } from './PaymentSelector';

vi.mock('@proton/account/user/hooks', () => ({ useUser: vi.fn() }));
vi.mock('@proton/payments-hooks/react-extensions/useMultiSubscriptionContext', () => ({
    useMultiSubscriptionContext: vi.fn(),
}));

const renderSelector = (presetWholeAmounts?: number[], disableCurrencySelector = true) => {
    vi.mocked(useUser).mockReturnValue([getUserMock(), false] as ReturnType<typeof useUser>);
    vi.mocked(useMultiSubscriptionContext).mockReturnValue(buildMultiSubscriptionContext([]));
    const onChangeAmount = vi.fn();
    const onOtherAmountInvalid = vi.fn();
    render(
        <PaymentSelector
            currency="USD"
            amount={0}
            onChangeCurrency={vi.fn()}
            onChangeAmount={onChangeAmount}
            disableCurrencySelector={disableCurrencySelector}
            paymentStatus={{ ...MOCK_PAYMENT_STATUS, CountryCode: 'US' }}
            presetWholeAmounts={presetWholeAmounts}
            onOtherAmountInvalid={onOtherAmountInvalid}
        />
    );
    return { onChangeAmount, onOtherAmountInvalid };
};

const otherAmount = () => screen.getByTestId('other-amount');

describe('PaymentSelector other amount', () => {
    it.each([
        ['credits', [10, 50]],
        ['account credit', undefined],
    ])('selects a typed whole %s amount, in cents', async (_, presetWholeAmounts) => {
        const { onChangeAmount } = renderSelector(presetWholeAmounts);

        await userEvent.type(otherAmount(), '25');

        expect(onChangeAmount).toHaveBeenLastCalledWith(2500);
        expect(screen.queryByText('Enter a whole number')).toBeNull();
    });

    it.each([
        ['credits', [10, 50]],
        ['account credit', undefined],
    ])('never turns a typed decimal %s amount into a larger whole one', async (_, presetWholeAmounts) => {
        const { onChangeAmount, onOtherAmountInvalid } = renderSelector(presetWholeAmounts);

        await userEvent.type(otherAmount(), '20.5');

        expect(otherAmount()).toHaveValue('20.5');
        expect(screen.getByText('Enter a whole number').closest('.error-zone')).toBeNull();
        expect(onOtherAmountInvalid).toHaveBeenLastCalledWith(true);
        expect(onChangeAmount).toHaveBeenLastCalledWith(0);
        expect(onChangeAmount).not.toHaveBeenCalledWith(20500);
    });

    it('announces the whole-number error to screen readers', async () => {
        renderSelector([10, 50]);

        await userEvent.type(otherAmount(), '20.5');

        expect(otherAmount()).toHaveAccessibleDescription('Enter a whole number');
    });

    it('clears the error when a preset is picked', async () => {
        const { onChangeAmount, onOtherAmountInvalid } = renderSelector([10, 50]);

        await userEvent.type(otherAmount(), '20.5');
        await userEvent.click(screen.getByRole('button', { name: /50/ }));

        expect(onChangeAmount).toHaveBeenLastCalledWith(5000);
        expect(onOtherAmountInvalid).toHaveBeenLastCalledWith(false);
        expect(otherAmount()).toHaveValue('');
        expect(screen.queryByText('Enter a whole number')).toBeNull();
    });

    it('clears the error when the currency changes', async () => {
        const { onOtherAmountInvalid } = renderSelector([10, 50], false);

        await userEvent.type(otherAmount(), '20.5');
        await userEvent.click(screen.getByTestId('currency-selector'));
        await userEvent.click(await screen.findByTestId('currency-option-EUR'));

        expect(onOtherAmountInvalid).toHaveBeenLastCalledWith(false);
        expect(screen.queryByText('Enter a whole number')).toBeNull();
    });

    it('clears the amount and the error when the field is emptied', async () => {
        const { onChangeAmount, onOtherAmountInvalid } = renderSelector([10, 50]);

        await userEvent.type(otherAmount(), '2.');
        await userEvent.clear(otherAmount());

        expect(onChangeAmount).toHaveBeenLastCalledWith(0);
        expect(onOtherAmountInvalid).toHaveBeenLastCalledWith(false);
        expect(screen.queryByText('Enter a whole number')).toBeNull();
    });
});
