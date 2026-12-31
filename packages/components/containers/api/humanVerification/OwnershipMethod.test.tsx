import { useRef, useState } from 'react';

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { API_CUSTOM_ERROR_CODES } from '@proton/shared/lib/errors';
import type { OwnershipCache } from '@proton/shared/lib/interfaces/HumanVerification';
import { HumanVerificationSteps } from '@proton/shared/lib/interfaces/HumanVerification';

import OwnershipMethod from './OwnershipMethod';

const createNotification = vi.fn();

vi.mock('@proton/app-context/useNotifications', () => ({ useNotifications: () => ({ createNotification }) }));

const tokenInvalid = {
    status: 422,
    data: { Code: API_CUSTOM_ERROR_CODES.TOKEN_INVALID, Error: 'Invalid verification code' },
};

interface ApiArgs {
    method: string;
    url: string;
}

const isCodeCheck = ({ method, url }: ApiArgs) => method === 'post' && url.endsWith('/123456');
const isCodeSend = ({ method, url }: ApiArgs) => method === 'post' && url.endsWith('/token');

const createApi = (checkCode: () => Promise<unknown>) =>
    vi.fn(async (arg: object): Promise<any> => {
        const args = arg as ApiArgs;
        if (args.method === 'get') {
            return {
                ChallengeDestination: 'user@example.com',
                ChallengeType: 'login',
                ChallengeText: 'Enter the code sent to user@example.com or user@example.com.',
            };
        }
        return isCodeCheck(args) ? checkCode() : null;
    });

const Wrapper = ({
    api,
    onSubmit = vi.fn(),
    isEmbedded = true,
}: {
    api: ReturnType<typeof createApi>;
    onSubmit?: () => void;
    isEmbedded?: boolean;
}) => {
    const [step, setStep] = useState(HumanVerificationSteps.ENTER_DESTINATION);
    const ownershipCacheRef = useRef<OwnershipCache>({ 'ownership-email': {}, 'ownership-sms': {} });

    return (
        <OwnershipMethod
            api={api}
            token="token"
            method="ownership-email"
            step={step}
            onChangeStep={setStep}
            ownershipCacheRef={ownershipCacheRef}
            onLoaded={vi.fn()}
            onSubmit={onSubmit}
            onClose={vi.fn()}
            onError={vi.fn()}
            verifyApp
            isEmbedded={isEmbedded}
        />
    );
};

const submitCode = async () => {
    await userEvent.type(await screen.findByLabelText('Verification code'), '123456');
    await userEvent.click(screen.getByRole('button', { name: 'Verify account' }));
};

describe('OwnershipMethod', () => {
    it('shows each mention of the destination in bold', async () => {
        render(<Wrapper api={createApi(() => Promise.resolve({ Token: 'verified' }))} />);

        await screen.findByLabelText('Verification code');

        const destinations = screen.getAllByText('user@example.com');
        expect(destinations).toHaveLength(2);
        destinations.forEach((destination) => expect(destination.tagName).toBe('STRONG'));
        expect(destinations[0].parentElement).toHaveTextContent(
            'Enter the code sent to user@example.com or user@example.com.'
        );
    });

    it('lets the user try the sent code again after a wrong one, without the API error as a notification', async () => {
        const api = createApi(() => Promise.reject(tokenInvalid));
        render(<Wrapper api={api} />);

        await submitCode();

        expect(await screen.findByText('Invalid verification code')).toBeInTheDocument();
        expect(api).toHaveBeenCalledWith(
            expect.objectContaining({
                url: expect.stringMatching(/\/123456$/),
                silence: [API_CUSTOM_ERROR_CODES.TOKEN_INVALID],
            })
        );
        const sentCodes = api.mock.calls.filter(([args]) => isCodeSend(args as ApiArgs)).length;

        await userEvent.click(screen.getByRole('button', { name: 'Try again' }));

        expect(screen.getByLabelText('Verification code')).toHaveValue('');
        expect(api.mock.calls.filter(([args]) => isCodeSend(args as ApiArgs))).toHaveLength(sentCodes);
    });

    it('offers only a new code once the sent one took 3 wrong guesses', async () => {
        render(<Wrapper api={createApi(() => Promise.reject(tokenInvalid))} />);

        await submitCode();
        await userEvent.click(await screen.findByRole('button', { name: 'Try again' }));
        await submitCode();
        await userEvent.click(await screen.findByRole('button', { name: 'Try again' }));
        await submitCode();

        await screen.findByText('Invalid verification code');
        expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();

        await userEvent.click(screen.getByRole('button', { name: 'Request new code' }));
        await submitCode();

        expect(await screen.findByRole('button', { name: 'Try again' })).toBeInTheDocument();
    });

    it('shows why when the verification itself expired, instead of the invalid code screen', async () => {
        const expired = {
            status: 400,
            data: { Code: API_CUSTOM_ERROR_CODES.TOKEN_INVALID, Error: 'Invalid or expired verification' },
        };
        render(<Wrapper api={createApi(() => Promise.reject(expired))} />);

        await submitCode();

        expect(createNotification).toHaveBeenCalledWith({ type: 'error', text: 'Invalid or expired verification' });
        expect(screen.queryByText('Invalid verification code')).not.toBeInTheDocument();
        expect(screen.getByLabelText('Verification code')).toBeInTheDocument();
    });

    it('leaves closing to the embedding app after a correct code', async () => {
        const api = createApi(() => Promise.resolve({ Token: 'verified' }));
        const onSubmit = vi.fn();
        render(<Wrapper api={api} onSubmit={onSubmit} />);

        await submitCode();

        expect(onSubmit).toHaveBeenCalledWith('verified', 'ownership-email');
        expect(screen.queryByText('You can now return to the application to continue')).not.toBeInTheDocument();
    });

    it('shows the success screen in a separate browser window after a correct code', async () => {
        const onSubmit = vi.fn();
        render(
            <Wrapper
                api={createApi(() => Promise.resolve({ Token: 'verified' }))}
                onSubmit={onSubmit}
                isEmbedded={false}
            />
        );

        await submitCode();

        expect(await screen.findByText('You can now return to the application to continue')).toBeInTheDocument();
        expect(onSubmit).toHaveBeenCalledWith('verified', 'ownership-email');
    });
});
