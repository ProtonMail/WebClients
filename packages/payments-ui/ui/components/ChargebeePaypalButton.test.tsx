import type { ComponentProps } from 'react';

import { render } from '@testing-library/react';

import type { WalletProcessorHook } from '@proton/payments-hooks/payment-processors/useChargebeeWallet';
import type { PAYMENT_METHOD_TYPES } from '@proton/payments/core/constants';

import type { PaymentFacade } from '../../client-extensions/usePaymentFacade';
import type * as ChargebeeIframeModule from './ChargebeeIframe';
import { type CbIframeHandles, ChargebeeIframe, getPaypalButtonWidth } from './ChargebeeIframe';
import { ChargebeePaypalButton } from './ChargebeePaypalButton';

vi.mock('./ChargebeeIframe', async (importOriginal) => ({
    ...(await importOriginal<typeof ChargebeeIframeModule>()),
    ChargebeeIframe: vi.fn(() => <div data-testid="chargebee-iframe" />),
}));

function renderPaypalButton({
    initializing,
    ...props
}: { initializing: boolean } & Partial<ComponentProps<typeof ChargebeePaypalButton>>) {
    const chargebeePaypal = { initializing } as WalletProcessorHook<PAYMENT_METHOD_TYPES.CHARGEBEE_PAYPAL>;
    const iframeHandles = {} as CbIframeHandles;
    const paymentFacade = { chargebeePaypal, iframeHandles } as PaymentFacade;
    render(<ChargebeePaypalButton paymentFacade={paymentFacade} {...props} />);

    return { chargebeePaypal, iframeHandles };
}

describe('ChargebeePaypalButton', () => {
    it('should hand its props to the iframe and report a real-button click', () => {
        const onClick = vi.fn();
        const { chargebeePaypal, iframeHandles } = renderPaypalButton({
            initializing: false,
            disabled: false,
            className: 'custom-class',
            width: 100,
            onClick,
        });

        const iframeProps = vi.mocked(ChargebeeIframe).mock.lastCall![0];
        expect(iframeProps).toStrictEqual({
            type: 'paypal',
            width: getPaypalButtonWidth(100),
            processor: chargebeePaypal,
            iframeHandles,
            disabled: false,
            className: 'custom-class',
            onClick: expect.any(Function),
        });

        iframeProps.onClick!();

        expect(onClick).toHaveBeenCalledWith({ source: 'real-button', type: 'paypal' });
    });
});
