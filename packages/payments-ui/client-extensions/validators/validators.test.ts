import type { ReactElement } from 'react';

import { act, renderHook } from '@testing-library/react';

import { getChargebeeErrorMessage } from '@proton/payments/core/chargebee-errors';
import type { ChargebeeIframeHandles } from '@proton/payments/core/interface';

import {
    useApplePayDependencies,
    useChargebeeIdealHandles,
    useChargebeePaypalHandles,
    useGooglePayDependencies,
} from './validators';

vi.mock('@proton/unleash/useFlag');
const createNotification = vi.fn();
vi.mock('@proton/app-context/useNotifications', () => ({ useNotifications: () => ({ createNotification }) }));
const createModal = vi.fn((_modal: ReactElement<{ onClose: () => void }>) => 'modal-id');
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

const methods = [
    {
        name: 'PayPal',
        useHandles: () => useChargebeePaypalHandles(callbacks),
        toastsBeforeClick: false,
        pendingModalClosedCalls: 0,
    },
    {
        name: 'iDEAL',
        useHandles: () => useChargebeeIdealHandles(callbacks),
        toastsBeforeClick: false,
        pendingModalClosedCalls: 0,
    },
    {
        name: 'Apple Pay',
        useHandles: () => useApplePayDependencies(chargebeeHandles, callbacks).applePayModalHandles,
        toastsBeforeClick: true,
        pendingModalClosedCalls: 1,
    },
    {
        name: 'Google Pay',
        useHandles: () => useGooglePayDependencies(chargebeeHandles, callbacks).googlePayModalHandles,
        toastsBeforeClick: true,
        pendingModalClosedCalls: 0,
    },
];

beforeEach(() => vi.clearAllMocks());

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

        expect(callbacks.onVerificationCancelled).toHaveBeenCalledTimes(1);
        expect(callbacks.onPaymentFailure).not.toHaveBeenCalled();
    });

    it('should report a success', async () => {
        const { click, authorize } = await renderHandles(useHandles);

        click();
        authorize();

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
        const { result } = renderHook(
            () => useGooglePayDependencies(chargebeeHandles, callbacks).googlePayModalHandles
        );

        act(() => result.current.onClick());
        act(() => result.current.on3DSChallenge());

        expect(removeModal).toHaveBeenCalledWith('modal-id');

        act(() => result.current.onFailure(declined));

        expect(createNotification).toHaveBeenCalledTimes(1);
        expect(createNotification).toHaveBeenCalledWith(declinedToast);
        expect(callbacks.onPaymentFailure).toHaveBeenCalledTimes(1);
    });
});
