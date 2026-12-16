import type { ComponentProps } from 'react';

import { act, fireEvent, render, screen } from '@testing-library/react';

import { IDEAL_WERO_BRAND_NAME } from '@proton/chargebee/lib/constants';
import { DEFAULT_DELAY } from '@proton/hooks/useStableLoading';
import type { ChargebeeIdealProcessorHook } from '@proton/payments-hooks/react-extensions/useChargebeeIdeal';

import type { PaymentFacade } from '../../client-extensions/usePaymentFacade';
import { ChargebeeIdealButton } from './ChargebeeIdealButton';
import { type CbIframeHandles, ChargebeeIframe } from './ChargebeeIframe';

vi.mock('./ChargebeeIframe', () => ({
    ChargebeeIframe: vi.fn(() => <div data-testid="chargebee-iframe" />),
}));

function createChargebeeIdeal(overrides: Partial<ChargebeeIdealProcessorHook> = {}) {
    return {
        initializing: false,
        initializationError: false,
        accountHolderNameMissing: false,
        readyToPay: true,
        setButtonLabel: vi.fn(),
        ...overrides,
    } as ChargebeeIdealProcessorHook;
}

function renderIdealButton(
    chargebeeIdeal: ChargebeeIdealProcessorHook,
    props: Partial<ComponentProps<typeof ChargebeeIdealButton>> = {}
) {
    const onSubmit = vi.fn((event) => event.preventDefault());
    const iframeHandles = {} as CbIframeHandles;

    const buildElement = (processor: ChargebeeIdealProcessorHook) => (
        <form onSubmit={onSubmit}>
            <ChargebeeIdealButton
                paymentFacade={{ chargebeeIdeal: processor, iframeHandles } as PaymentFacade}
                width="100%"
                {...props}
            />
        </form>
    );

    const { rerender } = render(buildElement(chargebeeIdeal));

    return {
        onSubmit,
        iframeHandles,
        update: (next: ChargebeeIdealProcessorHook) => rerender(buildElement(next)),
    };
}

const fakeButton = () => screen.getByTestId('fake-ideal-button');
const isBusy = () => fakeButton().getAttribute('aria-busy') === 'true';

describe('ChargebeeIdealButton', () => {
    it('should disable the button when the account holder name is missing', () => {
        renderIdealButton(createChargebeeIdeal({ accountHolderNameMissing: true, readyToPay: false }));

        expect(fakeButton()).toBeDisabled();
        expect(isBusy()).toBe(false);
    });

    it('should not show a spinner while the typed name is on its way to the iframe', () => {
        renderIdealButton(createChargebeeIdeal({ readyToPay: false }));

        expect(fakeButton()).not.toBeDisabled();
        expect(isBusy()).toBe(false);
    });

    it('should show a loading button while initializing', () => {
        renderIdealButton(createChargebeeIdeal({ initializing: true, readyToPay: false }));

        expect(isBusy()).toBe(true);
    });

    it('should swap back to the real button as soon as the name landed', () => {
        const { update } = renderIdealButton(createChargebeeIdeal({ readyToPay: false }));

        update(createChargebeeIdeal({ readyToPay: true }));

        expect(screen.queryByTestId('fake-ideal-button')).not.toBeInTheDocument();
    });

    it('should keep the initialization spinner up long enough not to blink', () => {
        vi.useFakeTimers();

        const { update } = renderIdealButton(createChargebeeIdeal({ initializing: true, readyToPay: false }));
        expect(isBusy()).toBe(true);

        update(createChargebeeIdeal({ initializing: false, readyToPay: true }));
        expect(isBusy()).toBe(true);

        act(() => vi.advanceTimersByTime(DEFAULT_DELAY));
        expect(screen.queryByTestId('fake-ideal-button')).not.toBeInTheDocument();

        vi.useRealTimers();
    });

    it('should forward a click on the fake button while the name is syncing', () => {
        const onClick = vi.fn();
        renderIdealButton(createChargebeeIdeal({ readyToPay: false }), { onClick });

        fireEvent.click(fakeButton());

        expect(onClick).toHaveBeenCalledWith({ source: 'fake-button', type: 'ideal' });
    });

    it('should not submit the enclosing form when the enabled fake button is clicked', () => {
        const { onSubmit } = renderIdealButton(createChargebeeIdeal(), { formInvalid: true });

        expect(fakeButton()).not.toBeDisabled();
        fireEvent.click(fakeButton());

        expect(onSubmit).not.toHaveBeenCalled();
    });

    it('should show the caller CTA and hand the same label to the iframe', () => {
        const chargebeeIdeal = createChargebeeIdeal({ readyToPay: false });
        renderIdealButton(chargebeeIdeal, { children: 'Pay €9.99 now' });

        expect(fakeButton()).toHaveTextContent('Pay €9.99 now');
        expect(chargebeeIdeal.setButtonLabel).toHaveBeenCalledWith('Pay €9.99 now');
    });

    it('should fall back to the brand label when the CTA is not a plain string', () => {
        const chargebeeIdeal = createChargebeeIdeal({ readyToPay: false });
        renderIdealButton(chargebeeIdeal, { children: <span>Donate</span> });

        expect(fakeButton()).toHaveTextContent(`Pay with ${IDEAL_WERO_BRAND_NAME}`);
        expect(chargebeeIdeal.setButtonLabel).toHaveBeenCalledWith(`Pay with ${IDEAL_WERO_BRAND_NAME}`);
    });

    it('should hand its props to the iframe and report a real-button click', () => {
        const onClick = vi.fn();
        const chargebeeIdeal = createChargebeeIdeal();
        const payButtonRest = { type: 'submit', 'data-testid': 'pay-cta' };
        const { iframeHandles } = renderIdealButton(chargebeeIdeal, {
            ...payButtonRest,
            disabled: false,
            className: 'custom-class',
            width: 320,
            onClick,
        });

        const iframeProps = vi.mocked(ChargebeeIframe).mock.lastCall![0];
        expect(iframeProps).toStrictEqual({
            processor: chargebeeIdeal,
            iframeHandles,
            disabled: false,
            className: 'custom-class',
            width: 320,
            'data-testid': 'pay-cta',
            type: 'ideal',
            onClick: expect.any(Function),
        });

        iframeProps.onClick!();

        expect(onClick).toHaveBeenCalledWith({ source: 'real-button', type: 'ideal' });
    });
});
