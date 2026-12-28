import type { FormEvent } from 'react';

import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';

import { SignupType } from '../../../signup/interfaces';
import { SwitchSignupType } from './SwitchSignupType';
import { useAccountDetailsForm } from './useAccountDetailsForm';

const mockSignup = {
    accountForm: {
        refs: { form: { current: null } },
        getIsValid: vi.fn(),
        getValidAccountData: vi.fn(),
        availableSignupTypes: new Set([SignupType.Proton, SignupType.External]),
        selectedSignupType: SignupType.Proton,
        setSignupType: vi.fn(),
        focusEmail: vi.fn(),
    },
    submitAccountData: vi.fn(),
};

vi.mock('../../context/SignupContext', () => ({ useSignup: () => mockSignup }));

const mockUseEmailInput = vi.fn();
vi.mock('../../containers/username/useEmailInput', () => ({
    default: (options: unknown) => {
        mockUseEmailInput(options);
        return { emailInput: 'email-input', loadingChallenge: false };
    },
}));
const mockUsePasswordInputInline = vi.fn();
vi.mock('../../containers/password/usePasswordInput', () => ({
    usePasswordInputInline: (options: unknown) => {
        mockUsePasswordInputInline(options);
        return { passwordInputs: 'password-inputs' };
    },
}));

const submitEvent = { preventDefault: vi.fn() } as unknown as FormEvent<HTMLFormElement>;

const goToPasswordStep = async (result: { current: ReturnType<typeof useAccountDetailsForm> }) => {
    await act(async () => result.current.formProps.onSubmit(submitEvent));
    await waitFor(() => expect(result.current.step).toBe('password'));
};

describe('useAccountDetailsForm', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockSignup.accountForm.getIsValid.mockResolvedValue(true);
        mockSignup.accountForm.getValidAccountData.mockResolvedValue({ username: 'account-data' });
    });

    it('starts on the email step', () => {
        const { result } = renderHook(() => useAccountDetailsForm({ onSuccess: vi.fn() }));

        expect(result.current.step).toBe('email');
    });

    it('moves to the password step once the email is valid, without creating anything yet', async () => {
        const onSuccess = vi.fn().mockResolvedValue(undefined);
        const { result } = renderHook(() => useAccountDetailsForm({ onSuccess }));

        await act(async () => result.current.formProps.onSubmit(submitEvent));

        await waitFor(() => expect(result.current.step).toBe('password'));
        expect(mockSignup.accountForm.getIsValid).toHaveBeenCalledWith({ passwords: false });
        expect(mockSignup.submitAccountData).not.toHaveBeenCalled();
        expect(onSuccess).not.toHaveBeenCalled();
    });

    it('stays on the email step when the email is not valid', async () => {
        mockSignup.accountForm.getIsValid.mockResolvedValue(false);
        const { result } = renderHook(() => useAccountDetailsForm({ onSuccess: vi.fn() }));

        await act(async () => result.current.formProps.onSubmit(submitEvent));

        expect(result.current.step).toBe('email');
        expect(result.current.submitting).toBe(false);
    });

    it('submits the account data before calling onSuccess on the password step', async () => {
        const calls: string[] = [];
        mockSignup.submitAccountData.mockImplementation(() => calls.push('submitAccountData'));
        const onSuccess = vi.fn().mockImplementation(async () => {
            calls.push('onSuccess');
        });
        const { result } = renderHook(() => useAccountDetailsForm({ onSuccess }));

        await act(async () => result.current.formProps.onSubmit(submitEvent));
        await waitFor(() => expect(result.current.step).toBe('password'));
        await act(async () => result.current.formProps.onSubmit(submitEvent));

        await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));
        expect(mockSignup.accountForm.getValidAccountData).toHaveBeenCalledWith({ passwords: true });
        expect(mockSignup.submitAccountData).toHaveBeenCalledWith({ username: 'account-data' });
        expect(calls).toEqual(['submitAccountData', 'onSuccess']);
    });

    it('prevents the native submit and ignores a submit that is already running', async () => {
        let resolveValid: (value: boolean) => void = () => {};
        mockSignup.accountForm.getIsValid.mockReturnValue(new Promise<boolean>((resolve) => (resolveValid = resolve)));
        const { result } = renderHook(() => useAccountDetailsForm({ onSuccess: vi.fn() }));

        act(() => {
            result.current.formProps.onSubmit(submitEvent);
        });
        await waitFor(() => expect(result.current.submitting).toBe(true));
        act(() => {
            result.current.formProps.onSubmit(submitEvent);
        });

        expect(submitEvent.preventDefault).toHaveBeenCalledTimes(2);
        expect(mockSignup.accountForm.getIsValid).toHaveBeenCalledTimes(1);

        await act(async () => resolveValid(false));
    });

    it('focuses the password inputs, not the email input, on the password step', async () => {
        const { result } = renderHook(() => useAccountDetailsForm({ onSuccess: vi.fn() }));
        expect(mockUseEmailInput).toHaveBeenLastCalledWith(expect.objectContaining({ autoFocus: true }));
        expect(mockUsePasswordInputInline).toHaveBeenLastCalledWith(expect.objectContaining({ autoFocus: false }));

        await goToPasswordStep(result);

        expect(mockUseEmailInput).toHaveBeenLastCalledWith(expect.objectContaining({ autoFocus: false }));
        expect(mockUsePasswordInputInline).toHaveBeenLastCalledWith(expect.objectContaining({ autoFocus: true }));
    });

    it('stays on the email step and stops submitting when validating the email throws', async () => {
        mockSignup.accountForm.getIsValid.mockRejectedValue(new Error('invalid'));
        const { result } = renderHook(() => useAccountDetailsForm({ onSuccess: vi.fn() }));

        await act(async () => result.current.formProps.onSubmit(submitEvent));

        expect(result.current.step).toBe('email');
        expect(result.current.submitting).toBe(false);
    });

    it('stops submitting and does not create anything when the account data is not valid', async () => {
        const onSuccess = vi.fn();
        const { result } = renderHook(() => useAccountDetailsForm({ onSuccess }));
        await goToPasswordStep(result);
        mockSignup.accountForm.getValidAccountData.mockRejectedValue(new Error('weak password'));

        await act(async () => result.current.formProps.onSubmit(submitEvent));

        expect(result.current.submitting).toBe(false);
        expect(result.current.step).toBe('password');
        expect(mockSignup.submitAccountData).not.toHaveBeenCalled();
        expect(onSuccess).not.toHaveBeenCalled();
    });

    it('stops submitting and lets the user try again when onSuccess fails', async () => {
        const onSuccess = vi.fn().mockRejectedValueOnce(new Error('network')).mockResolvedValueOnce(undefined);
        const { result } = renderHook(() => useAccountDetailsForm({ onSuccess }));
        await goToPasswordStep(result);

        await act(async () => result.current.formProps.onSubmit(submitEvent));
        expect(result.current.submitting).toBe(false);
        expect(onSuccess).toHaveBeenCalledTimes(1);

        await act(async () => result.current.formProps.onSubmit(submitEvent));
        expect(onSuccess).toHaveBeenCalledTimes(2);
    });

    it('ignores a second submit on the password step while the first one is running', async () => {
        let resolveOnSuccess: () => void = () => {};
        const onSuccess = vi.fn().mockReturnValue(new Promise<void>((resolve) => (resolveOnSuccess = resolve)));
        const { result } = renderHook(() => useAccountDetailsForm({ onSuccess }));
        await goToPasswordStep(result);

        act(() => {
            result.current.formProps.onSubmit(submitEvent);
        });
        await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));
        expect(result.current.submitting).toBe(true);
        act(() => {
            result.current.formProps.onSubmit(submitEvent);
        });

        expect(mockSignup.accountForm.getValidAccountData).toHaveBeenCalledTimes(1);
        expect(mockSignup.submitAccountData).toHaveBeenCalledTimes(1);
        expect(onSuccess).toHaveBeenCalledTimes(1);

        await act(async () => resolveOnSuccess());
        expect(result.current.submitting).toBe(false);
    });

    it('gives the form the props the flows spread on their form element', () => {
        const { result } = renderHook(() => useAccountDetailsForm({ onSuccess: vi.fn() }));

        expect(result.current.formProps).toMatchObject({
            ref: mockSignup.accountForm.refs.form,
            name: 'accountForm',
            method: 'post',
            autoComplete: 'off',
            noValidate: true,
        });
    });

    it('passes the email label of the flow to the email input', () => {
        renderHook(() => useAccountDetailsForm({ onSuccess: vi.fn(), usernameLabel: 'Email address' }));

        expect(mockUseEmailInput).toHaveBeenCalledWith(
            expect.objectContaining({ usernameLabel: 'Email address', autoFocus: true })
        );
    });
});

describe('SwitchSignupType', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockSignup.accountForm.availableSignupTypes = new Set([SignupType.Proton, SignupType.External]);
        mockSignup.accountForm.selectedSignupType = SignupType.Proton;
    });

    it('renders nothing when the flow only allows one signup type', () => {
        mockSignup.accountForm.availableSignupTypes = new Set([SignupType.External]);
        const { container } = render(<SwitchSignupType />);

        expect(container).toBeEmptyDOMElement();
    });

    it('offers the current email by default and switches to an external email', () => {
        render(<SwitchSignupType />);

        fireEvent.click(screen.getByRole('button', { name: 'use your current email.' }));

        expect(mockSignup.accountForm.setSignupType).toHaveBeenCalledWith(SignupType.External);
        expect(mockSignup.accountForm.focusEmail).toHaveBeenCalledWith(SignupType.External);
    });

    it('uses the wording given by the flow', () => {
        render(<SwitchSignupType ownEmailLabel="use your own email." />);

        expect(screen.getByRole('button', { name: 'use your own email.' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'use your current email.' })).not.toBeInTheDocument();
    });

    it('offers a Proton address when an external email is selected and switches back', () => {
        mockSignup.accountForm.selectedSignupType = SignupType.External;
        render(<SwitchSignupType />);

        fireEvent.click(screen.getByRole('button', { name: 'get a secure Proton Mail address.' }));

        expect(mockSignup.accountForm.setSignupType).toHaveBeenCalledWith(SignupType.Proton);
        expect(mockSignup.accountForm.focusEmail).toHaveBeenCalledWith(SignupType.Proton);
    });
});
