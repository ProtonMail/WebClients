import { type ReactElement, cloneElement } from 'react';

import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';

import { getChargebeeErrorMessage } from '@proton/payments/core/chargebee-errors';
import { PAYMENT_METHOD_TYPES } from '@proton/payments/core/constants';
import type { ChargebeeIframeHandles } from '@proton/payments/core/interface';

import { useApplePayDependencies, usePendingModalHandles } from './validators';

vi.mock('@proton/unleash/useFlag');
const createNotification = vi.fn();
vi.mock('@proton/app-context/useNotifications', () => ({ useNotifications: () => ({ createNotification }) }));
type PendingModalProps = { type: PAYMENT_METHOD_TYPES; hasRedirect?: boolean; onClose: () => void };
const createModal = vi.fn((_modal: ReactElement<PendingModalProps>) => 'modal-id');
const removeModal = vi.fn();
vi.mock('@proton/components/hooks/useModals', () => ({ default: () => ({ createModal, removeModal }) }));

const callbacks = {
    onPaymentFailure: vi.fn(),
    onVerificationCancelled: vi.fn(),
    onVerificationSuccess: vi.fn(),
    onPendingModalClosed: vi.fn(),
};

const chargebeeHandles = { getApplePayCapabilities: vi.fn() } as unknown as ChargebeeIframeHandles;

const declined = { error: { code: 'card_declined' } };
const declinedToast = { text: getChargebeeErrorMessage(declined), type: 'error' };

type Handles = { onClick: () => void; onFailure: (error?: any) => void; onCancel: () => void; onAuthorize: () => void };

const renderHandles = async (useHandles: () => Handles) => {
    const { result } = renderHook(useHandles);
    await act(async () => {});
    return {
        click: () => act(() => result.current.onClick()),
        fail: () => act(() => result.current.onFailure(declined)),
        failWithoutError: () => act(() => result.current.onFailure(undefined)),
        cancel: () => act(() => result.current.onCancel()),
        authorize: () => act(() => result.current.onAuthorize()),
        closeModal: () => act(() => createModal.mock.lastCall?.[0].props.onClose()),
    };
};

const genericRedirectCopy = 'You will soon be redirected to verify your payment.';
const popUpCopy = 'Don’t see anything? Remember to turn off pop-up blockers.';

const useGooglePayHandles = () =>
    usePendingModalHandles(PAYMENT_METHOD_TYPES.GOOGLE_PAY, callbacks, { showErrorBeforeClick: true });

const methods = [
    {
        name: 'PayPal',
        useHandles: () =>
            usePendingModalHandles(PAYMENT_METHOD_TYPES.CHARGEBEE_PAYPAL, callbacks, { showErrorBeforeClick: false }),
        toastsBeforeClick: false,
        pendingModalClosedCalls: 0,
        type: PAYMENT_METHOD_TYPES.CHARGEBEE_PAYPAL,
        redirectCopy: 'You will soon be redirected to PayPal to verify your payment.',
    },
    {
        name: 'iDEAL',
        useHandles: () =>
            usePendingModalHandles(PAYMENT_METHOD_TYPES.CHARGEBEE_IDEAL, callbacks, { showErrorBeforeClick: false }),
        toastsBeforeClick: false,
        pendingModalClosedCalls: 0,
        type: PAYMENT_METHOD_TYPES.CHARGEBEE_IDEAL,
        redirectCopy: genericRedirectCopy,
    },
    {
        name: 'Apple Pay',
        useHandles: () => useApplePayDependencies(chargebeeHandles, callbacks).applePayModalHandles,
        toastsBeforeClick: true,
        pendingModalClosedCalls: 1,
        type: PAYMENT_METHOD_TYPES.APPLE_PAY,
        // no Apple Pay flow is offered here, so there is no QR redirect
        redirectCopy: null,
    },
    {
        name: 'Google Pay',
        useHandles: useGooglePayHandles,
        toastsBeforeClick: true,
        pendingModalClosedCalls: 0,
        type: PAYMENT_METHOD_TYPES.GOOGLE_PAY,
        redirectCopy: genericRedirectCopy,
    },
];

const lastModal = () => createModal.mock.lastCall![0];

const reporterCalls = () => ({
    onPaymentFailure: callbacks.onPaymentFailure.mock.calls.length,
    onVerificationCancelled: callbacks.onVerificationCancelled.mock.calls.length,
    onVerificationSuccess: callbacks.onVerificationSuccess.mock.calls.length,
    onPendingModalClosed: callbacks.onPendingModalClosed.mock.calls.length,
});

const noReporterCalls = {
    onPaymentFailure: 0,
    onVerificationCancelled: 0,
    onVerificationSuccess: 0,
    onPendingModalClosed: 0,
};

beforeEach(() => vi.clearAllMocks());

describe.each(methods)('$name pending modal content', ({ useHandles, type, redirectCopy }) => {
    afterEach(() => vi.useRealTimers());

    it('should create one modal of its type per click', async () => {
        const { click } = await renderHandles(useHandles);

        click();

        expect(createModal).toHaveBeenCalledTimes(1);
        expect(lastModal().props.type).toBe(type);
    });

    it(`should ${redirectCopy ? '' : 'not '}mention a redirect`, async () => {
        const { click } = await renderHandles(useHandles);
        click();

        render(cloneElement(lastModal(), { open: true } as Partial<PendingModalProps>));

        expect(screen.getByText('Verifying your payment...')).toBeInTheDocument();
        if (redirectCopy) {
            expect(screen.getByText(redirectCopy)).toBeInTheDocument();
            expect(screen.getByText(popUpCopy)).toBeInTheDocument();
        } else {
            expect(screen.queryByText(/redirected/)).not.toBeInTheDocument();
            expect(screen.queryByText(popUpCopy)).not.toBeInTheDocument();
        }
    });

    it('should show the close button only after 10 seconds', async () => {
        const { click } = await renderHandles(useHandles);
        click();
        vi.useFakeTimers();

        render(cloneElement(lastModal(), { open: true } as Partial<PendingModalProps>));

        act(() => vi.advanceTimersByTime(9999));
        expect(screen.queryByTestId('modal:close')).not.toBeInTheDocument();

        act(() => vi.advanceTimersByTime(1));
        expect(screen.getByTestId('modal:close')).toBeInTheDocument();
    });

    it('should report a cancellation when the user clicks Cancel', async () => {
        const { click } = await renderHandles(useHandles);
        click();
        render(cloneElement(lastModal(), { open: true } as Partial<PendingModalProps>));

        fireEvent.click(screen.getByText('Cancel'));

        expect(callbacks.onVerificationCancelled).toHaveBeenCalledTimes(1);
        expect(removeModal).toHaveBeenCalledWith('modal-id');
    });
});

describe.each(methods)('$name pending modal lifecycle', ({ useHandles, pendingModalClosedCalls }) => {
    it('should replace the open modal on a new click', async () => {
        const { click } = await renderHandles(useHandles);

        click();
        click();

        expect(createModal).toHaveBeenCalledTimes(2);
        expect(removeModal).toHaveBeenCalledTimes(1);
        expect(removeModal).toHaveBeenCalledWith('modal-id');
        const [firstCreate, secondCreate] = createModal.mock.invocationCallOrder;
        expect(removeModal.mock.invocationCallOrder[0]).toBeGreaterThan(firstCreate);
        expect(removeModal.mock.invocationCallOrder[0]).toBeLessThan(secondCreate);
    });

    it('should not remove a modal when none is open', async () => {
        const { fail, cancel, authorize } = await renderHandles(useHandles);

        fail();
        cancel();
        authorize();

        expect(removeModal).not.toHaveBeenCalled();
    });

    it('should remove the modal only once', async () => {
        const { click, closeModal, fail } = await renderHandles(useHandles);

        click();
        closeModal();
        fail();

        expect(removeModal).toHaveBeenCalledTimes(1);
    });

    it.each([
        { action: 'fail', expected: { onPaymentFailure: 1 } },
        { action: 'cancel', expected: { onVerificationCancelled: 1 } },
        { action: 'authorize', expected: { onVerificationSuccess: 1 } },
        {
            action: 'closeModal',
            expected: { onVerificationCancelled: 1, onPendingModalClosed: pendingModalClosedCalls },
        },
    ] as const)('should call only its reporter on $action', async ({ action, expected }) => {
        const handles = await renderHandles(useHandles);
        handles.click();

        handles[action]();

        expect(reporterCalls()).toEqual({ ...noReporterCalls, ...expected });
    });
});

describe.each(methods)('$name pending modal', ({ useHandles, pendingModalClosedCalls }) => {
    it('should close the pending modal and show the error when the payment fails', async () => {
        const { click, fail } = await renderHandles(useHandles);

        click();
        fail();

        expect(removeModal).toHaveBeenCalledWith('modal-id');
        expect(createNotification).toHaveBeenCalledTimes(1);
        expect(createNotification).toHaveBeenCalledWith(declinedToast);
    });

    it('should report every failure', async () => {
        const { click, fail } = await renderHandles(useHandles);

        fail();
        click();
        fail();
        fail();

        expect(callbacks.onPaymentFailure).toHaveBeenCalledTimes(3);
        expect(callbacks.onVerificationCancelled).not.toHaveBeenCalled();
        expect(callbacks.onVerificationSuccess).not.toHaveBeenCalled();
    });

    it('should report a cancellation', async () => {
        const { click, cancel } = await renderHandles(useHandles);

        click();
        cancel();

        expect(removeModal).toHaveBeenCalledWith('modal-id');
        expect(callbacks.onVerificationCancelled).toHaveBeenCalledTimes(1);
        expect(callbacks.onPaymentFailure).not.toHaveBeenCalled();
    });

    it('should report a success', async () => {
        const { click, authorize } = await renderHandles(useHandles);

        click();
        authorize();

        expect(removeModal).toHaveBeenCalledWith('modal-id');
        expect(callbacks.onVerificationSuccess).toHaveBeenCalledTimes(1);
        expect(callbacks.onPaymentFailure).not.toHaveBeenCalled();
    });

    it('should report a cancellation when the user closes the pending modal', async () => {
        const { click, closeModal } = await renderHandles(useHandles);

        click();
        closeModal();

        expect(removeModal).toHaveBeenCalledWith('modal-id');
        expect(callbacks.onVerificationCancelled).toHaveBeenCalledTimes(1);
        expect(callbacks.onPendingModalClosed).toHaveBeenCalledTimes(pendingModalClosedCalls);
    });
});

describe.each(methods)('$name errors', ({ useHandles, toastsBeforeClick }) => {
    it('should show only the first error of an attempt', async () => {
        const { click, fail } = await renderHandles(useHandles);

        click();
        fail();
        fail();

        expect(createNotification).toHaveBeenCalledTimes(1);
    });

    it('should show the error again after a new click', async () => {
        const { click, fail } = await renderHandles(useHandles);

        click();
        fail();
        click();
        fail();

        expect(createNotification).toHaveBeenCalledTimes(2);
    });

    it(`should ${toastsBeforeClick ? '' : 'not '}show the error when the payment fails before any click`, async () => {
        const { fail } = await renderHandles(useHandles);

        fail();

        expect(createNotification).toHaveBeenCalledTimes(toastsBeforeClick ? 1 : 0);
        expect(callbacks.onPaymentFailure).toHaveBeenCalledTimes(1);
    });

    it('should not show an error that arrives after the payment was authorized', async () => {
        const { click, authorize, fail } = await renderHandles(useHandles);

        click();
        authorize();
        fail();

        expect(createNotification).not.toHaveBeenCalled();
        expect(callbacks.onPaymentFailure).toHaveBeenCalledTimes(1);
    });

    it('should show the error of a new attempt after an authorized one', async () => {
        const { click, authorize, fail } = await renderHandles(useHandles);

        click();
        authorize();
        fail();
        click();
        fail();

        expect(createNotification).toHaveBeenCalledTimes(1);
        expect(createNotification).toHaveBeenCalledWith(declinedToast);
    });

    it('should keep the attempt armed after a failure without an error', async () => {
        const { click, failWithoutError, fail } = await renderHandles(useHandles);

        click();
        failWithoutError();

        expect(createNotification).not.toHaveBeenCalled();

        fail();

        expect(createNotification).toHaveBeenCalledTimes(1);
        expect(createNotification).toHaveBeenCalledWith(declinedToast);
    });

    it('should show the error when the payment fails after the pending modal was closed', async () => {
        const { click, closeModal, fail } = await renderHandles(useHandles);

        click();
        closeModal();
        fail();

        expect(createNotification).toHaveBeenCalledTimes(1);
        expect(createNotification).toHaveBeenCalledWith(declinedToast);
    });
});

describe('Google Pay 3DS challenge', () => {
    it('should show the error when the payment fails after the 3DS challenge closed the pending modal', () => {
        const { result } = renderHook(useGooglePayHandles);

        act(() => result.current.onClick());
        act(() => result.current.on3DSChallenge());

        expect(removeModal).toHaveBeenCalledWith('modal-id');

        act(() => result.current.onFailure(declined));

        expect(createNotification).toHaveBeenCalledTimes(1);
        expect(createNotification).toHaveBeenCalledWith(declinedToast);
        expect(callbacks.onPaymentFailure).toHaveBeenCalledTimes(1);
    });

    it('should do nothing on a 3DS challenge without a pending modal', () => {
        const { result } = renderHook(useGooglePayHandles);

        act(() => result.current.on3DSChallenge());

        expect(removeModal).not.toHaveBeenCalled();
        expect(createNotification).not.toHaveBeenCalled();
        expect(reporterCalls()).toEqual(noReporterCalls);
    });
});

describe('Apple Pay mount failure', () => {
    it('should report nothing and show no error', async () => {
        const { result } = renderHook(() => useApplePayDependencies(chargebeeHandles, callbacks));
        await act(async () => {});

        act(() => result.current.applePayModalHandles.onClick());
        await act(async () => result.current.applePayModalHandles.onMountFailure());

        expect(createNotification).not.toHaveBeenCalled();
        expect(reporterCalls()).toEqual(noReporterCalls);
    });
});
