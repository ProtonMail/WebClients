import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';

import { useSilentApi } from '@proton/app-context/useSilentApi';

import { SignupType } from '../../../signup/interfaces';
import { AccountFormDataContextProvider, useAccountFormDataContext } from './AccountFormDataContext';
import { defaultAsyncValidationState } from './asyncValidator/createAsyncValidator';
import { validateEmailAvailability, validateUsernameAvailability } from './asyncValidator/validateEmail';

vi.mock('@proton/app-context/useSilentApi');
vi.mock('./asyncValidator/validateEmail');
vi.mock('../../../signup/PasswordStrengthIndicatorSpotlight', () => ({
    usePasswordStrengthIndicatorSpotlight: () => ({ supported: false, spotlight: false }),
}));

const DEFAULT_EMAIL = 'prefilled-user@example.test';
const OTHER_EMAIL = 'other-user@example.test';
const USERNAME = 'fast-typist';
const USERNAME_DOMAIN = 'proton.me';
const ASYNC_VALIDATOR_DEBOUNCE_MS = 300;

const EmailInput = () => {
    const { state, onValue } = useAccountFormDataContext();
    return (
        <input
            data-testid="email"
            value={state.email}
            onChange={(event) => onValue.onEmailValue(event.target.value, state.domains)}
        />
    );
};

const UsernameInput = () => {
    const { state, onValue } = useAccountFormDataContext();
    return (
        <input
            data-testid="username"
            value={state.username}
            onChange={(event) => onValue.onUsernameValue(event.target.value, USERNAME_DOMAIN)}
        />
    );
};

const getUsernameProvider = (domainsLoaded: boolean) => (
    <AccountFormDataContextProvider
        availableSignupTypes={new Set([SignupType.Proton])}
        domains={[USERNAME_DOMAIN]}
        domainsLoaded={domainsLoaded}
    >
        <UsernameInput />
    </AccountFormDataContextProvider>
);

const getProvider = (domainsLoaded: boolean) => (
    <AccountFormDataContextProvider
        availableSignupTypes={new Set([SignupType.External])}
        domains={['proton.me', 'protonmail.com']}
        domainsLoaded={domainsLoaded}
        defaultEmail={DEFAULT_EMAIL}
    >
        <EmailInput />
    </AccountFormDataContextProvider>
);

const flushAsyncValidator = () => act(async () => vi.advanceTimersByTime(ASYNC_VALIDATOR_DEBOUNCE_MS));

const setup = () => {
    vi.useFakeTimers();
    vi.mocked(useSilentApi).mockReturnValue(vi.fn());
    const mockValidateEmail = vi.mocked(validateEmailAvailability);
    mockValidateEmail.mockClear();
    mockValidateEmail.mockResolvedValue(defaultAsyncValidationState);

    const { rerender } = render(getProvider(false));

    return { mockValidateEmail, loadDomains: () => rerender(getProvider(true)) };
};

describe('AccountFormDataContextProvider', () => {
    it('shows the default email but defers its availability check until the signup domains have loaded', async () => {
        const { mockValidateEmail, loadDomains } = setup();

        await flushAsyncValidator();
        expect(screen.getByTestId('email')).toHaveValue(DEFAULT_EMAIL);
        expect(mockValidateEmail).not.toHaveBeenCalled();

        loadDomains();
        await flushAsyncValidator();

        expect(mockValidateEmail).toHaveBeenCalledTimes(1);
        expect(mockValidateEmail.mock.calls[0][0]).toBe(DEFAULT_EMAIL);
    });

    it('does not check an email that got superseded while it was waiting for the signup domains', async () => {
        const { mockValidateEmail, loadDomains } = setup();

        await flushAsyncValidator();
        expect(mockValidateEmail).not.toHaveBeenCalled();

        // The user replaces the default email before the domains arrive
        fireEvent.change(screen.getByTestId('email'), { target: { value: OTHER_EMAIL } });
        await flushAsyncValidator();

        loadDomains();
        await flushAsyncValidator();

        expect(mockValidateEmail).toHaveBeenCalledTimes(1);
        expect(mockValidateEmail.mock.calls[0][0]).toBe(OTHER_EMAIL);
    });

    it('defers the username availability check until the signup domains have loaded', async () => {
        vi.useFakeTimers();
        vi.mocked(useSilentApi).mockReturnValue(vi.fn());
        const mockValidateUsername = vi.mocked(validateUsernameAvailability);
        mockValidateUsername.mockClear();
        mockValidateUsername.mockResolvedValue(defaultAsyncValidationState);
        const { rerender } = render(getUsernameProvider(false));

        // The user types the username before the domains arrive
        fireEvent.change(screen.getByTestId('username'), { target: { value: USERNAME } });
        await flushAsyncValidator();
        expect(mockValidateUsername).not.toHaveBeenCalled();

        rerender(getUsernameProvider(true));
        await flushAsyncValidator();

        expect(mockValidateUsername).toHaveBeenCalledTimes(1);
        expect(mockValidateUsername.mock.calls[0][0]).toBe(`${USERNAME}@${USERNAME_DOMAIN}`);
    });

    it('resolves getIsValid to false instead of throwing when the username is empty', async () => {
        const { result } = renderHook(() => useAccountFormDataContext(), {
            wrapper: ({ children }) => (
                <AccountFormDataContextProvider
                    availableSignupTypes={new Set([SignupType.Proton])}
                    domains={[USERNAME_DOMAIN]}
                    domainsLoaded
                >
                    {children}
                </AccountFormDataContextProvider>
            ),
        });

        await expect(act(() => result.current.getIsValid({ passwords: false }))).resolves.toBe(false);
    });

    describe('validation failure reporting', () => {
        const type = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });

        const Form = () => {
            const { state, onValue } = useAccountFormDataContext();
            return (
                <>
                    <input
                        data-testid="username"
                        value={state.username}
                        onChange={(e) => onValue.onUsernameValue(e.target.value, USERNAME_DOMAIN)}
                    />
                    <input
                        data-testid="password"
                        value={state.password}
                        onChange={(e) => {
                            onValue.onDetailsDiff({ password: e.target.value });
                            onValue.onInputsStateDiff({ password: { interactive: true } });
                        }}
                    />
                    <input
                        data-testid="confirm"
                        value={state.passwordConfirm}
                        onChange={(e) => onValue.onDetailsDiff({ passwordConfirm: e.target.value })}
                    />
                </>
            );
        };

        const setup = () => {
            const onValidationFailed = vi.fn();
            const onValidationSucceeded = vi.fn();
            let ctx: ReturnType<typeof useAccountFormDataContext>;
            const Probe = () => {
                ctx = useAccountFormDataContext();
                return null;
            };
            render(
                <AccountFormDataContextProvider
                    availableSignupTypes={new Set([SignupType.Proton])}
                    domains={[USERNAME_DOMAIN]}
                    domainsLoaded
                    onValidationFailed={onValidationFailed}
                    onValidationSucceeded={onValidationSucceeded}
                >
                    <Form />
                    <Probe />
                </AccountFormDataContextProvider>
            );
            return {
                onValidationFailed,
                onValidationSucceeded,
                validate: () => act(() => ctx.getIsValid({ passwords: true })),
            };
        };

        it('reports an empty form without the confirmation, which is not displayed yet', async () => {
            const { onValidationFailed, validate } = setup();

            await validate();

            expect(onValidationFailed).toHaveBeenCalledWith(['username_invalid', 'password_empty']);
        });

        it('reports a short password, and a confirmation that differs', async () => {
            vi.mocked(validateUsernameAvailability).mockResolvedValue({ ...defaultAsyncValidationState });
            const { onValidationFailed, validate } = setup();
            type(screen.getByTestId('password'), 'abc');
            type(screen.getByTestId('confirm'), 'abd');

            await validate();

            expect(onValidationFailed).toHaveBeenLastCalledWith(
                expect.arrayContaining(['password_too_short', 'password_mismatch'])
            );
        });
    });
});
