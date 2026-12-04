import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { createAddress } from '@proton/account/addresses/actions';
import type { Member, PartialMemberAddress } from '@proton/shared/lib/interfaces/Member';

import ChangeSSOEmailModal from './ChangeSSOEmailModal';

vi.mock('@proton/atoms/Portal/Portal', () => import('@proton/atoms/testing/Portal'));

vi.mock('@proton/account/addresses/actions', () => ({
    createAddress: vi.fn(() => ({ type: 'createAddress' })),
}));

const { mockDispatch, mockCreateNotification } = vi.hoisted(() => ({
    mockDispatch: vi.fn(),
    mockCreateNotification: vi.fn(),
}));
vi.mock('@proton/redux-shared-store/sharedProvider', async () => ({
    ...(await vi.importActual('@proton/redux-shared-store/sharedProvider')),
    useDispatch: () => mockDispatch,
}));
vi.mock('@proton/app-context/useNotifications', () => ({
    useNotifications: () => ({ createNotification: mockCreateNotification }),
}));

const member = { ID: 'member', Name: 'Jane Doe', SSO: 1 } as Member;
const addresses = [{ Email: 'jane@other.com' }, { Email: 'jane@example.com' }] as PartialMemberAddress[];
const onClose = vi.fn();

const renderModal = () => {
    render(
        <ChangeSSOEmailModal
            open
            onClose={onClose}
            member={member}
            addresses={addresses}
            ssoDomainsSet={new Set(['example.com'])}
        />
    );
    const input = screen.getByLabelText('Email');
    const submit = () => fireEvent.click(screen.getByRole('button', { name: 'Change email' }));
    return { input, submit };
};

describe('ChangeSSOEmailModal', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockDispatch.mockResolvedValue(undefined);
    });

    it('starts from the address on the SSO domain, not the display name', () => {
        const { input } = renderModal();

        expect(input).toHaveValue('jane@example.com');
        expect(screen.getByText('Jane Doe (jane@example.com)')).toBeInTheDocument();
    });

    it('updates the SSO email and closes', async () => {
        const { input, submit } = renderModal();

        fireEvent.change(input, { target: { value: 'new@example.com' } });
        submit();

        await waitFor(() => expect(onClose).toHaveBeenCalled());
        expect(createAddress).toHaveBeenCalledWith({
            member,
            emailAddressParts: { Local: 'new', Domain: 'example.com' },
            setDefault: true,
            updateSsoLogin: true,
        });
        expect(mockCreateNotification).toHaveBeenCalledWith({ text: 'SSO email updated' });
    });

    it('refuses an email outside the SSO domains', async () => {
        const { input, submit } = renderModal();

        fireEvent.change(input, { target: { value: 'new@other.com' } });
        submit();

        expect(await screen.findByText('Use an email on a domain configured for SSO')).toBeInTheDocument();
        await waitFor(() => expect(screen.getByRole('button', { name: 'Change email' })).toBeEnabled());
        expect(mockDispatch).not.toHaveBeenCalled();
    });

    it('shows a rejected email under the field until it is edited', async () => {
        mockDispatch.mockRejectedValue({ status: 422, data: { Code: 2500, Error: 'Address is already taken' } });
        const { input, submit } = renderModal();

        fireEvent.change(input, { target: { value: 'taken@example.com' } });
        submit();

        expect(await screen.findByText('Address is already taken')).toBeInTheDocument();
        expect(onClose).not.toHaveBeenCalled();

        fireEvent.change(input, { target: { value: 'taken2@example.com' } });
        expect(screen.queryByText('Address is already taken')).not.toBeInTheDocument();
    });
});
