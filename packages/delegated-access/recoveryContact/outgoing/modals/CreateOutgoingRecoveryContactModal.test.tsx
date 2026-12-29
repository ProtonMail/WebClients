import type { FormEventHandler, ReactNode } from 'react';

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { addDelegatedAccessThunk } from '@proton/account/delegatedAccess/outgoingActions';
import { DelegatedAccessTypeEnum } from '@proton/shared/lib/interfaces/DelegatedAccess';

import { CreateOutgoingRecoveryContactModal } from './CreateOutgoingRecoveryContactModal';

const targetEmail = 'contact@example.test';
const addedContact = { TargetEmail: targetEmail };
const mockAddContact = vi.fn<() => Promise<typeof addedContact>>();
const mockHandleError = vi.fn();
const mockSendSettingEnabled = vi.fn();
const mockSendMethodCreatedIfDataLocked = vi.fn();
let recoveryContacts: Set<string>;

vi.mock('@proton/account-recovery/recovery/recoverySettingsTelemetry', () => ({
    useRecoverySettingsTelemetry: () => ({
        sendRecoverySettingEnabled: mockSendSettingEnabled,
        sendRecoveryMethodCreatedIfDataLocked: mockSendMethodCreatedIfDataLocked,
    }),
}));
vi.mock('@proton/account/delegatedAccess/outgoingActions', () => ({
    addDelegatedAccessThunk: vi.fn(() => mockAddContact),
}));
vi.mock('@proton/account/delegatedAccess/shared/outgoing/useAddContactInputs', () => ({
    useAddContactInputs: () => ({
        createOutgoingDelegatedAccessData: { recoveryContacts },
        inputs: [{ email: targetEmail }],
        setSubmitted: vi.fn(),
    }),
}));
vi.mock('@proton/account/store/hooks', () => ({ useDispatch: () => (action: typeof mockAddContact) => action() }));
vi.mock('@proton/components/hooks/useErrorHandler', () => ({ default: () => mockHandleError }));
vi.mock('@proton/components/components/modalTwo/Modal', () => ({
    default: ({
        as,
        children,
        onSubmit,
    }: {
        as?: 'form';
        children: ReactNode;
        onSubmit?: FormEventHandler<HTMLFormElement>;
    }) => (as === 'form' ? <form onSubmit={onSubmit}>{children}</form> : children),
}));
vi.mock('@proton/components/components/modalTwo/ModalContent', () => ({
    default: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('@proton/components/components/modalTwo/ModalFooter', () => ({
    default: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('@proton/components/components/modalTwo/ModalHeader', () => ({ default: () => null }));
vi.mock('@proton/atoms/InputField/InputField', () => ({ InputField: () => null }));
vi.mock('../../../shared/outgoing/ContactEmailInput', () => ({ default: () => null }));

const renderModal = () => {
    return render(<CreateOutgoingRecoveryContactModal open />);
};

describe('First recovery contact telemetry', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        recoveryContacts = new Set();
        mockAddContact.mockResolvedValue(addedContact);
    });

    it('reports the first contact once it is saved', async () => {
        const user = userEvent.setup();
        renderModal();

        await user.click(screen.getByRole('button', { name: 'Add' }));

        expect(addDelegatedAccessThunk).toHaveBeenCalledExactlyOnceWith({
            targetEmail,
            triggerDelay: 0,
            types: DelegatedAccessTypeEnum.SocialRecovery,
        });
        expect(await screen.findByRole('heading', { name: 'Recovery contact added' })).toBeInTheDocument();
        expect(mockSendSettingEnabled).toHaveBeenCalledExactlyOnceWith({ setting: 'recovery_contacts' });
        expect(mockSendMethodCreatedIfDataLocked).toHaveBeenCalledExactlyOnceWith('recovery_contacts');
    });

    it('does not report a later contact', async () => {
        recoveryContacts.add('existing@example.test');
        const user = userEvent.setup();
        renderModal();

        await user.click(screen.getByRole('button', { name: 'Add' }));

        expect(await screen.findByRole('heading', { name: 'Recovery contact added' })).toBeInTheDocument();
        expect(mockSendSettingEnabled).not.toHaveBeenCalled();
        expect(mockSendMethodCreatedIfDataLocked).not.toHaveBeenCalled();
    });

    it('skips both events when saving the first contact fails', async () => {
        const error = new Error('Unable to save recovery contact');
        mockAddContact.mockRejectedValueOnce(error);
        const user = userEvent.setup();
        renderModal();

        await user.click(screen.getByRole('button', { name: 'Add' }));

        expect(mockHandleError).toHaveBeenCalledExactlyOnceWith(error);
        expect(mockSendSettingEnabled).not.toHaveBeenCalled();
        expect(mockSendMethodCreatedIfDataLocked).not.toHaveBeenCalled();
    });
});
