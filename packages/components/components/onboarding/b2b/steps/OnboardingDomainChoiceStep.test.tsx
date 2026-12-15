import { fireEvent, screen, waitFor } from '@testing-library/react';

import { APPS } from '@proton/shared/lib/constants';

import { renderWithProviders } from '../../../../containers/contacts/tests/vitest/render';
import OnboardingDomainChoiceStep from './OnboardingDomainChoiceStep';

const mockDispatch = vi.fn();
const mockCreateDomain = vi.fn();
const mockGoToSettings = vi.fn();

vi.mock('@proton/redux-shared-store/sharedProvider', async (importOriginal) => ({
    ...(await importOriginal<object>()),
    useDispatch: () => mockDispatch,
}));
vi.mock('@proton/account/domains/actions', () => ({
    createDomain: (...args: unknown[]) => mockCreateDomain(...args),
}));
vi.mock('../../../link/useSettingsLink', () => ({ default: () => mockGoToSettings }));

const setup = () => {
    const onClaimSubdomain = vi.fn();
    const onNextStep = vi.fn();
    const onExit = vi.fn();
    renderWithProviders(
        <OnboardingDomainChoiceStep onClaimSubdomain={onClaimSubdomain} onNextStep={onNextStep} onExit={onExit} />
    );
    return { onClaimSubdomain, onNextStep, onExit };
};

const typeDomain = (value: string) => {
    fireEvent.change(screen.getByLabelText('Domain name'), { target: { value } });
};

describe('OnboardingDomainChoiceStep', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockDispatch.mockImplementation((action) => action);
        mockCreateDomain.mockReturnValue(Promise.resolve({ ID: 'domain-id' }));
    });

    it('asks the question and offers all three answers', () => {
        setup();

        expect(screen.getByText('Do you already own a domain?')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Connect your domain' })).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Use a Proton subdomain' })).toBeEnabled();
        expect(screen.getByRole('button', { name: 'Skip' })).toBeEnabled();
    });

    it('opens the subdomain claim', () => {
        const { onClaimSubdomain, onNextStep } = setup();

        fireEvent.click(screen.getByRole('button', { name: 'Use a Proton subdomain' }));

        expect(onClaimSubdomain).toHaveBeenCalledTimes(1);
        expect(onNextStep).not.toHaveBeenCalled();
    });

    it('lets the admin skip', () => {
        const { onNextStep, onClaimSubdomain } = setup();

        fireEvent.click(screen.getByRole('button', { name: 'Skip' }));

        expect(onNextStep).toHaveBeenCalledTimes(1);
        expect(onClaimSubdomain).not.toHaveBeenCalled();
    });

    it('creates the domain the admin owns and leaves for the domain names settings', async () => {
        const { onExit, onNextStep } = setup();

        typeDomain(' Example.COM ');
        fireEvent.click(screen.getByRole('button', { name: 'Connect your domain' }));

        await waitFor(() => expect(onExit).toHaveBeenCalledTimes(1));
        expect(mockCreateDomain).toHaveBeenCalledWith({ name: 'example.com' });
        expect(mockGoToSettings).toHaveBeenCalledWith('/domain-names', APPS.PROTONMAIL);
        expect(onNextStep).not.toHaveBeenCalled();
    });

    it('connects the domain when the admin presses Enter in the field', async () => {
        const { onExit } = setup();

        typeDomain('example.com');
        fireEvent.submit(screen.getByLabelText('Domain name').closest('form')!);

        await waitFor(() => expect(onExit).toHaveBeenCalledTimes(1));
        expect(mockCreateDomain).toHaveBeenCalledWith({ name: 'example.com' });
    });

    it('shows the refusal and does not leave when the domain cannot be created', async () => {
        mockCreateDomain.mockReturnValue(
            Promise.reject({ status: 409, data: { Code: 2500, Error: 'Domain is already in use' } })
        );
        const { onExit } = setup();

        typeDomain('example.com');
        fireEvent.click(screen.getByRole('button', { name: 'Connect your domain' }));

        expect(await screen.findByText('Domain is already in use')).toBeInTheDocument();
        expect(mockGoToSettings).not.toHaveBeenCalled();
        expect(onExit).not.toHaveBeenCalled();
    });
});
