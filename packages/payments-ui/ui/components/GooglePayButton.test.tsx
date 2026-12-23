import type { ComponentProps } from 'react';

import { render } from '@testing-library/react';

import type { WalletProcessorHook } from '@proton/payments-hooks/payment-processors/useChargebeeWallet';
import type { PAYMENT_METHOD_TYPES } from '@proton/payments/core/constants';

import type { PaymentFacade } from '../../client-extensions/usePaymentFacade';
import { type CbIframeHandles, ChargebeeIframe } from './ChargebeeIframe';
import { GooglePayButton } from './GooglePayButton';

vi.mock('./ChargebeeIframe', () => ({
    ChargebeeIframe: vi.fn(({ width }: { width?: number | string }) => (
        <div data-testid="chargebee-iframe" data-width={width} />
    )),
}));

function renderGooglePayButton({
    initializing,
    ...props
}: { initializing: boolean } & Partial<ComponentProps<typeof GooglePayButton>>) {
    const googlePay = { initializing } as WalletProcessorHook<PAYMENT_METHOD_TYPES.GOOGLE_PAY>;
    const iframeHandles = {} as CbIframeHandles;
    const paymentFacade = { googlePay, iframeHandles } as PaymentFacade;
    const { container } = render(<GooglePayButton paymentFacade={paymentFacade} {...props} />);

    return {
        googlePay,
        iframeHandles,
        buttonContainer: container.firstChild as HTMLElement,
        iframe: container.querySelector('[data-testid="chargebee-iframe"]') as HTMLElement,
    };
}

describe('GooglePayButton', () => {
    it.each([true, false])('should keep the container at the given width when initializing=%s', (initializing) => {
        const { buttonContainer, iframe } = renderGooglePayButton({ initializing, width: 150 });

        expect(buttonContainer.style.width).toBe('150px');
        expect(iframe).not.toHaveAttribute('data-width');
    });

    it('should not set a container width when none is given', () => {
        const { buttonContainer } = renderGooglePayButton({ initializing: false });

        expect(buttonContainer.style.width).toBe('');
    });

    it('should hand its props to the iframe and report a real-button click', () => {
        const onClick = vi.fn();
        const { googlePay, iframeHandles } = renderGooglePayButton({
            initializing: false,
            disabled: false,
            className: 'custom-class',
            width: 150,
            onClick,
        });

        const iframeProps = vi.mocked(ChargebeeIframe).mock.lastCall![0];
        expect(iframeProps).toStrictEqual({
            type: 'google-pay',
            processor: googlePay,
            iframeHandles,
            disabled: false,
            className: 'custom-class',
            onClick: expect.any(Function),
        });

        iframeProps.onClick!();

        expect(onClick).toHaveBeenCalledWith({ source: 'real-button', type: 'google-pay' });
    });
});
