import noop from '@proton/utils/noop';

import { getParentOrigin } from '../lib/get-parent-origin';
import { toRedactedJson } from '../lib/redact-sensitive';
import type {
    ApmAuthorizedMessage,
    ApmAuthorizedPayload,
    ApmCancelledMessage,
    ApmClickedMessage,
    ApmFailedMessage,
    ApmMethod,
    ApplePayAvailability,
    BinData,
    CardFormRenderMode,
    CbIframeConfig,
    CbIframeResponseStatus,
    ChargebeeButtonEvent,
    ChargebeeButtonEventPayloads,
    ChargebeeButtonType,
    ChargebeeSavedCardAuthorizationSuccess,
    ChargebeeSubmitDirectDebitEventPayload,
    ChargebeeSubmitEventPayload,
    ChargebeeSubmitEventResponse,
    ChargebeeVerifySavedCardEventPayload,
    FormValidationErrors,
    GetHeightResponsePayload,
    IdealAuthorizedPayload,
    IdealCancelledMessage,
    IdealClickedMessage,
    IdealFailedMessage,
    MessageBusResponse,
    SavedCardVerificationFailureMessage,
    SavedCardVerificationSuccessMessage,
    SetButtonPaymentIntentPayload,
    ThreeDsChallengeMessage,
    ThreeDsChallengePayload,
    ThreeDsFailedMessage,
    ThreeDsRequiredForSavedCardMessage,
    UnhandledErrorMessage,
    UpdateFieldsPayload,
} from '../lib/types';
import {
    apmAuthorizedMessageType,
    apmCancelledMessageType,
    apmClickedMessageType,
    apmFailedMessageType,
    getButtonMessageType,
    getSetPaymentIntentMessageType,
    idealAuthorizedMessageType,
    idealCancelledMessageType,
    idealClickedMessageType,
    idealFailedMessageType,
    threeDsChallengeMessageType,
    unhandledError,
} from '../lib/types';
import { addCheckpoint, chargebeeWrapperVersion, getCheckpoints, getLastCheckpointName } from './checkpoints';
import { summarizeScriptLoadErrors } from './script-diagnostics';

function isChargebeeEvent(event: any): boolean {
    return !!event?.cbEvent;
}

type SendResponseToParent<T> = (response: MessageBusResponse<T>) => void;

type ButtonEventMessageArgs = {
    authorized: [data: ChargebeeButtonEventPayloads['authorized']];
    failed: [error: any];
    clicked: [];
    cancelled: [];
};

// SetConfigurationEvent

export type SetConfigurationEvent = {
    type: 'set-configuration';
    correlationId: string;
} & CbIframeConfig;

function isSetConfigurationEvent(event: any): event is SetConfigurationEvent {
    return event?.type === 'set-configuration';
}

// OnSubmitHandler

export type ChargebeeSubmitEvent = {
    type: 'chargebee-submit';
    correlationId: string;
} & ChargebeeSubmitEventPayload;

function isChargebeeSubmitEvent(event: any): event is ChargebeeSubmitEvent {
    return event?.type === 'chargebee-submit';
}

type OnSubmitHandler = (
    event: ChargebeeSubmitEvent,
    sendResponseToParent: SendResponseToParent<ChargebeeSubmitEventResponse>
) => void;

// GetHeightEvent

export type GetHeightEvent = {
    type: 'get-height';
    correlationId: string;
};

function isGetHeightEvent(event: any): event is GetHeightEvent {
    return event?.type === 'get-height';
}

// GetBinEvent

export type GetBinEvent = {
    type: 'get-bin';
    correlationId: string;
};

function isGetBinEvent(event: any): event is GetBinEvent {
    return event?.type === 'get-bin';
}

export type OnGetBinHandler = (event: GetBinEvent, sendResponseToParent: SendResponseToParent<BinData | null>) => void;

// ValidateFormEvent

export type ValidateFormEvent = {
    type: 'validate-form';
    correlationId: string;
};

function isValidateFormEvent(event: any): event is ValidateFormEvent {
    return event?.type === 'validate-form';
}

export type OnValidateFormHandler = (
    event: ValidateFormEvent,
    sendResponseToParent: SendResponseToParent<FormValidationErrors>
) => void;

// VerifySavedCardEvent

export const verifySavedCardMessageType = 'chargebee-verify-saved-card';

export type VerifySavedCardEvent = {
    type: typeof verifySavedCardMessageType;
    correlationId: string;
} & ChargebeeVerifySavedCardEventPayload;

function isVerifySavedCardEvent(event: any): event is VerifySavedCardEvent {
    return event?.type === verifySavedCardMessageType;
}

export type OnVerifySavedCardHandler = (
    event: VerifySavedCardEvent,
    sendResponseToParent: SendResponseToParent<ChargebeeSubmitEventResponse>
) => void;

// ChangeRenderModeEvent

const changeRenderModeMessageType = 'change-render-mode';

export type ChangeRenderModeEvent = {
    type: typeof changeRenderModeMessageType;
    correlationId: string;
    renderMode: CardFormRenderMode;
};

function isChangeRenderModeEvent(event: any): event is ChangeRenderModeEvent {
    return event?.type === changeRenderModeMessageType;
}

export type OnChangeRenderModeHandler = (
    event: ChangeRenderModeEvent,
    sendResponseToParent: SendResponseToParent<{}>
) => void;

// UpdateFieldsEvent

const updateFieldsMessageType = 'update-fields';

type UpdateFieldsEvent = {
    type: typeof updateFieldsMessageType;
    correlationId: string;
} & UpdateFieldsPayload;

function isUpdateFieldsEvent(event: any): event is UpdateFieldsEvent {
    return event?.type === updateFieldsMessageType;
}

export type OnUpdateFieldsHandler = (event: UpdateFieldsEvent, sendResponseToParent: SendResponseToParent<{}>) => void;

// onDirectDebitSubmit handler
const directDebitSubmitMessageType = 'direct-debit-submit';

export type DirectDebitSubmitEvent = {
    type: typeof directDebitSubmitMessageType;
    correlationId: string;
} & ChargebeeSubmitDirectDebitEventPayload;

function isDirectDebitSubmitEvent(event: any): event is DirectDebitSubmitEvent {
    return event?.type === directDebitSubmitMessageType;
}

export type OnDirectDebitSubmitHandler = (
    event: DirectDebitSubmitEvent,
    sendResponseToParent: SendResponseToParent<{}>
) => void;

type GetCanMakePaymentsWithActiveCardEvent = {
    type: 'get-can-make-payments-with-active-card';
    correlationId: string;
    applePayCapabilitiesEnabled?: boolean;
};

function isGetCanMakePaymentsWithActiveCardEvent(event: any): event is GetCanMakePaymentsWithActiveCardEvent {
    return event?.type === 'get-can-make-payments-with-active-card';
}

type OnGetCanMakePaymentsWithActiveCardHandler = (
    event: GetCanMakePaymentsWithActiveCardEvent,
    sendResponseToParent: SendResponseToParent<ApplePayAvailability>
) => void;

export type SetPaymentIntentEvent<T extends ChargebeeButtonType> = {
    type: ReturnType<typeof getSetPaymentIntentMessageType<T>>;
    correlationId: string;
    paypalButtonHeight?: number;
} & SetButtonPaymentIntentPayload<T>;

export type OnSetPaymentIntentHandler<T extends ChargebeeButtonType> = (
    event: SetPaymentIntentEvent<T>,
    sendResponseToParent: SendResponseToParent<void>
) => void;

type SetPaymentIntentHandlers = { [T in ChargebeeButtonType]?: OnSetPaymentIntentHandler<T> };

/** Only the buttons this iframe renders have a handler, so the payment intent of any other button is ignored. */
function getSetPaymentIntentButtonType(messageBus: MessageBus, event: any): ChargebeeButtonType | undefined {
    return (Object.keys(messageBus.setPaymentIntentHandlers) as ChargebeeButtonType[]).find(
        (type) => getSetPaymentIntentMessageType(type) === event?.type
    );
}

export interface ParentMessagesProps {
    onSetConfiguration?: (event: SetConfigurationEvent, sendResponseToParent: SendResponseToParent<{}>) => void;
    onSubmit?: OnSubmitHandler;
    onGetHeight?: (event: GetHeightEvent, sendResponseToParent: SendResponseToParent<GetHeightResponsePayload>) => void;
    onGetBin?: OnGetBinHandler;
    onValidateForm?: OnValidateFormHandler;
    onVerifySavedCard?: OnVerifySavedCardHandler;
    onChangeRenderMode?: OnChangeRenderModeHandler;
    onUpdateFields?: OnUpdateFieldsHandler;
    onDirectDebitSubmit?: OnDirectDebitSubmitHandler;
    onGetCanMakePaymentsWithActiveCard?: OnGetCanMakePaymentsWithActiveCardHandler;
}

// the event handler function must be async to make sure that we catch all errors, sync and async
const getEventListener = (messageBus: MessageBus) => async (e: MessageEvent) => {
    const parentOrigin = getParentOrigin(window.location.origin);
    if (e.source !== window.parent || e.origin !== parentOrigin) {
        return;
    }

    const parseEvent = (data: any): { event: any; unparsedLength: number | null } => {
        if (typeof data !== 'string') {
            return { event: data, unparsedLength: null };
        }

        try {
            return { event: JSON.parse(data), unparsedLength: null };
        } catch (error) {
            return { event: {}, unparsedLength: data.length };
        }
    };

    const { event, unparsedLength } = parseEvent(e.data);

    try {
        const setPaymentIntentButtonType = getSetPaymentIntentButtonType(messageBus, event);

        if (isSetConfigurationEvent(event)) {
            // Do not remove await here or anywhere else in the function. It ensures that all errors are caught
            await messageBus.onSetConfiguration(event, (result) => {
                messageBus.sendMessage({
                    type: 'set-configuration-response',
                    correlationId: event.correlationId,
                    ...result,
                });
            });
        } else if (isChargebeeSubmitEvent(event)) {
            await messageBus.onSubmit(event, (result) => {
                messageBus.sendMessage({
                    type: 'chargebee-submit-response',
                    correlationId: event.correlationId,
                    ...result,
                });
            });
        } else if (isGetHeightEvent(event)) {
            await messageBus.onGetHeight(event, (result) => {
                messageBus.sendMessage({
                    type: 'get-height-response',
                    correlationId: event.correlationId,
                    ...result,
                });
            });
        } else if (isGetBinEvent(event)) {
            await messageBus.onGetBin(event, (result) => {
                messageBus.sendMessage({
                    type: 'get-bin-response',
                    correlationId: event.correlationId,
                    ...result,
                });
            });
        } else if (isValidateFormEvent(event)) {
            await messageBus.onValidateForm(event, (result) => {
                messageBus.sendMessage({
                    type: 'validate-form-response',
                    correlationId: event.correlationId,
                    ...result,
                });
            });
        } else if (isVerifySavedCardEvent(event)) {
            await messageBus.onVerifySavedCard(event, (result) => {
                messageBus.sendMessage({
                    type: 'chargebee-verify-saved-card-response',
                    correlationId: event.correlationId,
                    ...result,
                });
            });
        } else if (isChangeRenderModeEvent(event)) {
            await messageBus.onChangeRenderMode(event, (result) => {
                messageBus.sendMessage({
                    type: 'change-render-mode-response',
                    correlationId: event.correlationId,
                    ...result,
                });
            });
        } else if (isUpdateFieldsEvent(event)) {
            await messageBus.onUpdateFields(event, (result) => {
                messageBus.sendMessage({
                    type: 'update-fields-response',
                    correlationId: event.correlationId,
                    ...result,
                });
            });
        } else if (isDirectDebitSubmitEvent(event)) {
            await messageBus.onDirectDebitSubmit(event, (result) => {
                messageBus.sendMessage({
                    type: 'direct-debit-submit-response',
                    correlationId: event.correlationId,
                    ...result,
                });
            });
        } else if (setPaymentIntentButtonType) {
            await messageBus.setPaymentIntentHandlers[setPaymentIntentButtonType]!(event, (result) => {
                messageBus.sendMessage({
                    type: `${event.type}-response`,
                    correlationId: event.correlationId,
                    ...result,
                });
            });
        } else if (isGetCanMakePaymentsWithActiveCardEvent(event)) {
            await messageBus.onGetCanMakePaymentsWithActiveCard(event, (result) => {
                messageBus.sendMessage({
                    type: 'get-can-make-payments-with-active-card-response',
                    correlationId: event.correlationId,
                    ...result,
                });
            });
        } else if (isChargebeeEvent(event)) {
            // ignore chargebee event
        } else {
            // ignore unknown event
        }
    } catch (error: any) {
        const stage = getLastCheckpointName();
        addCheckpoint('failed_to_handle_parent_message', {
            stage,
            errorName: error?.name ?? null,
            errorMessage: error?.message ?? null,
            eventRawData: unparsedLength === null ? toRedactedJson(event) : `[unparsed: ${unparsedLength} chars]`,
        });
        messageBus.sendUnhandledErrorMessage(error, stage);
    }
};

export class MessageBus {
    public onSetConfiguration;

    public onSubmit;

    public onGetHeight;

    public onGetBin;

    public onValidateForm;

    public onVerifySavedCard;

    public onChangeRenderMode;

    public onUpdateFields;

    public onDirectDebitSubmit;

    public onGetCanMakePaymentsWithActiveCard;

    public readonly setPaymentIntentHandlers: SetPaymentIntentHandlers = {};

    private eventListener: ((e: MessageEvent) => void) | null = null;

    constructor({
        onSetConfiguration,
        onSubmit,
        onGetHeight,
        onGetBin,
        onValidateForm,
        onVerifySavedCard,
        onChangeRenderMode,
        onUpdateFields,
        onDirectDebitSubmit,
        onGetCanMakePaymentsWithActiveCard,
    }: ParentMessagesProps) {
        this.onSetConfiguration = onSetConfiguration ?? noop;
        this.onSubmit = onSubmit ?? noop;
        this.onGetHeight = onGetHeight ?? noop;
        this.onGetBin = onGetBin ?? noop;
        this.onValidateForm = onValidateForm ?? noop;
        this.onVerifySavedCard = onVerifySavedCard ?? noop;
        this.onChangeRenderMode = onChangeRenderMode ?? noop;
        this.onUpdateFields = onUpdateFields ?? noop;
        this.onDirectDebitSubmit = onDirectDebitSubmit ?? noop;
        this.onGetCanMakePaymentsWithActiveCard = onGetCanMakePaymentsWithActiveCard ?? noop;
    }

    onSetPaymentIntent<T extends ChargebeeButtonType>(type: T, handler: OnSetPaymentIntentHandler<T>) {
        // A write through a generic key is checked against every handler type at once, so narrow the record to T.
        (this.setPaymentIntentHandlers as { [K in T]?: OnSetPaymentIntentHandler<K> })[type] = handler;
    }

    initialize() {
        this.eventListener = getEventListener(this);
        window.addEventListener('message', this.eventListener);
    }

    destroy() {
        if (this.eventListener) {
            window.removeEventListener('message', this.eventListener);
            this.eventListener = null;
        }
    }

    sendButtonMessage<E extends ChargebeeButtonEvent>(
        type: ChargebeeButtonType,
        event: E,
        ...args: ButtonEventMessageArgs[E]
    ) {
        const messageType = getButtonMessageType(type, event);
        if (event === 'failed') {
            this.sendMessage({ type: messageType, status: 'failure', error: args[0] });
            return;
        }

        this.sendMessage({ type: messageType, status: 'success', data: event === 'authorized' ? args[0] : {} });
    }

    send3dsChallengeMessage(data: ThreeDsChallengePayload, correlationId?: string) {
        const message: ThreeDsChallengeMessage = {
            type: threeDsChallengeMessageType,
            status: 'success',
            data,
        };

        this.sendMessage({ ...message, correlationId });
    }

    send3dsFailedMessage(error: any, correlationId?: string) {
        const message: ThreeDsFailedMessage = {
            type: `chargebee-submit-response`,
            status: 'failure',
            error,
        };

        this.sendMessage({ ...message, correlationId });
    }

    sendFormValidationErrorMessage(errors: FormValidationErrors, correlationId?: string) {
        const message: MessageBusResponse<FormValidationErrors> = {
            status: 'failure',
            error: errors,
        };

        this.sendMessage({
            type: 'chargebee-submit-response',
            ...message,
            correlationId,
        });
    }

    send3dsSuccessMessage(paymentIntent: ChargebeeSubmitEventResponse, correlationId?: string) {
        this.sendMessage({
            type: 'chargebee-submit-response',
            status: 'success',
            data: paymentIntent,
            correlationId,
        });
    }

    send3dsRequiredForSavedCardMessage(data: ThreeDsChallengePayload, correlationId?: string) {
        const message: ThreeDsRequiredForSavedCardMessage = {
            type: threeDsChallengeMessageType,
            status: 'success',
            data,
        };

        this.sendMessage({ ...message, correlationId });
    }

    sendSavedCardVerificationSuccessMessage(payload: ChargebeeSavedCardAuthorizationSuccess, correlationId?: string) {
        const message: SavedCardVerificationSuccessMessage = {
            type: 'chargebee-verify-saved-card-response',
            status: 'success',
            data: payload,
        };

        this.sendMessage({ ...message, correlationId });
    }

    sendSavedCardVerificationFailureMessage(error: any, correlationId?: string) {
        const message: SavedCardVerificationFailureMessage = {
            type: 'chargebee-verify-saved-card-response',
            status: 'failure',
            error,
        };

        this.sendMessage({ ...message, correlationId });
    }

    sendDirectDebitSuccessMessage(data: any, correlationId?: string) {
        this.sendMessage({
            type: 'direct-debit-submit-response',
            status: 'success',
            data,
            correlationId,
        });
    }

    sendDirectDebitFailureMessage(error: any, correlationId?: string) {
        this.sendMessage({
            type: 'direct-debit-submit-response',
            status: 'failure',
            error,
            correlationId,
        });
    }

    sendApmAuthorizedMessage(method: ApmMethod, data: ApmAuthorizedPayload) {
        const message: ApmAuthorizedMessage = {
            type: apmAuthorizedMessageType,
            method,
            status: 'success',
            data,
        };

        this.sendMessage(message);
    }

    sendApmFailedMessage(method: ApmMethod, error: any) {
        const message: ApmFailedMessage = {
            type: apmFailedMessageType,
            method,
            status: 'failure',
            error,
        };

        this.sendMessage(message);
    }

    sendApmClickedMessage(method: ApmMethod) {
        const message: ApmClickedMessage = {
            type: apmClickedMessageType,
            method,
            status: 'success',
            data: {},
        };

        this.sendMessage(message);
    }

    sendApmCancelledMessage(method: ApmMethod) {
        const message: ApmCancelledMessage = {
            type: apmCancelledMessageType,
            method,
            status: 'success',
            data: {},
        };

        this.sendMessage(message);
    }

    sendIdealAuthorizedMessage(data: IdealAuthorizedPayload) {
        const message: MessageBusResponse<IdealAuthorizedPayload> = {
            status: 'success',
            data,
        };

        this.sendMessage({
            type: idealAuthorizedMessageType,
            ...message,
        });

        this.sendApmAuthorizedMessage('ideal', data);
    }

    sendIdealFailedMessage(error: any) {
        const message: IdealFailedMessage = {
            type: idealFailedMessageType,
            status: 'failure',
            error,
        };

        this.sendMessage(message);

        this.sendApmFailedMessage('ideal', error);
    }

    sendIdealClickedMessage() {
        const message: IdealClickedMessage = {
            type: idealClickedMessageType,
            status: 'success',
            data: {},
        };

        this.sendMessage(message);

        this.sendApmClickedMessage('ideal');
    }

    sendIdealCancelledMessage() {
        const message: IdealCancelledMessage = {
            type: idealCancelledMessageType,
            status: 'success',
            data: {},
        };

        this.sendMessage(message);

        this.sendApmCancelledMessage('ideal');
    }

    /**
     * The caller says which step failed. Working it out from the last checkpoint would name the
     * reporting code instead, because every reporter records a checkpoint before sending.
     */
    sendUnhandledErrorMessage(errorObj: any, stage?: string) {
        try {
            const error = {
                ...this.formatError(errorObj),
                stage: stage ?? getLastCheckpointName(),
                checkpoints: getCheckpoints(),
                chargebeeWrapperVersion,
                origin: window?.location?.origin,
                /**
                 * On every report, not just the Chargebee one. A blocked payment script explains a
                 * form that appears and then cannot take a payment.
                 */
                ...summarizeScriptLoadErrors(),
            };

            const message: UnhandledErrorMessage = {
                type: unhandledError,
                status: 'failure',
                error,
            };

            this.sendMessage(message);
        } catch (error) {
            // eslint-disable-next-line no-console
            console.error('Failed to send error message to parent');
            throw error;
        }
    }

    sendMessage(message: {
        type: string;
        correlationId?: string;
        status?: CbIframeResponseStatus;
        data?: any;
        error?: any;
    }) {
        const messageToSend = {
            ...message,
            error: this.formatError(message.error),
        };

        const targetOrigin = getParentOrigin(window.location.origin);
        window.parent.postMessage(JSON.stringify(messageToSend), targetOrigin);
    }

    // regular Error type + some specific properties from Chargebee
    private isPlainError(
        error: any
    ): error is Error & { code?: string; type?: string; detail?: string; displayMessage?: string } {
        return (
            !!error && !!error.message && !error.checkpoints && !error.chargebeeWrapperVersion && !Array.isArray(error)
        );
    }

    private formatError(error: any) {
        if (this.isPlainError(error)) {
            return {
                message: error.message,
                stack: error.stack,
                name: error.name,
                code: error.code,
                type: error.type,
                detail: error.detail,
                displayMessage: error.displayMessage,
            };
        }

        return error;
    }
}

let messageBus: MessageBus | null = null;

export function createMessageBus(props: ParentMessagesProps) {
    const parentMessages = new MessageBus(props);
    parentMessages.initialize();

    messageBus = parentMessages;

    return parentMessages;
}

export function getMessageBus(): MessageBus {
    if (!messageBus) {
        throw new Error('MessageBus is not initialized');
    }

    return messageBus;
}
