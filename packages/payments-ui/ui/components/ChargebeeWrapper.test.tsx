import { render } from '@testing-library/react';

import type { WalletProcessorHook } from '@proton/payments-hooks/payment-processors/useChargebeeWallet';
import type { ChargebeeCardProcessorHook } from '@proton/payments-hooks/react-extensions/useChargebeeCard';
import type { ChargebeeDirectDebitProcessorHook } from '@proton/payments-hooks/react-extensions/useSepaDirectDebit';
import type { PAYMENT_METHOD_TYPES } from '@proton/payments/core/constants';

import type * as ChargebeeIframeModule from './ChargebeeIframe';
import { type CbIframeHandles, ChargebeeIframe } from './ChargebeeIframe';
import { ChargebeeCreditCardWrapper, ChargebeeSavedCardWrapper } from './ChargebeeWrapper';

vi.mock('./ChargebeeIframe', async (importOriginal) => ({
    ...(await importOriginal<typeof ChargebeeIframeModule>()),
    ChargebeeIframe: vi.fn(() => <div data-testid="chargebee-iframe" />),
}));

const iframeHandles = {} as CbIframeHandles;
const chargebeeCard = {
    processingToken: false,
    countryCode: 'DE',
    postalCode: '',
    errors: {},
    setCountryCode: vi.fn(),
    setPostalCode: vi.fn(),
} as unknown as ChargebeeCardProcessorHook;
const chargebeePaypal = { reset: vi.fn() } as unknown as WalletProcessorHook<PAYMENT_METHOD_TYPES.CHARGEBEE_PAYPAL>;
const directDebit = { reset: vi.fn() } as unknown as ChargebeeDirectDebitProcessorHook;
const sharedCbProps = { iframeHandles, chargebeeCard, chargebeePaypal, directDebit, onInitialized: vi.fn() };

const getHandedProcessors = () => {
    const iframeProps = vi.mocked(ChargebeeIframe).mock.lastCall![0];
    return {
        chargebeeCard: iframeProps.chargebeeCard,
        chargebeePaypal: iframeProps.chargebeePaypal,
        directDebit: iframeProps.directDebit,
    };
};

describe('ChargebeeWrapper', () => {
    it('hands the card iframe the PayPal and SEPA processors of the payment form, but not the card', () => {
        render(<ChargebeeCreditCardWrapper {...sharedCbProps} themeCode={undefined} showCountry={false} />);

        expect(getHandedProcessors()).toEqual({ chargebeeCard: undefined, chargebeePaypal, directDebit });
    });

    it('hands the card iframe no processor from the edit card modal', () => {
        render(
            <ChargebeeCreditCardWrapper
                iframeHandles={iframeHandles}
                chargebeeCard={chargebeeCard}
                themeCode={undefined}
                initialCountryCode="DE"
                showCountry
            />
        );

        expect(getHandedProcessors()).toEqual({
            chargebeeCard: undefined,
            chargebeePaypal: undefined,
            directDebit: undefined,
        });
    });

    it('hands the saved card iframe every processor of the payment form', () => {
        render(<ChargebeeSavedCardWrapper {...sharedCbProps} />);

        expect(getHandedProcessors()).toEqual({ chargebeeCard, chargebeePaypal, directDebit });
    });
});
