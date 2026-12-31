import { useRef, useState } from 'react';

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { API_CUSTOM_ERROR_CODES } from '@proton/shared/lib/errors';
import type { VerificationModel } from '@proton/shared/lib/interfaces/HumanVerification';
import { HumanVerificationSteps } from '@proton/shared/lib/interfaces/HumanVerification';

import CodeMethod from './CodeMethod';

const createNotification = vi.fn();

vi.mock('@proton/app-context/useNotifications', () => ({ useNotifications: () => ({ createNotification }) }));

const tokenInvalid = {
    status: 422,
    data: { Code: API_CUSTOM_ERROR_CODES.TOKEN_INVALID, Error: 'Invalid verification code' },
};

const Wrapper = ({ api, onSubmit }: { api: () => Promise<any>; onSubmit: () => Promise<void> }) => {
    const [step, setStep] = useState(HumanVerificationSteps.VERIFY_CODE);
    const verificationModelCacheRef = useRef<VerificationModel | undefined>({
        method: 'email',
        value: 'user@example.com',
    });

    return (
        <CodeMethod
            api={api}
            method="email"
            step={step}
            onChangeStep={setStep}
            onSubmit={onSubmit}
            onLoaded={vi.fn()}
            verificationModelCacheRef={verificationModelCacheRef}
        />
    );
};

describe('CodeMethod', () => {
    it('lets the user try the sent code again after a wrong one', async () => {
        const api = vi.fn(async () => null);
        const onSubmit = vi.fn().mockRejectedValue(tokenInvalid);
        render(<Wrapper api={api} onSubmit={onSubmit} />);

        await userEvent.type(screen.getByLabelText('Verification code'), '123456');
        await userEvent.click(screen.getByRole('button', { name: 'Verify' }));

        expect(await screen.findByText('Invalid verification code')).toBeInTheDocument();

        await userEvent.click(screen.getByRole('button', { name: 'Try again' }));

        expect(screen.getByLabelText('Verification code')).toHaveValue('');
        expect(api).not.toHaveBeenCalled();
    });
});
