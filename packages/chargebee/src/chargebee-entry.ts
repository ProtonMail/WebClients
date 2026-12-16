import { IDEAL_WERO_BRAND_NAME } from '../lib/constants';
import {
    type ChargebeeCssVariable,
    type ChargebeeCssVariables,
    sanitizeChargebeeCssVariables,
} from '../lib/css-variables';
import { getApplePayCapabilities } from '../lib/getApplePayCapabilities';
import { getCanMakePaymentsWithActiveCard } from '../lib/getCanMakePaymentsWithActiveCard';
import { loadApplePaySdk } from '../lib/loadApplePaySdk';
import { isCheckoutComPaymentIntent } from '../lib/payment-intent';
import type {
    AuthorizedPaymentIntent,
    CbCardConfig,
    CbIframeConfig,
    DirectDebitCustomer,
    FormValidationErrors,
    MessageBusResponse,
    PaymentIntent,
} from '../lib/types';
import { createChargebee, getChargebeeInstance, pollUntilLoaded, wait } from './chargebee';
import { addCheckpoint, getHiddenFor, getLastCheckpointName } from './checkpoints';
import { getConfiguration, setConfiguration } from './configuration';
import type {
    ChangeRenderModeEvent,
    ChargebeeSubmitEvent,
    DirectDebitSubmitEvent,
    OnChangeRenderModeHandler,
    OnDirectDebitSubmitHandler,
    OnGetBinHandler,
    OnSetApplePayPaymentIntentHandler,
    OnSetGooglePayPaymentIntentHandler,
    OnSetIdealPaymentIntentHandler,
    OnSetPaypalPaymentIntentHandler,
    OnUpdateFieldsHandler,
    OnValidateFormHandler,
    OnVerifySavedCardHandler,
    SetApplePayPaymentIntentEvent,
    SetGooglePayPaymentIntentEvent,
    SetIdealPaymentIntentEvent,
    SetPaypalPaymentIntentEvent,
} from './message-bus';
import { createMessageBus, getMessageBus } from './message-bus';
import applePayTemplateString from './templates/apple-pay.html?raw';
import cardTemplateString from './templates/card.html?raw';
import googlePayTemplateString from './templates/google-pay.html?raw';
import idealTemplateString from './templates/ideal.html?raw';
import paypalTemplateString from './templates/paypal.html?raw';
import warningIcon from './templates/warningicon.html?raw';
import { trackFocus } from './ui-utils';

export const FALLBACK_EMAIL: string = 'fallback@payments.protontech.ch';

/**
 * Chargebee sometimes fails with a value that has no message — production has seen a plain `false`.
 * Sentry shows all of those as "Error thrown without a message". Naming the value and the step
 * keeps them apart.
 */
export function toReportableError(error: any, stage?: string): any {
    const stageSuffix = stage === undefined ? '' : ` at "${stage}"`;

    if (typeof error?.message === 'string' && error.message !== '') {
        return error;
    }

    const maxLength = 200;
    const describe = () => {
        if (error === null || error === undefined || typeof error !== 'object') {
            return `${typeof error} ${String(error).slice(0, maxLength)}`;
        }

        return `object with keys [${Object.keys(error).join(', ')}]`;
    };

    return new Error(`Chargebee threw a value without a message${stageSuffix}: ${describe()}`);
}

const TIMEOUT_POLL_STEP = 500;

class ChargebeeStageTimeoutError extends Error {
    constructor(
        public readonly stage: string,
        public readonly elapsedMs: number
    ) {
        super(`Chargebee "${stage}" did not complete within ${elapsedMs}ms`);
        this.name = 'ChargebeeStageTimeoutError';
    }
}

/**
 * Chargebee's promises can hang forever when whatever they wait for never arrives. Without a limit,
 * all we learn is that setup stalled, not which step did.
 *
 * The limit is measured by the clock, not by one timer, for the same reason `pollUntilLoaded` is:
 * browsers fire timers late in hidden or offscreen frames, so a single `setTimeout` can arrive
 * minutes after it was asked for and the outer setup limit trips first.
 */
async function withTimeout<T>(promise: Promise<T>, stage: string, ms: number): Promise<T> {
    let completed = false;
    const tracked = Promise.resolve(promise).finally(() => {
        completed = true;
    });

    const rejectAfterDeadline = async (): Promise<T> => {
        const start = Date.now();
        while (!completed && Date.now() - start < ms) {
            await wait(TIMEOUT_POLL_STEP);
        }

        if (completed) {
            return tracked;
        }

        const elapsedMs = Date.now() - start;
        addCheckpoint(`${stage}_timed_out`, { ms, elapsedMs, hiddenFor: getHiddenFor() });
        throw new ChargebeeStageTimeoutError(stage, elapsedMs);
    };

    return Promise.race([tracked, rejectAfterDeadline()]);
}

const CARD_COMPONENTS_TIMEOUT = 20000;
const CARD_MOUNT_TIMEOUT = 20000;

let walletButtonObserver: ResizeObserver | undefined;

/**
 * Scales a wallet button to the height of our own buttons. Apple Pay and Google Pay draw at their own fixed
 * height (40-44px) and offer no way to go lower, so the drawn height is measured and scaled down.
 * @param selector - The container the wallet button is mounted in.
 */
function fitWalletButtonHeight(selector: string) {
    walletButtonObserver?.disconnect();
    walletButtonObserver = undefined;

    const container = document.querySelector<HTMLElement>(selector);
    const button = container?.firstElementChild;
    if (!container || !(button instanceof HTMLElement) || typeof ResizeObserver === 'undefined') {
        return;
    }

    const fit = () => {
        const { marginTop, marginBottom } = getComputedStyle(button);
        const drawnHeight = button.offsetHeight + parseFloat(marginTop) + parseFloat(marginBottom);
        if (drawnHeight > 0) {
            container.style.setProperty('--wallet-button-height', String(drawnHeight));
            container.style.transformOrigin = `left ${-parseFloat(marginTop)}px`;
        }
    };

    fit();
    walletButtonObserver = new ResizeObserver(() => requestAnimationFrame(fit));
    walletButtonObserver.observe(button);
}

function getChargebeeFormWrapper(): HTMLElement {
    const chargebeeFormWrapper = document.getElementById('chargebee-form-wrapper');
    if (!chargebeeFormWrapper) {
        throw new Error('Chargebee form wrapper not found');
    }

    return chargebeeFormWrapper;
}

function setTemplate(template: string) {
    getChargebeeFormWrapper().innerHTML = template;
}

function getCssVariable(name: ChargebeeCssVariable): string {
    const root = document.documentElement;
    const value = getComputedStyle(root).getPropertyValue(name);
    return value;
}

function setCssVariables(cssVariablesOverride?: ChargebeeCssVariables) {
    const cssVariablesFromConfiguration = (getConfiguration() as CbCardConfig).cssVariables;
    const cssVariablesInput = cssVariablesOverride ?? cssVariablesFromConfiguration;
    const cssVariables = sanitizeChargebeeCssVariables(cssVariablesInput);

    const root = document.documentElement;
    for (const [key, value] of Object.entries(cssVariables)) {
        root.style.setProperty(key, value);
    }
}

function hideError(element: HTMLDivElement) {
    element.innerHTML = '';
}

function renderError(element: HTMLDivElement, error: string) {
    element.innerHTML = warningIcon;

    const errorSpan = document.createElement('span');
    errorSpan.textContent = error;
    element.appendChild(errorSpan);
}

function getTranslation(key: keyof CbCardConfig['translations']): string {
    const translations = (getConfiguration() as CbCardConfig).translations;
    return translations[key];
}

/** The labels of the expanded mode. They are placed by the grid of the expanded mode, so the order does not matter. */
function renderExpandedLabels(cardInputElement: HTMLDivElement, enabled: boolean) {
    for (const label of cardInputElement.querySelectorAll('.cb-input-label')) {
        label.remove();
    }

    if (!enabled) {
        return;
    }

    // The labels are placed with the grid areas of the expanded mode. The area is set here and not in the stylesheet,
    // which is purged of the selectors that the templates do not use.
    const labels = [
        { area: 'number-label', field: 'card-number', translation: 'cardNumberLabel' },
        { area: 'expiry-label', field: 'card-expiry', translation: 'cardExpiryLabel' },
        { area: 'cvc-label', field: 'card-cvc', translation: 'cardCvcLabel' },
    ] as const;

    for (const { area, field, translation } of labels) {
        const label = document.createElement('label');
        label.classList.add('cb-input-label');
        label.htmlFor = field;
        label.style.gridArea = area;
        label.textContent = getTranslation(translation);
        cardInputElement.appendChild(label);
    }
}

function setCardFormRenderMode() {
    const renderMode = (getConfiguration() as CbCardConfig).renderMode;

    const cardInputElement = document.querySelector('.card-input') as HTMLDivElement;
    cardInputElement.classList.remove('card-input--one-line');
    cardInputElement.classList.remove('card-input--two-line');
    cardInputElement.classList.remove('card-input--expanded');
    cardInputElement.classList.add(`card-input--${renderMode}`);

    renderExpandedLabels(cardInputElement, renderMode === 'expanded');
}

function getSharedOptions() {
    return {
        style: {
            base: {
                '::placeholder': {
                    color: getCssVariable('--field-placeholder-color'),
                },
                '::selection': {
                    color: getCssVariable('--selection-text-color'),
                    background: getCssVariable('--selection-background-color'),
                },
                ':focus': {
                    color: getCssVariable('--field-focus-text-color'),
                },
                color: getCssVariable('--field-text-color'),
            },
            invalid: {
                color: 'inherit',
            },
        },
    } as any;
}

async function renderCreditCardForm() {
    setTemplate(cardTemplateString);
    setCardFormRenderMode();
    setCssVariables();

    const cbInstance = getChargebeeInstance();

    await withTimeout(cbInstance.load('components'), 'card_load_components', CARD_COMPONENTS_TIMEOUT);
    addCheckpoint('card_loaded_components');

    const fontFamily =
        "'Inter',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Oxygen-Sans,Ubuntu,Cantarell,'Helvetica Neue',sans-serif";

    const cardComponent = cbInstance.createComponent('card', {
        icon: false,
        classes: {
            focus: 'focus',
            invalid: 'invalid',
            empty: 'empty',
            complete: 'complete',
        },
        // Avoid loading fonts from external sources, hence
        // todo: load fonts from the local instance of frontend
        // fonts: ['https://fonts.googleapis.com/css2?family=Inter&display=swap'],
        style: {
            fontFamily,
        },
    });

    const sharedOptions = getSharedOptions();
    sharedOptions.style.base.fontFamily = fontFamily;

    const numberSelector = '#card-number';
    const number = cardComponent
        .createField('number', {
            placeholder: getTranslation('cardNumberPlaceholder'),
            ...sharedOptions,
        })
        .at(numberSelector);
    trackFocus(numberSelector, number);

    const expirySelector = '#card-expiry';
    const expiry = cardComponent
        .createField('expiry', {
            ...sharedOptions,
            placeholder: getTranslation('cardExpiryPlaceholder'),
        })
        .at(expirySelector);
    trackFocus(expirySelector, expiry);

    const cvcSelector = '#card-cvc';
    const cvc = cardComponent
        .createField('cvv', {
            placeholder: getTranslation('cardCvcPlaceholder'),
            ...sharedOptions,
        })
        .at(cvcSelector);
    trackFocus(cvcSelector, cvc);

    const mountTimeout = await withTimeout(cardComponent.mount(), 'card_mount', CARD_MOUNT_TIMEOUT).then(
        () => {
            addCheckpoint('card_mounted');
            return null;
        },
        (error: any) => {
            if (error instanceof ChargebeeStageTimeoutError) {
                return error;
            }

            throw error;
        }
    );

    function validateFormWithoutRendering(): FormValidationErrors {
        const errors = [];

        if (!number.status.isValid) {
            const message = getTranslation('invalidCardNumberMessage');

            errors.push({
                message,
                error: 'INVALID_CARD_NUMBER',
            });
        }

        if (!expiry.status.isValid) {
            const message = getTranslation('invalidCardExpiryMessage');

            errors.push({
                message,
                error: 'INVALID_EXPIRATION_DATE',
            });
        }

        if (!cvc.status.isValid) {
            const message = getTranslation('invalidCardCvcMessage');

            errors.push({
                message,
                error: 'INVALID_CVC',
            });
        }

        return errors.length === 0 ? null : errors;
    }

    function renderIconErrors(errors: { message: string; error: string }[] | null) {
        const iconErrorSelector = '.icon-error';
        const iconErrorElements = document.querySelectorAll(iconErrorSelector);
        for (const iconErrorElement of iconErrorElements) {
            iconErrorElement.remove();
        }

        const renderMode = (getConfiguration() as CbCardConfig).renderMode;
        if (renderMode === 'one-line' || !errors || errors.length === 0) {
            return;
        }

        for (const error of errors) {
            const inputElement = (() => {
                switch (error.error) {
                    case 'INVALID_CARD_NUMBER':
                        return document.querySelector(numberSelector) as HTMLDivElement;
                    case 'INVALID_EXPIRATION_DATE':
                        return document.querySelector(expirySelector) as HTMLDivElement;
                    case 'INVALID_CVC':
                        return document.querySelector(cvcSelector) as HTMLDivElement;
                    default:
                        return null;
                }
            })();

            if (!inputElement) {
                continue;
            }

            const iconErrorElement = document.createElement('div');
            iconErrorElement.classList.add('icon-error');
            iconErrorElement.innerHTML = warningIcon;
            inputElement.appendChild(iconErrorElement);
        }
    }

    function renderErrors(errors: { message: string; error: string }[] | null) {
        renderIconErrors(errors);

        const numberErrorElement = document.querySelector('#card-number-error') as HTMLDivElement;
        const expiryErrorElement = document.querySelector('#card-expiry-error') as HTMLDivElement;
        const cvcErrorElement = document.querySelector('#card-cvc-error') as HTMLDivElement;

        const errorElements = [numberErrorElement, expiryErrorElement, cvcErrorElement];
        for (const errorElement of errorElements) {
            hideError(errorElement);
        }

        if (!errors || errors.length === 0) {
            return;
        }

        const error = errors[0];
        switch (error.error) {
            case 'INVALID_CARD_NUMBER':
                renderError(numberErrorElement, error.message);
                break;
            case 'INVALID_EXPIRATION_DATE':
                renderError(expiryErrorElement, error.message);
                break;
            case 'INVALID_CVC':
                renderError(cvcErrorElement, error.message);
                break;
            default:
                break;
        }
    }

    let hasEventListeners = false;
    function enableFormValidation() {
        const errors = validateFormWithoutRendering();
        renderErrors(errors);

        if (!hasEventListeners) {
            cardComponent.on('change', () => {
                const errors = validateFormWithoutRendering();
                renderErrors(errors);
            });

            hasEventListeners = true;
        }

        return errors;
    }

    type ThreeDsAdditionalData = {
        billingAddress: {
            countryCode: string;
            zip?: string;
        };
        email: string;
    };

    function getAdditionalData({
        countryCode,
        zip,
        paymentIntent,
    }: ThreeDsAdditionalData['billingAddress'] & { paymentIntent: PaymentIntent }): ThreeDsAdditionalData {
        const additionalData: ThreeDsAdditionalData = {
            billingAddress: {
                countryCode,
            },
            email: paymentIntent.email ?? FALLBACK_EMAIL,
        };

        const countiesWithZip = ['US', 'CA'];
        if (countiesWithZip.includes(countryCode)) {
            additionalData.billingAddress.zip = zip;
        }

        return additionalData;
    }

    function handleSubmit({ paymentIntent, zip, countryCode, correlationId }: ChargebeeSubmitEvent): void {
        addCheckpoint('card_submit');

        const messageBus = getMessageBus();

        const errors = enableFormValidation();
        if (errors) {
            messageBus.sendFormValidationErrorMessage(errors, correlationId);
            return;
        }

        const additionalData = getAdditionalData({ countryCode, zip, paymentIntent });

        cardComponent
            .authorizeWith3ds(paymentIntent, additionalData, {
                challenge: (url: string) => {
                    addCheckpoint('card_3ds_challenge');
                    messageBus.send3dsChallengeMessage(
                        {
                            url,
                        },
                        correlationId
                    );
                },
            })
            .then((authorizedPaymentIntent: AuthorizedPaymentIntent) => {
                addCheckpoint('card_success');
                messageBus.send3dsSuccessMessage(
                    {
                        authorized: true,
                        authorizedPaymentIntent,
                    },
                    correlationId
                );
            })
            .catch((error: any) => {
                addCheckpoint('card_failure');
                messageBus.send3dsFailedMessage(error, correlationId);
            });
    }

    getMessageBus().onSubmit = handleSubmit;

    const onGetBinHandler: OnGetBinHandler = async (_, sendResponseToParent) => {
        try {
            const data = cardComponent.getBinData();
            sendResponseToParent({
                status: 'success',
                data,
            });
        } catch (error: any) {
            sendResponseToParent({
                status: 'failure',
                error,
                data: {
                    origin: window?.location?.origin,
                    errorMessage: 'Failed to get BIN data',
                },
            });
        }
    };
    getMessageBus().onGetBin = onGetBinHandler;

    const onValidateFormHandler: OnValidateFormHandler = async (_, sendResponseToParent) => {
        const errors = enableFormValidation();
        sendResponseToParent({
            status: 'success',
            data: errors,
        });
    };
    getMessageBus().onValidateForm = onValidateFormHandler;

    const onChangeRenderMode: OnChangeRenderModeHandler = async (
        event: ChangeRenderModeEvent,
        sendResponseToParent
    ) => {
        const { renderMode } = event;
        const configuration = getConfiguration() as CbCardConfig;
        setConfiguration({
            ...configuration,
            renderMode,
        });

        setCardFormRenderMode();

        sendResponseToParent({
            status: 'success',
            data: {},
        });
    };
    getMessageBus().onChangeRenderMode = onChangeRenderMode;

    const onUpdateFields: OnUpdateFieldsHandler = async (event, sendResponseToParent) => {
        const { cssVariables } = event;
        setCssVariables(cssVariables);
        cardComponent.update(getSharedOptions());
        sendResponseToParent({
            status: 'success',
            data: {},
        });
    };
    getMessageBus().onUpdateFields = onUpdateFields;

    if (mountTimeout) {
        getMessageBus().sendUnhandledErrorMessage(mountTimeout, 'card_mount_timed_out');
    }
}

async function renderPaypal() {
    setTemplate(paypalTemplateString);

    const paypalHandler = await getChargebeeInstance().load('paypal');
    addCheckpoint('paypal_loaded');

    const handlePaypalPayment = () => {
        paypalHandler
            .handlePayment({
                success: (result: AuthorizedPaymentIntent) => {
                    addCheckpoint('paypal_payment_success');
                    getMessageBus().sendPaypalAuthorizedMessage({
                        paymentIntent: result,
                    });
                },
                error: (_: PaymentIntent, error: any) => {
                    addCheckpoint('paypal_payment_failed');
                    getMessageBus().sendPaypalFailedMessage(error);
                },
                click: () => {
                    addCheckpoint('paypal_clicked');
                    getMessageBus().sendPaypalClickedMessage();
                },
                cancel: () => {
                    addCheckpoint('paypal_cancelled');
                    getMessageBus().sendPaypalCancelledMessage();
                },
            })
            .catch(() => {});
    };

    const handleSetPaypalPaymentIntent = async (
        event: SetPaypalPaymentIntentEvent
    ): Promise<MessageBusResponse<void>> => {
        try {
            const { paymentIntent } = event;
            paypalHandler.setPaymentIntent(paymentIntent);
            addCheckpoint('paypal_set_payment_intent');

            const defaultPaypalButtonHeight = 36;
            const height = event.paypalButtonHeight ?? defaultPaypalButtonHeight;
            await paypalHandler.mountPaymentButton('#paypal-button', {
                style: {
                    height,
                },
            });

            void handlePaypalPayment();

            return {
                status: 'success',
                data: undefined,
            };
        } catch (error) {
            return {
                status: 'failure',
                error,
            };
        }
    };

    const onSetPaypalPaymentIntent: OnSetPaypalPaymentIntentHandler = async (event, sendResponseToParent) => {
        const response = await handleSetPaypalPaymentIntent(event);
        sendResponseToParent(response);
    };

    getMessageBus().onSetPaypalPaymentIntent = onSetPaypalPaymentIntent;
}

async function renderIdeal() {
    setTemplate(idealTemplateString);

    const cbInstance = getChargebeeInstance();
    await cbInstance.load('ideal');
    addCheckpoint('ideal_loaded');

    let currentPaymentIntent: PaymentIntent | null = null;
    let userName = '';
    let userEmail = '';

    const handleIdealPayment = () => {
        addCheckpoint('ideal_clicked');
        getMessageBus().sendIdealClickedMessage();

        cbInstance
            .handlePayment('ideal', {
                paymentIntent: () => Promise.resolve(currentPaymentIntent),
                paymentInfo: {
                    userName,
                    userEmail,
                },
                callbacks: {
                    success: (result: AuthorizedPaymentIntent) => {
                        addCheckpoint('ideal_payment_success');
                        getMessageBus().sendIdealAuthorizedMessage({
                            paymentIntent: result,
                        });
                    },
                    error: (_: PaymentIntent, error: any) => {
                        addCheckpoint('ideal_payment_failed');
                        getMessageBus().sendIdealFailedMessage(error);
                    },
                    cancel: () => {
                        addCheckpoint('ideal_cancelled');
                        getMessageBus().sendIdealCancelledMessage();
                    },
                },
            })
            .catch((error: any) => {
                addCheckpoint('ideal_payment_failed');
                getMessageBus().sendIdealFailedMessage(error);
            });
    };

    const handleSetIdealPaymentIntent = async (
        event: SetIdealPaymentIntentEvent
    ): Promise<MessageBusResponse<void>> => {
        try {
            currentPaymentIntent = event.paymentIntent;

            userName = event.userName;
            userEmail = currentPaymentIntent?.email || FALLBACK_EMAIL;

            const button = document.querySelector<HTMLButtonElement>('#ideal-button');
            if (!button) {
                return {
                    status: 'failure',
                    error: { message: 'CB ideal: button element not found' },
                };
            }

            button.innerText = event.buttonLabel ?? `Pay with ${IDEAL_WERO_BRAND_NAME}`;
            button.onclick = handleIdealPayment;
            button.disabled = false;
            addCheckpoint('ideal_set_payment_intent');

            return {
                status: 'success',
                data: undefined,
            };
        } catch (error) {
            return {
                status: 'failure',
                error,
            };
        }
    };

    const onSetIdealPaymentIntent: OnSetIdealPaymentIntentHandler = async (event, sendResponseToParent) => {
        const response = await handleSetIdealPaymentIntent(event);
        sendResponseToParent(response);
    };

    getMessageBus().onSetIdealPaymentIntent = onSetIdealPaymentIntent;
}

async function renderSavedCard() {
    const cbInstance = getChargebeeInstance();
    const threeDSHandler = await cbInstance.load3DSHandler();
    addCheckpoint('saved_card_loaded');
    const messageBus = getMessageBus();

    const onVerifySavedCard: OnVerifySavedCardHandler = async ({ correlationId, paymentIntent }) => {
        delete (paymentIntent as any).gateway_account_id;

        threeDSHandler.setPaymentIntent(paymentIntent);

        const paymentInfo = isCheckoutComPaymentIntent(paymentIntent)
            ? { additionalData: { paymentType: undefined } }
            : undefined;

        threeDSHandler
            .handleCardPayment(paymentInfo, {
                challenge: (url: string) => {
                    addCheckpoint('saved_card_3ds_challenge');
                    messageBus.send3dsRequiredForSavedCardMessage({ url }, correlationId);
                },
            })
            .then((authorizedPaymentIntent: AuthorizedPaymentIntent) => {
                addCheckpoint('saved_card_success');
                messageBus.sendSavedCardVerificationSuccessMessage(
                    {
                        authorized: true,
                        authorizedPaymentIntent,
                    },
                    correlationId
                );
            })
            .catch((error: any) => {
                addCheckpoint('saved_card_failure');
                messageBus.sendSavedCardVerificationFailureMessage(error, correlationId);
            });
    };

    getMessageBus().onVerifySavedCard = onVerifySavedCard;
}

export function formatCustomer(customer: DirectDebitCustomer) {
    const countryCode = customer.countryCode || null;
    const addressLine1 = customer.addressLine1 || null;

    const customerCommon = {
        email: customer.email,
        billingAddress: {
            countryCode,
            addressLine1,
        },
    };

    const formattedCustomer =
        customer.customerNameType === 'company'
            ? {
                  ...customerCommon,
                  company: customer.company,
              }
            : {
                  ...customerCommon,
                  firstName: customer.firstName,
                  lastName: customer.lastName,
              };

    return formattedCustomer;
}

async function renderDirectDebit() {
    const cbInstance = getChargebeeInstance();
    const directDebitHandler = await cbInstance.load('direct_debit');
    addCheckpoint('direct_debit_loaded');
    const messageBus = getMessageBus();

    const onSubmitDirectDebit: OnDirectDebitSubmitHandler = async (
        { customer, bankAccount, paymentIntent }: DirectDebitSubmitEvent,
        sendResponseToParent
    ) => {
        addCheckpoint('direct_debit_submit');

        directDebitHandler.setPaymentIntent(paymentIntent);

        const payload = {
            bankAccount,
            customer: formatCustomer(customer),
        };

        directDebitHandler.handlePayment(payload, {
            success: (data: AuthorizedPaymentIntent) => {
                addCheckpoint('direct_debit_success');
                sendResponseToParent({
                    status: 'success',
                    data,
                });
            },
            error: (error: any) => {
                addCheckpoint('direct_debit_failure');
                sendResponseToParent({
                    status: 'failure',
                    error,
                });
            },
        });
    };

    messageBus.onDirectDebitSubmit = onSubmitDirectDebit;
}

async function renderApplePay() {
    setTemplate(applePayTemplateString);

    await loadApplePaySdk();

    const applePayHandler = await getChargebeeInstance().load('apple-pay');
    addCheckpoint('apple_pay_loaded');

    const handleApplePayPayment = () => {
        applePayHandler
            .handlePayment({
                success: (result: AuthorizedPaymentIntent) => {
                    addCheckpoint('apple_pay_payment_success');
                    getMessageBus().sendApplePayAuthorizedMessage({
                        paymentIntent: result,
                    });
                },
                error: (_: PaymentIntent, error: any) => {
                    addCheckpoint('apple_pay_payment_failed');
                    getMessageBus().sendApplePayFailedMessage(error);
                },
                click: () => {
                    addCheckpoint('apple_pay_clicked');
                    getMessageBus().sendApplePayClickedMessage();
                },
                cancel: () => {
                    addCheckpoint('apple_pay_cancelled');
                    getMessageBus().sendApplePayCancelledMessage();
                },
            })
            .catch(() => {});
    };

    const handleSetApplePayPaymentIntent = async (
        event: SetApplePayPaymentIntentEvent
    ): Promise<MessageBusResponse<void>> => {
        try {
            const { paymentIntent } = event;
            applePayHandler.setPaymentIntent(paymentIntent);
            addCheckpoint('apple_pay_set_payment_intent');

            /**
             * default options are:
             * {
             *   locale: 'en_US',
             *   buttonColor: ApplePayButtonColor.BLACK,
             *   buttonType: ApplePayButtonType.PLAIN,
             * }
             *
             * See ApplePayMountOptions in the attached *.md file for details.
             */
            const options = {};
            await applePayHandler.mountPaymentButton('#apple-pay-button', options);
            fitWalletButtonHeight('#apple-pay-button');

            void handleApplePayPayment();

            return {
                status: 'success',
                data: undefined,
            };
        } catch (error) {
            addCheckpoint('apple_pay_mount_failed', { code: (error as any)?.code });

            return {
                status: 'failure',
                error,
            };
        }
    };

    const onSetApplePayPaymentIntent: OnSetApplePayPaymentIntentHandler = async (event, sendResponseToParent) => {
        const response = await handleSetApplePayPaymentIntent(event);
        sendResponseToParent(response);
    };

    getMessageBus().onSetApplePayPaymentIntent = onSetApplePayPaymentIntent;
}

async function renderGooglePay() {
    setTemplate(googlePayTemplateString);

    const googlePayHandler = await getChargebeeInstance().load('google-pay');
    addCheckpoint('google_pay_loaded');

    const handleGooglePayPayment = () => {
        googlePayHandler
            .handlePayment({
                success: (result: AuthorizedPaymentIntent) => {
                    addCheckpoint('google_pay_payment_success');
                    getMessageBus().sendGooglePayAuthorizedMessage({
                        paymentIntent: result,
                    });
                },
                error: (_: PaymentIntent, error: any) => {
                    addCheckpoint('google_pay_payment_failed');
                    getMessageBus().sendGooglePayFailedMessage(error);
                },
                click: () => {
                    addCheckpoint('google_pay_clicked');
                    getMessageBus().sendGooglePayClickedMessage();
                },
                cancel: () => {
                    addCheckpoint('google_pay_cancelled');
                    getMessageBus().sendGooglePayCancelledMessage();
                },
                challenge: (url: string) => {
                    addCheckpoint('google_pay_3ds_challenge');
                    getMessageBus().send3dsChallengeMessage({ url });
                },
            })
            .catch(() => {});
    };

    const handleSetGooglePayPaymentIntent = async (
        event: SetGooglePayPaymentIntentEvent
    ): Promise<MessageBusResponse<void>> => {
        try {
            const { paymentIntent } = event;
            googlePayHandler.setPaymentIntent(paymentIntent);
            addCheckpoint('google_pay_set_payment_intent');

            /**
             * https://developers.google.com/pay/api/web/guides/resources/customize
             */
            const options = {
                buttonColor: 'black', // todo: make it computed depending on light/dark mode
                buttonRadius: 8,
                buttonSizeMode: 'fill',
            };
            await googlePayHandler.mountPaymentButton('#google-pay-button', options);
            fitWalletButtonHeight('#google-pay-button');

            void handleGooglePayPayment();

            return {
                status: 'success',
                data: undefined,
            };
        } catch (error) {
            return {
                status: 'failure',
                error,
            };
        }
    };

    const onSetGooglePayPaymentIntent: OnSetGooglePayPaymentIntentHandler = async (event, sendResponseToParent) => {
        const response = await handleSetGooglePayPaymentIntent(event);
        sendResponseToParent(response);
    };

    getMessageBus().onSetGooglePayPaymentIntent = onSetGooglePayPaymentIntent;
}

async function cbInit() {
    if (getConfiguration().paymentMethodType === 'card') {
        addCheckpoint('rendering_card');
        await renderCreditCardForm();
    } else if (getConfiguration().paymentMethodType === 'paypal') {
        addCheckpoint('rendering_paypal');
        await renderPaypal();
    } else if (getConfiguration().paymentMethodType === 'saved-card') {
        addCheckpoint('rendering_saved_card');
        await renderSavedCard();
    } else if (getConfiguration().paymentMethodType === 'direct-debit') {
        addCheckpoint('rendering_direct_debit');
        await renderDirectDebit();
    } else if (getConfiguration().paymentMethodType === 'apple-pay') {
        addCheckpoint('rendering_apple_pay');
        await renderApplePay();
    } else if (getConfiguration().paymentMethodType === 'google-pay') {
        addCheckpoint('rendering_google_pay');
        await renderGooglePay();
    } else if (getConfiguration().paymentMethodType === 'ideal') {
        addCheckpoint('rendering_ideal');
        await renderIdeal();
    }

    addCheckpoint('rendered');
}

async function setConfigurationAndCreateChargebee(configuration: CbIframeConfig) {
    addCheckpoint('chargebee.checking');
    await pollUntilLoaded();
    addCheckpoint('chargebee_loaded');

    setConfiguration(configuration);
    addCheckpoint('configuration_set');
    const cbInstance = createChargebee({
        site: configuration.site,
        publishableKey: configuration.publishableKey,
        domain: configuration.domain,
    });

    addCheckpoint('instance_created');

    await cbInit();

    return cbInstance;
}

/**
 * Last resort for a step that neither finishes nor fails. Every limit inside is shorter, so getting
 * here means something hung. The step it hung at is the only useful part, so it goes in the message
 * and each one becomes its own Sentry issue.
 */
const INITIALIZE_TIMEOUT = 90000;

export async function initialize() {
    try {
        addCheckpoint('initialize_started', {
            origin: window?.location?.origin,
        });

        let promiseResolve!: (value: unknown) => void;
        let promiseReject!: (reason?: any) => void;
        const cbInstancePromise = new Promise<any>((resolve, reject) => {
            promiseResolve = resolve;
            promiseReject = reject;
        });

        // Whether the promise above can still hand an error to the catch at the bottom.
        let settled = false;

        const rejectTimeout = setTimeout(() => {
            const stalledAt = getLastCheckpointName();
            addCheckpoint('initialize_timed_out', { stalledAt, hiddenFor: getHiddenFor() });
            settled = true;
            promiseReject(new Error(`Chargebee iframe stalled at "${stalledAt}"`));
        }, INITIALIZE_TIMEOUT);

        createMessageBus({
            onSetConfiguration: async (configuration, sendResponseToParent) => {
                addCheckpoint('set_configuration_started', {
                    correlationId: configuration.correlationId,
                    paymentMethodType: configuration.paymentMethodType,
                    site: configuration.site,
                    domain: configuration.domain,
                    themeType: configuration.themeType,
                });

                try {
                    const cbInstance = await setConfigurationAndCreateChargebee(configuration);
                    clearTimeout(rejectTimeout);
                    settled = true;
                    promiseResolve(cbInstance);
                    sendResponseToParent({
                        status: 'success',
                        data: {},
                    });
                } catch (error: any) {
                    // Not rethrown on purpose: the message bus would report it a second time.
                    const stage = getLastCheckpointName();
                    const reportableError = toReportableError(error, stage);
                    clearTimeout(rejectTimeout);

                    // Only one of these two works at a time. Before the promise finishes,
                    // failing it hands the error to the catch below, which reports it. Afterwards
                    // failing it does nothing, so report here instead — otherwise a second
                    // `set-configuration` can fail with nobody reporting it.
                    if (settled) {
                        getMessageBus().sendUnhandledErrorMessage(reportableError, stage);
                    } else {
                        settled = true;
                        promiseReject(reportableError);
                    }

                    // Best effort. The parent gives up sooner than we do, so it may have
                    // stopped listening. Nothing above depends on this arriving.
                    sendResponseToParent({
                        status: 'failure',
                        error: reportableError,
                    });
                }
            },
            onGetHeight: (_, sendResponseToParent) => {
                addCheckpoint('get_height');
                const extraBottom = 36;

                sendResponseToParent({
                    status: 'success',
                    data: {
                        height: document.body.scrollHeight + extraBottom,
                        extraBottom,
                    },
                });
            },
            onGetCanMakePaymentsWithActiveCard: async ({ applePayCapabilitiesEnabled }, sendResponseToParent) => {
                const canMakePaymentsWithActiveCard = await getCanMakePaymentsWithActiveCard();

                if (!applePayCapabilitiesEnabled) {
                    sendResponseToParent({ status: 'success', data: { canMakePaymentsWithActiveCard } });
                    return;
                }

                const applePayCapabilities = await getApplePayCapabilities();

                sendResponseToParent({
                    status: 'success',
                    data: { canMakePaymentsWithActiveCard, applePayCapabilities },
                });
            },
        });

        return await cbInstancePromise;
    } catch (error: any) {
        const stage = getLastCheckpointName();
        addCheckpoint('initialize_failed', {
            stage,
            errorName: error?.name ?? null,
            errorMessage: error?.message ?? null,
        });
        getMessageBus().sendUnhandledErrorMessage(toReportableError(error, stage), stage);
    }
}
