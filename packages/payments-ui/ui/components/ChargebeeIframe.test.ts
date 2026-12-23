import { StrictMode, createElement } from 'react';

import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';

import { useNotifications } from '@proton/app-context/useNotifications';
import type {
    ChargebeeButtonEvent,
    ChargebeeButtonType,
    PaymentIntent,
    SetButtonPaymentIntentPayload,
} from '@proton/chargebee/lib/types';
import type { ChargebeeIdealProcessorHook } from '@proton/payments-hooks/react-extensions/useChargebeeIdeal';
import { capturePaymentMessage } from '@proton/payments/sentry/capture';
import { InactiveSessionError } from '@proton/shared/lib/api/helpers/errors';
import { createApiError } from '@proton/shared/lib/fetch/ApiError';
import { setLocation } from '@proton/vitest-config/setLocation';

import {
    ChargebeeIframe,
    getIframeUrl,
    getInitializationFailureReason,
    getUnhandledIframeErrorLevel,
    isInitializationFailureReportable,
    useCbIframe,
} from './ChargebeeIframe';

vi.mock('@proton/app-context/useApi', () => ({
    useApi: vi
        .fn()
        .mockReturnValue(vi.fn().mockResolvedValue({ Site: 'site', PublishableKey: 'key', Domain: 'domain' })),
}));

vi.mock('@proton/app-context/useNotifications', () => ({
    useNotifications: vi.fn().mockReturnValue({ createNotification: vi.fn() }),
}));

vi.mock('@proton/theme/ThemeProvider', () => ({
    useTheme: vi.fn().mockReturnValue({ information: {} }),
}));

vi.mock('@proton/payments/sentry/capture', async () => ({
    ...(await vi.importActual<Record<string, unknown>>('@proton/payments/sentry/capture')),
    capturePaymentMessage: vi.fn(),
}));

describe('getIframeUrl', () => {
    beforeAll(() => {
        setLocation('https://account.proton.me');
    });

    it('should return the correct URL', () => {
        const url = getIframeUrl();
        expect(url.href).toEqual('https://account-api.proton.me/payments/v5/forms/cards');
    });

    it('should not be localhost', () => {
        const url = getIframeUrl();
        expect(url.host.includes('localhost')).toEqual(false);
    });
});

describe('getInitializationFailureReason', () => {
    it('should report the parent RPC deadline as a timeout', () => {
        const timeout = {
            type: 'get-height-response',
            correlationId: 'id-1',
            status: 'failure',
            error: 'Timeout exceeded',
        };

        expect(getInitializationFailureReason(timeout)).toBe('timeout');
    });

    it('should report a failure envelope as coming from the iframe', () => {
        const envelope = {
            type: 'set-configuration-response',
            correlationId: 'id-2',
            status: 'failure',
            error: { name: 'ChargebeeError', message: 'Fields never mounted' },
        };

        expect(getInitializationFailureReason(envelope)).toBe('reported-by-iframe');
    });

    it('should not blame the iframe for a plain Error thrown on the parent side', () => {
        expect(getInitializationFailureReason(new Error('Apple Pay session aborted'))).toBe('parent-side-error');
    });
});

describe('isInitializationFailureReportable', () => {
    it('should skip a set-configuration failure because the iframe already reported it', () => {
        const envelope = {
            type: 'set-configuration-response',
            correlationId: 'id-1',
            status: 'failure',
            error: { name: 'Error', message: 'Chargebee script failed to load' },
        };

        expect(isInitializationFailureReportable(envelope)).toBe(false);
    });

    it('should report a set-configuration timeout', () => {
        const timeout = {
            type: 'set-configuration-response',
            correlationId: 'id-1',
            status: 'failure',
            error: 'Timeout exceeded',
        };

        expect(isInitializationFailureReportable(timeout)).toBe(true);
    });

    it('should report a failure envelope from another iframe action', () => {
        const envelope = {
            type: 'set-paypal-payment-intent-response',
            correlationId: 'id-2',
            status: 'failure',
            error: { name: 'ChargebeeError', message: 'Paypal failed' },
        };

        expect(isInitializationFailureReportable(envelope)).toBe(true);
    });

    it.each([
        Object.assign(new Error('No network connection'), { name: 'OfflineError' }),
        Object.assign(new Error('Request timed out'), { name: 'TimeoutError' }),
        Object.assign(new Error('signal is aborted without reason'), { name: 'AbortError' }),
        new TypeError('Failed to fetch'),
    ])('should skip the network error $name', (error) => {
        expect(isInitializationFailureReportable(error)).toBe(false);
    });

    it('should report a parent-side Error', () => {
        expect(isInitializationFailureReportable(new Error('Apple Pay session aborted'))).toBe(true);
    });

    it('should skip a 401 from the API because the session is gone', () => {
        const unauthorized = createApiError(
            'StatusCodeError',
            new Response(null, { status: 401 }),
            {},
            {
                Code: 401,
                Error: 'Invalid access token',
            }
        );

        expect(isInitializationFailureReportable(unauthorized)).toBe(false);
    });

    it('should skip an inactive session after the token refresh failed', () => {
        expect(isInitializationFailureReportable(InactiveSessionError())).toBe(false);
    });

    it('should report another 4xx from the API with a message', () => {
        const unprocessable = createApiError(
            'StatusCodeError',
            new Response(null, { status: 422 }),
            {},
            {
                Code: 422,
                Error: 'Invalid input',
            }
        );

        expect(isInitializationFailureReportable(unprocessable)).toBe(true);
    });
});

describe('getUnhandledIframeErrorLevel', () => {
    it.each(['card_load_components_timed_out', 'card_mount_timed_out', 'initialize_timed_out'])(
        'should report the %s stage as a warning',
        (stage) => {
            expect(getUnhandledIframeErrorLevel(stage)).toBe('warning');
        }
    );

    it.each(['chargebee.load_failed', 'card_loaded_components', 'unknown'])(
        'should report the %s stage as an error',
        (stage) => {
            expect(getUnhandledIframeErrorLevel(stage)).toBe('error');
        }
    );
});

const flushPromises = () => act(() => vi.advanceTimersByTimeAsync(0));

const setup = () => {
    const iframe = document.createElement('iframe');
    document.body.appendChild(iframe);
    const contentWindow = iframe.contentWindow as Window;
    const postMessage = vi.spyOn(contentWindow, 'postMessage').mockImplementation(() => {});

    const { result, unmount } = renderHook(() => useCbIframe());
    result.current.iframeRef.current = iframe;

    const getPostedMessages = () => postMessage.mock.calls.map(([message]) => JSON.parse(message));
    const getPostedMessageTypes = () => getPostedMessages().map(({ type }) => type);

    const postFromIframe = (message: object, source: Window = contentWindow) =>
        window.dispatchEvent(new MessageEvent('message', { source, data: JSON.stringify(message) }));

    const respondTo = (type: string, status: 'success' | 'failure', extra: object = {}) => {
        const { correlationId } = getPostedMessages().findLast((message) => message.type === type);
        postFromIframe({ type: `${type}-response`, correlationId, status, ...extra });
    };
    const respondSuccessTo = (type: string) => respondTo(type, 'success');
    const respondFailureTo = (type: string, extra?: object) => respondTo(type, 'failure', extra);

    return {
        cbIframe: result.current,
        getPostedMessages,
        getPostedMessageTypes,
        postFromIframe,
        respondSuccessTo,
        respondFailureTo,
        unmount,
    };
};

describe('validateCardForm', () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.clearAllTimers();
        vi.useRealTimers();
    });

    it('should wait for the card form setup before validating it', async () => {
        const { cbIframe, getPostedMessageTypes, respondSuccessTo, unmount } = setup();

        cbIframe.notifyIframeLoaded();
        void cbIframe.handles.initializeCreditCard({ renderMode: 'one-line' });
        await flushPromises();
        const validation = cbIframe.handles.validateCardForm();
        await flushPromises();

        expect(getPostedMessageTypes()).toEqual(['set-configuration']);

        respondSuccessTo('set-configuration');
        await flushPromises();

        expect(getPostedMessageTypes()).toEqual(['set-configuration', 'validate-form']);

        respondSuccessTo('validate-form');

        await expect(validation).resolves.toEqual(
            expect.objectContaining({ type: 'validate-form-response', status: 'success' })
        );

        unmount();
    });

    it('should still ask the iframe after the card form setup failed', async () => {
        const { cbIframe, getPostedMessageTypes, respondFailureTo, unmount } = setup();

        cbIframe.notifyIframeLoaded();
        cbIframe.handles.initializeCreditCard({ renderMode: 'one-line' }).catch(() => {});
        await flushPromises();
        void cbIframe.handles.validateCardForm();
        await flushPromises();

        expect(getPostedMessageTypes()).toEqual(['set-configuration']);

        respondFailureTo('set-configuration');
        await flushPromises();

        expect(getPostedMessageTypes()).toEqual(['set-configuration', 'validate-form']);

        unmount();
    });

    it('should wait for the iframe to load and the card form setup to settle before validating it', async () => {
        const { cbIframe, getPostedMessageTypes, respondSuccessTo, unmount } = setup();

        void cbIframe.handles.validateCardForm();
        await flushPromises();

        expect(getPostedMessageTypes()).toEqual([]);

        cbIframe.notifyIframeLoaded();
        void cbIframe.handles.initializeCreditCard({ renderMode: 'one-line' });
        await flushPromises();

        expect(getPostedMessageTypes()).toEqual(['set-configuration']);

        respondSuccessTo('set-configuration');
        await flushPromises();

        expect(getPostedMessageTypes()).toEqual(['set-configuration', 'validate-form']);

        unmount();
    });

    it('should fail the validation when the iframe does not load in time', async () => {
        const { cbIframe, getPostedMessageTypes, unmount } = setup();

        const validation = cbIframe.handles.validateCardForm();
        const rejection = expect(validation).rejects.toEqual({
            type: 'validate-form-response',
            status: 'failure',
            error: 'Timeout exceeded',
        });
        await act(() => vi.advanceTimersByTimeAsync(20000));

        await rejection;
        expect(getPostedMessageTypes()).toEqual([]);

        unmount();
    });

    it('should fail the validation 20s after it was asked even when the card form setup is still running', async () => {
        const { cbIframe, getPostedMessageTypes, unmount } = setup();

        const validation = cbIframe.handles.validateCardForm();
        const rejection = expect(validation).rejects.toEqual({
            type: 'validate-form-response',
            status: 'failure',
            error: 'Timeout exceeded',
        });
        await act(() => vi.advanceTimersByTimeAsync(15000));
        cbIframe.notifyIframeLoaded();
        cbIframe.handles.initializeCreditCard({ renderMode: 'one-line' }).catch(() => {});
        await act(() => vi.advanceTimersByTimeAsync(5000));

        await rejection;
        expect(getPostedMessageTypes()).toEqual(['set-configuration']);

        unmount();
    });

    it('should give the iframe only the time left until 20s after the validation was asked', async () => {
        const { cbIframe, getPostedMessageTypes, respondSuccessTo, unmount } = setup();

        cbIframe.notifyIframeLoaded();
        void cbIframe.handles.initializeCreditCard({ renderMode: 'one-line' });
        const validation = cbIframe.handles.validateCardForm();
        let settled = false;
        validation.catch(() => {}).finally(() => (settled = true));
        await act(() => vi.advanceTimersByTimeAsync(15000));
        respondSuccessTo('set-configuration');
        await flushPromises();

        expect(getPostedMessageTypes()).toEqual(['set-configuration', 'validate-form']);

        await act(() => vi.advanceTimersByTimeAsync(4900));
        expect(settled).toBe(false);
        await act(() => vi.advanceTimersByTimeAsync(200));

        await expect(validation).rejects.toEqual(
            expect.objectContaining({ type: 'validate-form-response', error: 'Timeout exceeded' })
        );

        unmount();
    });

    it('should not wait for a card form setup started before the iframe reloaded', async () => {
        const { cbIframe, getPostedMessageTypes, unmount } = setup();

        cbIframe.notifyIframeLoaded();
        void cbIframe.handles.initializeCreditCard({ renderMode: 'one-line' });
        await flushPromises();
        cbIframe.notifyIframeUnloaded();
        cbIframe.notifyIframeLoaded();

        void cbIframe.handles.validateCardForm();
        await flushPromises();

        expect(getPostedMessageTypes()).toEqual(['set-configuration', 'validate-form']);

        unmount();
    });
});

describe('validateSavedCreditCard', () => {
    const paymentIntent = { id: 'payment-intent-1' } as PaymentIntent;

    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.clearAllTimers();
        vi.useRealTimers();
    });

    it('should wait for the iframe to load and the saved card setup to settle before verifying the card', async () => {
        const { cbIframe, getPostedMessages, getPostedMessageTypes, respondSuccessTo, unmount } = setup();

        void cbIframe.handles.initializeSavedCreditCard();
        await flushPromises();
        const verification = cbIframe.handles.validateSavedCreditCard({ paymentIntent });
        await flushPromises();

        expect(getPostedMessageTypes()).toEqual(['set-configuration']);

        cbIframe.notifyIframeLoaded();
        await flushPromises();

        expect(getPostedMessageTypes()).toEqual(['set-configuration']);

        respondSuccessTo('set-configuration');
        await flushPromises();

        expect(getPostedMessageTypes()).toEqual(['set-configuration', 'chargebee-verify-saved-card']);
        expect(getPostedMessages()[1].paymentIntent).toEqual(paymentIntent);

        respondSuccessTo('chargebee-verify-saved-card');

        await expect(verification).resolves.toEqual(
            expect.objectContaining({ type: 'chargebee-verify-saved-card-response', status: 'success' })
        );

        unmount();
    });

    it('should fail the verification when the iframe does not load in time', async () => {
        const { cbIframe, getPostedMessageTypes, unmount } = setup();
        const { createNotification } = useNotifications();

        const verification = cbIframe.handles.validateSavedCreditCard({ paymentIntent });
        const rejection = expect(verification).rejects.toThrow('Timeout exceeded');
        await act(() => vi.advanceTimersByTimeAsync(20000));

        await rejection;
        expect(getPostedMessageTypes()).toEqual([]);
        expect(createNotification).toHaveBeenCalledWith({ type: 'error', text: 'Timeout exceeded' });

        unmount();
    });

    it('should not wait for a saved card setup started before the iframe reloaded', async () => {
        const { cbIframe, getPostedMessageTypes, unmount } = setup();

        cbIframe.notifyIframeLoaded();
        void cbIframe.handles.initializeSavedCreditCard();
        await flushPromises();
        cbIframe.notifyIframeUnloaded();
        cbIframe.notifyIframeLoaded();

        void cbIframe.handles.validateSavedCreditCard({ paymentIntent });
        await flushPromises();

        expect(getPostedMessageTypes()).toEqual(['set-configuration', 'chargebee-verify-saved-card']);

        unmount();
    });
});

describe('card setup timeout report', () => {
    const CARD_SETUP_TIMEOUT_REPORT = 'Payments: Chargebee iframe failed to initialize (card, timeout)';

    beforeEach(() => {
        vi.useFakeTimers();
        vi.mocked(capturePaymentMessage).mockClear();
    });

    afterEach(() => {
        vi.clearAllTimers();
        vi.useRealTimers();
    });

    const PaymentForm = ({ showCardForm, strictMode }: { showCardForm: boolean; strictMode?: boolean }) => {
        const iframeHandles = useCbIframe();
        if (!showCardForm) {
            return null;
        }

        const cardForm = createElement(ChargebeeIframe, { type: 'card', iframeHandles });
        return strictMode ? createElement(StrictMode, null, cardForm) : cardForm;
    };

    const startCardSetup = async ({ strictMode }: { strictMode?: boolean } = {}) => {
        const view = render(createElement(PaymentForm, { showCardForm: true, strictMode }));
        const iframe = screen.getByTestId('chargebee-iframe') as HTMLIFrameElement;
        vi.spyOn(iframe.contentWindow as Window, 'postMessage').mockImplementation(() => {});

        fireEvent.load(iframe);
        await flushPromises();

        return view;
    };

    const getReportedMessages = () => vi.mocked(capturePaymentMessage).mock.calls.map(([message]) => message);

    it('should report a card setup that never answers while the card form is shown', async () => {
        await startCardSetup();

        await act(() => vi.advanceTimersByTimeAsync(20000));

        expect(getReportedMessages()).toEqual([CARD_SETUP_TIMEOUT_REPORT]);
    });

    it('should not report the card setup once the user switched to another payment method', async () => {
        const { rerender } = await startCardSetup();

        rerender(createElement(PaymentForm, { showCardForm: false }));
        await act(() => vi.advanceTimersByTimeAsync(20000));

        expect(getReportedMessages()).toEqual([]);
    });

    it('should still report the card setup after a StrictMode remount', async () => {
        await startCardSetup({ strictMode: true });

        await act(() => vi.advanceTimersByTimeAsync(20000));

        expect(getReportedMessages()).toEqual([CARD_SETUP_TIMEOUT_REPORT]);
    });
});

describe('ChargebeeIframe color scheme', () => {
    it('should keep the iframe in the light color scheme of its document so the browser does not paint an opaque backdrop on dark pages', () => {
        const CardForm = () => createElement(ChargebeeIframe, { type: 'card', iframeHandles: useCbIframe() });
        render(createElement(CardForm));

        expect(screen.getByTestId('chargebee-iframe').style.colorScheme).toBe('light');
    });
});

describe('ChargebeeIframe per type', () => {
    type IframeProps = Parameters<typeof ChargebeeIframe>[0];

    const buttonTypes = ['paypal', 'apple-pay', 'google-pay', 'ideal'] as const;

    const handleIframeTypes = [
        { type: 'card', handle: 'initializeCreditCard' },
        { type: 'saved-card', handle: 'initializeSavedCreditCard' },
        { type: 'direct-debit', handle: 'initializeDirectDebit' },
    ] as const;

    beforeEach(() => {
        vi.useFakeTimers();
        vi.mocked(capturePaymentMessage).mockClear();
    });

    afterEach(() => {
        vi.clearAllTimers();
        vi.useRealTimers();
    });

    const makeProcessor = () => {
        const processor = {
            iframeLoadedRef: { current: false },
            reset: vi.fn(),
            initialize: vi.fn((_signal: AbortSignal) => {
                processor.loadedWhenInitialized = processor.iframeLoadedRef.current;
                return Promise.resolve();
            }),
            loadedWhenInitialized: undefined as boolean | undefined,
        };
        return processor satisfies Pick<ChargebeeIdealProcessorHook, 'iframeLoadedRef' | 'initialize' | 'reset'>;
    };

    const renderIframe = async (
        type: IframeProps['type'],
        { props, loaded = true }: { props?: Partial<IframeProps>; loaded?: boolean } = {}
    ) => {
        const removeClickListener = vi.fn();
        const onMethodEvent = vi.fn(
            (_type: ChargebeeButtonType, _event: ChargebeeButtonEvent, _callback: () => void) => removeClickListener
        );
        const handles = {
            initializeCreditCard: vi.fn(() => Promise.resolve()),
            initializeSavedCreditCard: vi.fn(() => Promise.resolve()),
            initializeDirectDebit: vi.fn(() => Promise.resolve()),
            getHeight: vi.fn(() => Promise.resolve({ status: 'success', data: { height: 100 } })),
            changeRenderMode: vi.fn(() => Promise.resolve()),
            updateFields: vi.fn(() => Promise.resolve()),
        };
        const iframeHandles = {
            handles,
            events: { onMethodEvent },
            iframeRef: { current: null },
            iframeSrc: 'about:blank',
            iframeLoadedRef: { current: true },
            notifyIframeLoaded: vi.fn(),
            notifyIframeUnloaded: vi.fn(),
        } as unknown as IframeProps['iframeHandles'];
        const processor = makeProcessor();
        const otherProcessors = { chargebeeCard: { reset: vi.fn() }, directDebit: { reset: vi.fn() } };
        const onClick = vi.fn();
        const onInitialized = vi.fn();
        const isButton = buttonTypes.some((buttonType) => buttonType === type);

        const iframe = createElement(ChargebeeIframe, {
            type,
            iframeHandles,
            onClick,
            onInitialized,
            ...(isButton ? { processor } : { chargebeePaypal: processor, ...otherProcessors }),
            ...props,
        } as IframeProps);
        const view = render(iframe);
        if (loaded) {
            fireEvent.load(screen.getByTestId('chargebee-iframe'));
            await flushPromises();
        }

        return {
            ...view,
            handles,
            onMethodEvent,
            iframeHandles,
            processor,
            otherProcessors,
            onClick,
            onInitialized,
            removeClickListener,
        };
    };

    describe.each(buttonTypes)('%s', (type) => {
        it('marks its processor loaded, then initializes it once', async () => {
            const { processor, handles, onInitialized } = await renderIframe(type);

            expect(processor.loadedWhenInitialized).toBe(true);
            expect(processor.initialize).toHaveBeenCalledTimes(1);
            expect(processor.initialize.mock.calls[0][0]).toBeInstanceOf(AbortSignal);
            Object.values(handles).forEach((handle) => {
                if (handle !== handles.getHeight) {
                    expect(handle).not.toHaveBeenCalled();
                }
            });
            expect(onInitialized).toHaveBeenCalledTimes(1);
            expect(capturePaymentMessage).not.toHaveBeenCalled();
        });

        it('forwards its click event and stops listening on unmount', async () => {
            const { onMethodEvent, onClick, removeClickListener, unmount } = await renderIframe(type);

            expect(onMethodEvent).toHaveBeenCalledExactlyOnceWith(type, 'clicked', expect.any(Function));
            const [[, , forwardClick]] = onMethodEvent.mock.calls;
            forwardClick();
            expect(onClick).toHaveBeenCalledTimes(1);

            unmount();

            expect(removeClickListener).toHaveBeenCalledTimes(1);
        });

        it('marks its processor unloaded, aborts the initialization and resets its processor on unmount', async () => {
            const { processor, iframeHandles, unmount } = await renderIframe(type);
            const signal = processor.initialize.mock.calls[0][0];

            unmount();

            expect(processor.iframeLoadedRef.current).toBe(false);
            expect(signal.aborted).toBe(true);
            expect(processor.reset).toHaveBeenCalledTimes(1);
            expect(iframeHandles.notifyIframeUnloaded).toHaveBeenCalledTimes(1);
        });
    });

    describe.each(handleIframeTypes)('$type', ({ type, handle }) => {
        it('initializes through its own iframe handle and no processor', async () => {
            const { handles, processor: chargebeePaypal, onMethodEvent, onInitialized } = await renderIframe(type);

            expect(handles[handle]).toHaveBeenCalledTimes(1);
            expect(chargebeePaypal.initialize).not.toHaveBeenCalled();
            expect(onMethodEvent).not.toHaveBeenCalled();
            expect(onInitialized).toHaveBeenCalledTimes(1);
            expect(capturePaymentMessage).not.toHaveBeenCalled();
        });

        it('resets every form processor it is handed on unmount', async () => {
            const { processor: chargebeePaypal, otherProcessors, iframeHandles, unmount } = await renderIframe(type);

            unmount();

            [chargebeePaypal, ...Object.values(otherProcessors)].forEach(({ reset }) =>
                expect(reset).toHaveBeenCalledTimes(1)
            );
            expect(iframeHandles.notifyIframeUnloaded).toHaveBeenCalledTimes(1);
        });
    });

    it.each([
        { type: 'card', height: '300px', width: '100%', wrapper: 'margin: -8px;' },
        { type: 'saved-card', height: '0px', width: '100%', wrapper: 'display: none;' },
        { type: 'direct-debit', height: '0px', width: '100%', wrapper: 'display: none;' },
        { type: 'paypal', height: '52px', width: '166px', wrapper: 'margin: -8px;' },
        { type: 'apple-pay', height: '52px', width: '100%', wrapper: 'margin: -8px;' },
        { type: 'google-pay', height: '52px', width: '100%', wrapper: 'margin: -8px;' },
        { type: 'ideal', height: '56px', width: '100%', wrapper: 'margin: -8px;' },
    ] as const)('renders the $type iframe at $height x $width', async ({ type, height, width, wrapper }) => {
        await renderIframe(type, { loaded: false });
        const iframe = screen.getByTestId('chargebee-iframe');

        expect([iframe.style.height, iframe.style.width, iframe.parentElement?.getAttribute('style')]).toEqual([
            height,
            width,
            wrapper,
        ]);
    });

    it.each([
        { type: 'paypal', width: 100, expected: '166px' },
        { type: 'paypal', width: 200, expected: '216px' },
        { type: 'paypal', width: '50%', expected: '50%' },
        { type: 'ideal', width: 320, expected: '320px' },
    ] as const)('renders the $type iframe $expected wide for width $width', async ({ type, width, expected }) => {
        await renderIframe(type, { loaded: false, props: { width } });

        expect(screen.getByTestId('chargebee-iframe').style.width).toBe(expected);
    });

    const resetOnUnmountProps = ['chargebeeCard', 'chargebeePaypal', 'directDebit'] as const;

    it.each(handleIframeTypes.flatMap(({ type }) => resetOnUnmountProps.map((notHanded) => ({ type, notHanded }))))(
        'resets on unmount only the processors the $type iframe is handed, without $notHanded',
        async ({ type, notHanded }) => {
            const { processor, otherProcessors, unmount } = await renderIframe(type, {
                props: { [notHanded]: undefined },
            });
            const resets = {
                chargebeeCard: otherProcessors.chargebeeCard.reset,
                chargebeePaypal: processor.reset,
                directDebit: otherProcessors.directDebit.reset,
            };

            unmount();

            expect(resetOnUnmountProps.map((prop) => resets[prop].mock.calls.length)).toEqual(
                resetOnUnmountProps.map((prop) => (prop === notHanded ? 0 : 1))
            );
        }
    );
});

describe('ChargebeeIframe buttons on the wire', () => {
    const buttonTypes: ChargebeeButtonType[] = ['paypal', 'apple-pay', 'google-pay', 'ideal'];
    const buttonEvents: ChargebeeButtonEvent[] = ['authorized', 'failed', 'clicked', 'cancelled'];
    const pairs = buttonTypes.flatMap((t) => buttonEvents.map((e) => ({ t, e })));
    const paymentIntent = { id: 'payment-intent-1' } as PaymentIntent;
    const intentPayloads: Record<ChargebeeButtonType, SetButtonPaymentIntentPayload> = {
        paypal: { paymentIntent },
        'apple-pay': { paymentIntent },
        'google-pay': { paymentIntent },
        ideal: { paymentIntent, userName: 'Jane Doe', buttonLabel: 'Pay with iDEAL' },
    };
    const data = { paymentIntent: { id: 'authorized-intent' } };
    const error = { code: 'payment_declined' };
    const buttonMessage = ({ t, e }: { t: string; e: ChargebeeButtonEvent }) => ({
        type: `${t}-${e}`,
        status: e === 'failed' ? 'failure' : 'success',
        data,
        error,
    });
    const { createNotification } = useNotifications();

    beforeEach(() => {
        vi.useFakeTimers();
        vi.mocked(createNotification).mockClear();
        vi.mocked(capturePaymentMessage).mockClear();
    });

    afterEach(() => {
        vi.clearAllTimers();
        vi.useRealTimers();
    });

    it.each(buttonTypes)('sends the %s configuration', async (t) => {
        const { cbIframe, getPostedMessages, respondSuccessTo } = setup();

        const initialization = cbIframe.handles.initialize(t);
        await flushPromises();

        expect(getPostedMessages()).toEqual([
            {
                type: 'set-configuration',
                correlationId: expect.any(String),
                paymentMethodType: t,
                themeType: 'light',
                site: 'site',
                publishableKey: 'key',
                domain: 'domain',
            },
        ]);

        respondSuccessTo('set-configuration');

        await expect(initialization).resolves.toEqual(expect.objectContaining({ status: 'success' }));
    });

    it.each(buttonTypes)('sends the %s payment intent and resolves on success', async (t) => {
        const { cbIframe, getPostedMessages, respondSuccessTo } = setup();

        const intent = cbIframe.handles.setPaymentIntent(t, intentPayloads[t], new AbortController().signal);

        expect(getPostedMessages()).toEqual([
            { type: `set-${t}-payment-intent`, correlationId: expect.any(String), ...intentPayloads[t] },
        ]);

        respondSuccessTo(`set-${t}-payment-intent`);

        await expect(intent).resolves.toEqual(
            expect.objectContaining({ type: `set-${t}-payment-intent-response`, status: 'success' })
        );
        expect(createNotification).not.toHaveBeenCalled();
    });

    it.each(
        (['paypal', 'google-pay', 'ideal'] as const).flatMap((t) => [
            { t, failure: { message: 'Mount failed' } },
            { t, failure: { code: 'applePayNotSupported' } },
        ])
    )('only notifies on a $t payment intent failure $failure', async ({ t, failure }) => {
        const { cbIframe, respondFailureTo } = setup();

        const intent = cbIframe.handles.setPaymentIntent(t, intentPayloads[t], new AbortController().signal);
        respondFailureTo(`set-${t}-payment-intent`, { error: failure });

        await expect(intent).rejects.toEqual(expect.objectContaining({ status: 'failure', error: failure }));
        expect(createNotification).toHaveBeenCalledTimes(1);
        expect(capturePaymentMessage).not.toHaveBeenCalled();
    });

    it('notifies and reports an Apple Pay payment intent failure', async () => {
        const { cbIframe, respondFailureTo } = setup();
        const failure = { message: 'Mount failed' };

        const intent = cbIframe.handles.setPaymentIntent(
            'apple-pay',
            intentPayloads['apple-pay'],
            new AbortController().signal
        );
        respondFailureTo('set-apple-pay-payment-intent', { error: failure });

        await expect(intent).rejects.toEqual(expect.objectContaining({ error: failure }));
        expect(createNotification).toHaveBeenCalledTimes(1);
        expect(capturePaymentMessage).toHaveBeenCalledExactlyOnceWith(
            'Payments: Apple Pay button failed to mount',
            expect.objectContaining({ level: 'error', component: 'chargebee-iframe' }),
            expect.objectContaining({ error: failure })
        );
    });

    it.each(['applePayNotSupported', 'applePayPaymentsNotAvailable'])(
        'only reports an Apple Pay payment intent failure with %s as info',
        async (code) => {
            const { cbIframe, respondFailureTo } = setup();

            const intent = cbIframe.handles.setPaymentIntent(
                'apple-pay',
                intentPayloads['apple-pay'],
                new AbortController().signal
            );
            respondFailureTo('set-apple-pay-payment-intent', { error: { code } });

            await expect(intent).rejects.toEqual(expect.objectContaining({ error: { code } }));
            expect(createNotification).not.toHaveBeenCalled();
            expect(capturePaymentMessage).toHaveBeenCalledExactlyOnceWith(
                'Payments: Apple Pay unsupported by the browser',
                expect.objectContaining({ level: 'info', component: 'chargebee-iframe' }),
                expect.objectContaining({ error: { code } })
            );
        }
    );

    it.each(buttonTypes)('ignores the failure of a superseded %s payment intent', async (t) => {
        const { cbIframe, getPostedMessages, respondFailureTo } = setup();

        const superseded = cbIframe.handles.setPaymentIntent(t, intentPayloads[t], new AbortController().signal);
        void cbIframe.handles.setPaymentIntent(t, intentPayloads[t], new AbortController().signal);
        const [{ correlationId }] = getPostedMessages();
        respondFailureTo(`set-${t}-payment-intent`, { correlationId, error: { message: 'Mount failed' } });

        await expect(superseded).rejects.toEqual(expect.objectContaining({ correlationId }));
        expect(createNotification).not.toHaveBeenCalled();
        expect(capturePaymentMessage).not.toHaveBeenCalled();
    });

    it.each(buttonTypes)('ties the %s payment intent to the abort signal of the caller', async (t) => {
        const { cbIframe } = setup();
        const controller = new AbortController();
        const settled = vi.fn();

        cbIframe.handles.setPaymentIntent(t, intentPayloads[t], controller.signal).then(settled, settled);
        controller.abort();
        await act(() => vi.advanceTimersByTimeAsync(20000));

        expect(settled).not.toHaveBeenCalled();
    });

    const expectedArgs: Record<ChargebeeButtonEvent, unknown[]> = {
        authorized: [data],
        failed: [error],
        clicked: [],
        cancelled: [],
    };

    it.each(pairs)('delivers $t-$e only to its listener', ({ t, e }) => {
        const { cbIframe, postFromIframe } = setup();
        const listeners = pairs.map((pair) => ({ ...pair, fn: vi.fn() }));
        listeners.forEach((listener) => cbIframe.events.onMethodEvent(listener.t, listener.e, listener.fn));

        postFromIframe(buttonMessage({ t, e }));

        expect(listeners.map(({ fn }) => fn.mock.calls)).toEqual(
            listeners.map((listener) => (listener.t === t && listener.e === e ? [expectedArgs[e]] : []))
        );
    });

    it('stops delivering button events once the listeners are removed', () => {
        const { cbIframe, postFromIframe } = setup();
        const fn = vi.fn();
        pairs.forEach(({ t, e }) => cbIframe.events.onMethodEvent(t, e, fn)());

        pairs.forEach((pair) => postFromIframe(buttonMessage(pair)));

        expect(fn).not.toHaveBeenCalled();
    });

    it('ignores button events from another window', () => {
        const { cbIframe, postFromIframe } = setup();
        const fn = vi.fn();
        pairs.forEach(({ t, e }) => cbIframe.events.onMethodEvent(t, e, fn));

        pairs.forEach((pair) => postFromIframe(buttonMessage(pair), window));

        expect(fn).not.toHaveBeenCalled();
    });

    it('does not deliver the apm-* messages to the iDEAL listeners', () => {
        const { cbIframe, postFromIframe } = setup();
        const fn = vi.fn();
        buttonEvents.forEach((e) => cbIframe.events.onMethodEvent('ideal', e, fn));

        buttonEvents.forEach((e) => postFromIframe({ ...buttonMessage({ t: 'apm', e }), method: 'ideal' }));

        expect(fn).not.toHaveBeenCalled();
    });
});
