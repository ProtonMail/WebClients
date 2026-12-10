import { renderHook } from '@testing-library/react';

import { useStaticExperiment } from '@proton/account/staticExperiments/useStaticExperiment';
import { combineMethodSorts, sortMethodsBasedOnDevice } from '@proton/payments-ui/client-extensions/useMethods';
import { PAYMENT_METHOD_TYPES } from '@proton/payments/core/constants';
import type { AvailablePaymentMethod } from '@proton/payments/core/interface';
import type * as BrowserHelpers from '@proton/shared/lib/helpers/browser';
import { isAndroid, isIos } from '@proton/shared/lib/helpers/browser';

import { sortPaypalFirst, usePaypalFirstSort } from './usePaypalFirstSort';

vi.mock('@proton/account/staticExperiments/useStaticExperiment', () => ({ useStaticExperiment: vi.fn() }));
vi.mock('@proton/shared/lib/helpers/browser', async (importOriginal) => ({
    ...(await importOriginal<typeof BrowserHelpers>()),
    isAndroid: vi.fn(() => false),
    isIos: vi.fn(() => false),
}));

const method = (type: PAYMENT_METHOD_TYPES): AvailablePaymentMethod => ({
    type,
    value: type,
    isSaved: false,
    isDefault: false,
});

const card = method(PAYMENT_METHOD_TYPES.CHARGEBEE_CARD);
const paypal = method(PAYMENT_METHOD_TYPES.CHARGEBEE_PAYPAL);
const sepa = method(PAYMENT_METHOD_TYPES.CHARGEBEE_SEPA_DIRECT_DEBIT);
const bitcoin = method(PAYMENT_METHOD_TYPES.CHARGEBEE_BITCOIN);
const applePay = method(PAYMENT_METHOD_TYPES.APPLE_PAY);
const googlePay = method(PAYMENT_METHOD_TYPES.GOOGLE_PAY);

describe('sortPaypalFirst', () => {
    it('moves PayPal first and keeps the order of the other methods', () => {
        expect(sortPaypalFirst([card, sepa, paypal])).toEqual([paypal, card, sepa]);
    });

    it('keeps the methods as they are without PayPal', () => {
        expect(sortPaypalFirst([card, sepa])).toEqual([card, sepa]);
    });
});

describe('usePaypalFirstSort', () => {
    it('returns the PayPal first sort in the "with" variant', () => {
        vi.mocked(useStaticExperiment).mockReturnValue('with');

        const { result } = renderHook(() => usePaypalFirstSort());

        expect(result.current?.([card, paypal])).toEqual([paypal, card]);
    });

    it.each(['without', 'disabled'] as const)('keeps the default order in the "%s" variant', (variant) => {
        vi.mocked(useStaticExperiment).mockReturnValue(variant);

        const { result } = renderHook(() => usePaypalFirstSort());

        expect(result.current).toBeUndefined();
    });
});

describe('sortPaypalFirst combined with the device wallet sort of the mobile checkout', () => {
    const sortWalletThenPaypal = combineMethodSorts(sortPaypalFirst, sortMethodsBasedOnDevice);

    beforeEach(() => {
        vi.mocked(isAndroid).mockReturnValue(false);
        vi.mocked(isIos).mockReturnValue(false);
    });

    it('puts Google Pay first and PayPal second on Android, the other methods keep their order', () => {
        vi.mocked(isAndroid).mockReturnValue(true);

        expect(sortWalletThenPaypal?.([card, paypal, bitcoin, googlePay])).toEqual([googlePay, paypal, card, bitcoin]);
    });

    it('puts Apple Pay first and PayPal second on iOS, the other methods keep their order', () => {
        vi.mocked(isIos).mockReturnValue(true);

        expect(sortWalletThenPaypal?.([card, paypal, bitcoin, applePay])).toEqual([applePay, paypal, card, bitcoin]);
    });

    it('keeps PayPal first while the device wallet is not available', () => {
        vi.mocked(isAndroid).mockReturnValue(true);

        expect(sortWalletThenPaypal?.([card, paypal, bitcoin])).toEqual([paypal, card, bitcoin]);
    });
});
