import { fireEvent } from '@testing-library/dom';
import type { Mock } from 'vitest';
import { vi } from 'vitest';

import { setLocation } from '@proton/vitest-config/setLocation';

import type {
    BinData,
    ChargebeeButtonEvent,
    ChargebeeButtonType,
    ChargebeeSubmitEventResponse,
    FormValidationErrors,
    GetHeightResponsePayload,
    IdealAuthorizedPayload,
    MessageBusResponse,
    PaymentIntent,
    ThreeDsChallengePayload,
} from '../lib/types';
import { chargebeeWrapperVersion } from './checkpoints';
import type {
    ChargebeeSubmitEvent,
    DirectDebitSubmitEvent,
    GetBinEvent,
    GetHeightEvent,
    ParentMessagesProps,
    SetConfigurationEvent,
    ValidateFormEvent,
    VerifySavedCardEvent,
} from './message-bus';
import { MessageBus, createMessageBus, getMessageBus, verifySavedCardMessageType } from './message-bus';

window.parent.postMessage = vi.fn();

setLocation('https://account-api.proton.me');

const expectedParentOrigin = 'https://account.proton.me';

let messageBus: MessageBus | null = null;
beforeEach(() => {
    vi.clearAllMocks();

    const config: ParentMessagesProps = {
        onSetConfiguration: vi.fn(),
        onSubmit: vi.fn(),
        onGetHeight: vi.fn(),
        onGetBin: vi.fn(),
        onValidateForm: vi.fn(),
        onVerifySavedCard: vi.fn(),
    };

    createMessageBus(config);

    messageBus = getMessageBus();
});

it('should create message bus', () => {
    const messageBus = getMessageBus();
    expect(messageBus).toBeInstanceOf(MessageBus);
});

it('should ignore messages from a foreign origin', () => {
    const event: SetConfigurationEvent = {
        type: 'set-configuration',
        correlationId: 'id-1',
        paymentMethodType: 'card',
        publishableKey: 'pk',
        site: 'site',
        domain: 'domain',
        cssVariables: {
            '--signal-danger': '#000000',
            '--border-radius-md': '#000000',
            '--border-norm': '#000000',
            '--focus-outline': '#000000',
            '--focus-ring': '#000000',
            '--field-norm': '#000000',
            '--field-background-color': '#000000',
            '--field-focus-background-color': '#000000',
            '--field-focus-text-color': '#000000',
            '--field-placeholder-color': '#000000',
            '--field-text-color': '#000000',
            '--selection-text-color': '#000000',
            '--selection-background-color': '#000000',
            '--interaction-norm': '#000000',
            '--interaction-norm-contrast': '#000000',
            '--interaction-norm-major-1': '#000000',
            '--interaction-norm-major-2': '#000000',
        },
        translations: {
            cardNumberPlaceholder: '0000 0000 0000 0000',
            cardExpiryPlaceholder: 'MM/YY',
            cardCvcPlaceholder: '000',
            invalidCardNumberMessage: 'Invalid card number',
            invalidCardExpiryMessage: 'Invalid card expiry',
            invalidCardCvcMessage: 'Invalid card cvc',
            cardNumberLabel: 'Card number',
            cardExpiryLabel: 'Expiry',
            cardCvcLabel: 'CVC',
        },
        renderMode: 'one-line',
        themeType: 'light',
    };

    fireEvent(
        window,
        new MessageEvent('message', {
            data: event,
            source: window.parent,
            origin: 'https://evil.example.com',
        })
    );

    expect(messageBus?.onSetConfiguration).not.toHaveBeenCalled();
});

it('should listen to set configuration event', () => {
    const event: SetConfigurationEvent = {
        type: 'set-configuration',
        correlationId: 'id-1',
        paymentMethodType: 'card',
        publishableKey: 'pk',
        site: 'site',
        domain: 'domain',
        cssVariables: {
            '--signal-danger': '#000000',
            '--border-radius-md': '#000000',
            '--border-norm': '#000000',
            '--focus-outline': '#000000',
            '--focus-ring': '#000000',
            '--field-norm': '#000000',
            '--field-background-color': '#000000',
            '--field-focus-background-color': '#000000',
            '--field-focus-text-color': '#000000',
            '--field-placeholder-color': '#000000',
            '--field-text-color': '#000000',
            '--selection-text-color': '#000000',
            '--selection-background-color': '#000000',
            '--interaction-norm': '#000000',
            '--interaction-norm-contrast': '#000000',
            '--interaction-norm-major-1': '#000000',
            '--interaction-norm-major-2': '#000000',
        },
        translations: {
            cardNumberPlaceholder: '0000 0000 0000 0000',
            cardExpiryPlaceholder: 'MM/YY',
            cardCvcPlaceholder: '000',
            invalidCardNumberMessage: 'Invalid card number',
            invalidCardExpiryMessage: 'Invalid card expiry',
            invalidCardCvcMessage: 'Invalid card cvc',
            cardNumberLabel: 'Card number',
            cardExpiryLabel: 'Expiry',
            cardCvcLabel: 'CVC',
        },
        renderMode: 'one-line',
        themeType: 'light',
    };

    fireEvent(
        window,
        new MessageEvent('message', {
            data: event,
            source: window.parent,
            origin: expectedParentOrigin,
        })
    );
    expect(messageBus?.onSetConfiguration).toHaveBeenCalled();
    const firstArg = (messageBus?.onSetConfiguration as Mock).mock.calls[0][0];
    expect(firstArg).toEqual(event);

    const secondArg = (messageBus?.onSetConfiguration as Mock).mock.calls[0][1];
    expect(secondArg).toBeInstanceOf(Function);

    const response: MessageBusResponse<{}> = {
        status: 'success',
        data: {},
    };
    secondArg(response);
    expect(window.parent.postMessage).toHaveBeenCalledWith(
        JSON.stringify({
            type: 'set-configuration-response',
            correlationId: event.correlationId,
            status: 'success',
            data: {},
        }),
        expectedParentOrigin
    );
});

it('should listen to submit event', () => {
    const event: ChargebeeSubmitEvent = {
        type: 'chargebee-submit',
        correlationId: 'id-1',
        paymentIntent: {
            type: 'payment_intent',
        } as any,
        countryCode: 'US',
        zip: '12345',
    };

    fireEvent(
        window,
        new MessageEvent('message', {
            data: event,
            source: window.parent,
            origin: expectedParentOrigin,
        })
    );

    expect(messageBus?.onSubmit).toHaveBeenCalled();
    const firstArg = (messageBus?.onSubmit as Mock).mock.calls[0][0];
    expect(firstArg).toEqual(event);

    const secondArg = (messageBus?.onSubmit as Mock).mock.calls[0][1];
    expect(secondArg).toBeInstanceOf(Function);

    const response: MessageBusResponse<{}> = {
        status: 'success',
        data: {},
    };
    secondArg(response);
    expect(window.parent.postMessage).toHaveBeenCalledWith(
        JSON.stringify({
            type: 'chargebee-submit-response',
            correlationId: event.correlationId,
            status: 'success',
            data: {},
        }),
        expectedParentOrigin
    );
});

it('should listen to get height event', () => {
    const event: GetHeightEvent = {
        type: 'get-height',
        correlationId: 'id-1',
    };

    fireEvent(
        window,
        new MessageEvent('message', {
            data: event,
            source: window.parent,
            origin: expectedParentOrigin,
        })
    );

    expect(messageBus?.onGetHeight).toHaveBeenCalled();
    const firstArg = (messageBus?.onGetHeight as Mock).mock.calls[0][0];
    expect(firstArg).toEqual(event);

    const secondArg = (messageBus?.onGetHeight as Mock).mock.calls[0][1];
    expect(secondArg).toBeInstanceOf(Function);

    const response: MessageBusResponse<GetHeightResponsePayload> = {
        status: 'success',
        data: {
            height: 100,
            extraBottom: 8,
        },
    };
    secondArg(response);
    expect(window.parent.postMessage).toHaveBeenCalledWith(
        JSON.stringify({
            type: 'get-height-response',
            correlationId: event.correlationId,
            status: 'success',
            data: {
                height: 100,
                extraBottom: 8,
            },
        }),
        expectedParentOrigin
    );
});

it('should listen to get bin event', () => {
    const event: GetBinEvent = {
        type: 'get-bin',
        correlationId: 'id-1',
    };

    fireEvent(
        window,
        new MessageEvent('message', {
            data: event,
            source: window.parent,
            origin: expectedParentOrigin,
        })
    );

    expect(messageBus?.onGetBin).toHaveBeenCalled();
    const firstArg = (messageBus?.onGetBin as Mock).mock.calls[0][0];
    expect(firstArg).toEqual(event);

    const secondArg = (messageBus?.onGetBin as Mock).mock.calls[0][1];
    expect(secondArg).toBeInstanceOf(Function);

    const response: MessageBusResponse<BinData> = {
        status: 'success',
        data: {
            bin: '424242',
            last4: '4242',
        },
    };
    secondArg(response);

    expect(window.parent.postMessage).toHaveBeenCalledWith(
        JSON.stringify({
            type: 'get-bin-response',
            correlationId: event.correlationId,
            ...response,
        }),
        expectedParentOrigin
    );
});

it('should listen to validate form event', () => {
    const event: ValidateFormEvent = {
        type: 'validate-form',
        correlationId: 'id-1',
    };

    fireEvent(
        window,
        new MessageEvent('message', {
            data: event,
            source: window.parent,
            origin: expectedParentOrigin,
        })
    );

    expect(messageBus?.onValidateForm).toHaveBeenCalled();
    const firstArg = (messageBus?.onValidateForm as Mock).mock.calls[0][0];
    expect(firstArg).toEqual(event);

    const secondArg = (messageBus?.onValidateForm as Mock).mock.calls[0][1];
    expect(secondArg).toBeInstanceOf(Function);

    const response: MessageBusResponse<FormValidationErrors> = {
        status: 'success',
        data: [],
    };

    secondArg(response);

    expect(window.parent.postMessage).toHaveBeenCalledWith(
        JSON.stringify({
            type: 'validate-form-response',
            correlationId: event.correlationId,
            status: 'success',
            data: [],
        }),
        expectedParentOrigin
    );
});

it('should listen to verify saved card event', () => {
    const event: VerifySavedCardEvent = {
        type: verifySavedCardMessageType,
        correlationId: 'id-1',
        paymentIntent: {
            type: 'payment_intent',
        } as any,
    };

    fireEvent(
        window,
        new MessageEvent('message', {
            data: event,
            source: window.parent,
            origin: expectedParentOrigin,
        })
    );

    expect(messageBus?.onVerifySavedCard).toHaveBeenCalled();

    const firstArg = (messageBus?.onVerifySavedCard as Mock).mock.calls[0][0];
    expect(firstArg).toEqual(event);

    const secondArg = (messageBus?.onVerifySavedCard as Mock).mock.calls[0][1];
    expect(secondArg).toBeInstanceOf(Function);

    const response: MessageBusResponse<ChargebeeSubmitEventResponse> = {
        status: 'success',
        data: {
            authorized: false,
            approvalUrl: 'https://proton.me',
        } as any, // todo: fix types
    };
    secondArg(response);

    expect(window.parent.postMessage).toHaveBeenCalledWith(
        JSON.stringify({
            type: 'chargebee-verify-saved-card-response',
            correlationId: event.correlationId,
            status: 'success',
            data: {
                authorized: false,
                approvalUrl: 'https://proton.me',
            },
        }),
        expectedParentOrigin
    );
});

it('should send 3ds challenge message', () => {
    const data: ThreeDsChallengePayload = {
        url: 'https://proton.me',
    };

    const correlationId = 'id-1';

    messageBus?.send3dsChallengeMessage(data, correlationId);
    const expectedMessage = {
        status: 'success',
        data,
        correlationId,
    };

    expect(window.parent.postMessage).toHaveBeenCalledWith(
        JSON.stringify({
            type: '3ds-challenge',
            ...expectedMessage,
        }),
        expectedParentOrigin
    );
});

it('should send 3ds failed message', () => {
    const error = {
        message: 'error',
    };

    const correlationId = 'id-1';

    messageBus?.send3dsFailedMessage(error, correlationId);
    const expectedMessage = {
        status: 'failure',
        error,
        correlationId,
    };

    expect(window.parent.postMessage).toHaveBeenCalledWith(
        JSON.stringify({
            type: 'chargebee-submit-response',
            ...expectedMessage,
        }),
        expectedParentOrigin
    );
});

it('should send form validation error message', () => {
    const errors: FormValidationErrors = [
        {
            message: 'error',
            error: 'error',
        },
    ];

    const correlationId = 'id-1';

    messageBus?.sendFormValidationErrorMessage(errors, correlationId);
    const expectedMessage = {
        status: 'failure',
        error: errors,
        correlationId,
    };

    expect(window.parent.postMessage).toHaveBeenCalledWith(
        JSON.stringify({
            type: 'chargebee-submit-response',
            ...expectedMessage,
        }),
        expectedParentOrigin
    );
});

it('should send 3ds success message', () => {
    const paymentIntent: PaymentIntent = {
        type: 'payment_intent',
    } as any;

    const correlationId = 'id-1';

    messageBus?.send3dsSuccessMessage(
        paymentIntent as any, // todo: fix types
        correlationId
    );

    const expectedMessage = {
        status: 'success',
        data: paymentIntent,
        correlationId,
    };

    expect(window.parent.postMessage).toHaveBeenCalledWith(
        JSON.stringify({
            type: 'chargebee-submit-response',
            ...expectedMessage,
        }),
        expectedParentOrigin
    );
});

it('should send unhandled error message', () => {
    const error = new Error('Unhandled error');

    messageBus?.sendUnhandledErrorMessage(error);

    expect(window.parent.postMessage).toHaveBeenCalled();

    const postMessageArg = (window.parent.postMessage as Mock).mock.calls[0][0];
    const parsedArg = JSON.parse(postMessageArg);

    expect(parsedArg).toEqual({
        type: 'chargebee-unhandled-error',
        status: 'failure',
        error: expect.objectContaining({
            message: 'Unhandled error',
            stack: error.stack,
            name: 'Error',
            checkpoints: expect.any(Array),
            chargebeeWrapperVersion,
        }),
    });
});

it('should report a script that failed long after load on an unrelated error', () => {
    // The Apple Pay SDK is injected during renderApplePay, well after DOMContentLoaded.
    window.__chargebeeScriptErrors = ['https://applepay.cdn-apple.com/jsapi/1.latest/apple-pay-sdk.js'];

    messageBus?.sendUnhandledErrorMessage(new Error('Payment button never became clickable'));

    const parsedArg = JSON.parse((window.parent.postMessage as Mock).mock.calls[0][0]);

    expect(parsedArg.error.message).toBe('Payment button never became clickable');
    expect(parsedArg.error.scriptLoadErrors).toBe('https://applepay.cdn-apple.com/jsapi/1.latest/apple-pay-sdk.js');
    expect(parsedArg.error.scriptLoadErrorCount).toBe(1);
});

it('should report no script failures when every script loaded', () => {
    window.__chargebeeScriptErrors = [];

    messageBus?.sendUnhandledErrorMessage(new Error('Unrelated failure'));

    const parsedArg = JSON.parse((window.parent.postMessage as Mock).mock.calls[0][0]);

    expect(parsedArg.error.scriptLoadErrors).toBeNull();
    expect(parsedArg.error.scriptLoadErrorCount).toBe(0);
});

const flushListener = () => new Promise((resolve) => setTimeout(resolve, 0));

const getFailureCheckpoint = () => {
    const calls = (window.parent.postMessage as Mock).mock.calls;
    const unhandledError = calls
        .map(([message]) => JSON.parse(message))
        .find(({ type }) => type === 'chargebee-unhandled-error');

    return unhandledError?.error.checkpoints.find(
        ({ name }: { name: string }) => name === 'failed_to_handle_parent_message'
    );
};

const postToIframe = (data: any) =>
    fireEvent(
        window,
        new MessageEvent('message', {
            data,
            source: window.parent,
            origin: expectedParentOrigin,
        })
    );

it('should report the redacted event when a handler throws', async () => {
    messageBus!.onGetHeight = vi.fn(() => {
        throw new Error('Chargebee is not defined');
    });

    postToIframe(JSON.stringify({ type: 'get-height', correlationId: 'id-7' }));
    await flushListener();

    const checkpoint = getFailureCheckpoint();
    expect(checkpoint.data.errorMessage).toBe('Chargebee is not defined');
    expect(checkpoint.data.errorName).toBe('Error');
    expect(JSON.parse(checkpoint.data.eventRawData)).toEqual({
        type: 'get-height',
        correlationId: 'id-7',
    });
});

it('should ignore a payload that is not valid JSON instead of reporting it', async () => {
    postToIframe('{"type":"get-height",');
    await flushListener();

    expect(getFailureCheckpoint()).toBeUndefined();
    expect(messageBus?.onGetHeight).not.toHaveBeenCalled();
});

it('should listen to direct debit submit event', () => {
    const event: DirectDebitSubmitEvent = {
        type: 'direct-debit-submit',
        correlationId: 'dd-123',
        paymentIntent: {
            id: 'pi_123',
            status: 'inited',
            amount: 1000,
            currency_code: 'USD',
            gateway_account_id: 'ga_123',
            gateway: 'stripe',
            customer_id: 'cust_123',
            payment_method_type: 'card',
            expires_at: 1234567890,
            created_at: 1234567890,
            modified_at: 1234567890,
            updated_at: 1234567890,
            resource_version: 1234567890,
            object: 'payment_intent',
        },
        customer: {
            email: 'test@example.com',
            company: 'Test Company',
            firstName: 'John',
            lastName: 'Doe',
            customerNameType: 'individual',
            countryCode: 'US',
            addressLine1: '123 Test St',
        },
        bankAccount: {
            iban: 'DE89370400440532013000',
        },
    };

    // Mock the onDirectDebitSubmit handler
    const mockOnDirectDebitSubmit = vi.fn();
    messageBus!.onDirectDebitSubmit = mockOnDirectDebitSubmit;

    fireEvent(
        window,
        new MessageEvent('message', {
            data: event,
            source: window.parent,
            origin: expectedParentOrigin,
        })
    );

    expect(mockOnDirectDebitSubmit).toHaveBeenCalled();
    const firstArg = mockOnDirectDebitSubmit.mock.calls[0][0];
    expect(firstArg).toEqual(event);

    const secondArg = mockOnDirectDebitSubmit.mock.calls[0][1];
    expect(secondArg).toBeInstanceOf(Function);

    const response: MessageBusResponse<{}> = {
        status: 'success',
        data: {},
    };
    secondArg(response);
    expect(window.parent.postMessage).toHaveBeenCalledWith(
        JSON.stringify({
            type: 'direct-debit-submit-response',
            correlationId: event.correlationId,
            status: 'success',
            data: {},
        }),
        expectedParentOrigin
    );
});

const expectPostedMessage = (nthCall: number, message: object) =>
    expect(window.parent.postMessage).toHaveBeenNthCalledWith(nthCall, JSON.stringify(message), expectedParentOrigin);

it('should send ideal authorized message on both the legacy and the generic apm event', () => {
    const data: IdealAuthorizedPayload = {
        paymentIntent: {
            type: 'payment_intent',
        } as any,
    };

    messageBus?.sendIdealAuthorizedMessage(data);

    expectPostedMessage(1, {
        type: 'ideal-authorized',
        status: 'success',
        data,
    });
    expectPostedMessage(2, {
        type: 'apm-authorized',
        method: 'ideal',
        status: 'success',
        data,
    });
});

it('should send ideal failed message on both the legacy and the generic apm event', () => {
    const error = { message: 'error' };

    messageBus?.sendIdealFailedMessage(error);

    expectPostedMessage(1, { type: 'ideal-failed', status: 'failure', error });
    expectPostedMessage(2, {
        type: 'apm-failed',
        method: 'ideal',
        status: 'failure',
        error,
    });
});

it('should send ideal clicked message on both the legacy and the generic apm event', () => {
    messageBus?.sendIdealClickedMessage();

    expectPostedMessage(1, {
        type: 'ideal-clicked',
        status: 'success',
        data: {},
    });
    expectPostedMessage(2, {
        type: 'apm-clicked',
        method: 'ideal',
        status: 'success',
        data: {},
    });
});

it('should send ideal cancelled message on both the legacy and the generic apm event', () => {
    messageBus?.sendIdealCancelledMessage();

    expectPostedMessage(1, {
        type: 'ideal-cancelled',
        status: 'success',
        data: {},
    });
    expectPostedMessage(2, {
        type: 'apm-cancelled',
        method: 'ideal',
        status: 'success',
        data: {},
    });
});

describe('payment buttons', () => {
    afterEach(() => {
        getMessageBus().destroy();
    });

    function createBusWith(type: ChargebeeButtonType, handler: Mock) {
        getMessageBus().destroy();
        createMessageBus({}).onSetPaymentIntent(type, handler);
    }

    function sendFromParent(event: object) {
        fireEvent(
            window,
            new MessageEvent('message', { data: event, source: window.parent, origin: expectedParentOrigin })
        );
    }

    it.each(['paypal', 'apple-pay', 'google-pay', 'ideal'] as const)(
        'should hand set-%s-payment-intent to its handler and post the response',
        (type) => {
            const handler = vi.fn();
            createBusWith(type, handler);
            const event = { type: `set-${type}-payment-intent`, correlationId: 'pi-1', paymentIntent: { id: 'pi_1' } };

            sendFromParent(event);

            expect(handler).toHaveBeenCalledTimes(1);
            expect(handler).toHaveBeenCalledWith(event, expect.any(Function));

            handler.mock.calls[0][1]({ status: 'failure', error: { code: 'declined' } });
            expect(window.parent.postMessage).toHaveBeenCalledTimes(1);
            expect(window.parent.postMessage).toHaveBeenCalledWith(
                JSON.stringify({
                    type: `set-${type}-payment-intent-response`,
                    correlationId: 'pi-1',
                    status: 'failure',
                    error: { code: 'declined' },
                }),
                expectedParentOrigin
            );
        }
    );

    it('should ignore the payment intent of a button it does not render', () => {
        const handler = vi.fn();
        createBusWith('paypal', handler);

        sendFromParent({ type: 'set-apple-pay-payment-intent', correlationId: 'pi-1', paymentIntent: { id: 'pi_1' } });

        expect(handler).not.toHaveBeenCalled();
        expect(window.parent.postMessage).not.toHaveBeenCalled();
    });

    const buttonEventPayloads = {
        authorized: { paymentIntent: { id: 'pi_1' } },
        failed: { code: 'declined' },
        clicked: undefined,
        cancelled: undefined,
    };

    function send(type: Exclude<ChargebeeButtonType, 'ideal'>, kind: ChargebeeButtonEvent) {
        const bus = getMessageBus();
        switch (kind) {
            case 'authorized':
                return bus.sendButtonMessage(type, kind, buttonEventPayloads.authorized as any);
            case 'failed':
                return bus.sendButtonMessage(type, kind, buttonEventPayloads.failed);
            default:
                return bus.sendButtonMessage(type, kind);
        }
    }

    const expectedButtonMessages = {
        authorized: (type: string) => ({
            type: `${type}-authorized`,
            status: 'success',
            data: buttonEventPayloads.authorized,
        }),
        failed: (type: string) => ({ type: `${type}-failed`, status: 'failure', error: buttonEventPayloads.failed }),
        clicked: (type: string) => ({ type: `${type}-clicked`, status: 'success', data: {} }),
        cancelled: (type: string) => ({ type: `${type}-cancelled`, status: 'success', data: {} }),
    };

    const buttonEvents = (['paypal', 'apple-pay', 'google-pay'] as const).flatMap((type) =>
        (['authorized', 'failed', 'clicked', 'cancelled'] as const).map((kind) => [type, kind] as const)
    );

    it.each(buttonEvents)('should post the %s %s message', (type, kind) => {
        send(type, kind);

        expect(window.parent.postMessage).toHaveBeenCalledTimes(1);
        expect(window.parent.postMessage).toHaveBeenCalledWith(
            JSON.stringify(expectedButtonMessages[kind](type)),
            expectedParentOrigin
        );
    });
});
