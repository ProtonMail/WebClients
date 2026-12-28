import { type ComponentPropsWithRef, type FormEvent, useState } from 'react';

import noop from '@proton/utils/noop';

import { usePasswordInputInline } from '../../containers/password/usePasswordInput';
import useEmailInput from '../../containers/username/useEmailInput';
import { useSignup } from '../../context/SignupContext';

export type AccountDetailsFormStep = 'email' | 'password';

interface UseAccountDetailsFormOptions {
    onSuccess: () => Promise<void>;
    /** Label of the email input, when the flow doesn't use the default one */
    usernameLabel?: string;
}

/**
 * The two steps of the account details form: the email first, then the password.
 * The flow renders the markup around them and spreads `formProps` on its `<form>`.
 */
export const useAccountDetailsForm = ({ onSuccess, usernameLabel }: UseAccountDetailsFormOptions) => {
    const [step, setStep] = useState<AccountDetailsFormStep>('email');
    const signup = useSignup();
    const [submitting, setSubmitting] = useState(false);

    const handleRequestSubmit = () => {
        signup.accountForm.refs.form.current?.requestSubmit();
    };
    const { emailInput, loadingChallenge } = useEmailInput({
        autoFocus: step === 'email',
        onSubmit: handleRequestSubmit,
        loading: submitting,
        bigger: true,
        usernameLabel,
    });
    const { passwordInputs } = usePasswordInputInline({
        autoFocus: step === 'password',
        loading: submitting,
        bigger: true,
    });

    const handleSubmit = async () => {
        if (step === 'email') {
            try {
                setSubmitting(true);
                if (await signup.accountForm.getIsValid({ passwords: false })) {
                    setStep('password');
                }
            } catch {
                // Ignore, not valid
            } finally {
                setSubmitting(false);
            }
        }

        if (step === 'password') {
            try {
                setSubmitting(true);
                const accountData = await signup.accountForm.getValidAccountData({ passwords: true });
                signup.submitAccountData(accountData);
                await onSuccess();
            } finally {
                setSubmitting(false);
            }
        }
    };

    const formProps = {
        ref: signup.accountForm.refs.form,
        name: 'accountForm',
        onSubmit: (e: FormEvent<HTMLFormElement>) => {
            e.preventDefault();
            if (submitting) {
                return;
            }
            handleSubmit().catch(noop);
        },
        method: 'post',
        autoComplete: 'off',
        noValidate: true,
        // A flow that sets its own className after spreading `formProps` replaces this one
        className: 'w-full',
    } satisfies ComponentPropsWithRef<'form'>;

    return { step, submitting, loadingChallenge, emailInput, passwordInputs, formProps };
};
