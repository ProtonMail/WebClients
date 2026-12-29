import type { ReactNode } from 'react';

import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { selectMnemonicData } from '@proton/account/recovery/mnemonic';
import type { DeferredMnemonicData } from '@proton/account/recovery/recoveryKit/generateDeferredMnemonicData';
import type { PromptProps } from '@proton/components/components/prompt/Prompt';

import type { RecoveryKitContentProps } from './RecoveryKitContent';
import { useUpdateRecoveryKit } from './useUpdateRecoveryKit';

type TestRecoveryKit = Pick<DeferredMnemonicData, 'hasSentPayload'> & {
    save: Pick<DeferredMnemonicData['save'], 'handle'>;
};

const mockGenerateRecoveryKit = vi.fn<() => Promise<TestRecoveryKit>>();
const mockSaveRecoveryPhrase = vi.fn<() => Promise<TestRecoveryKit>>();
const mockHandleError = vi.fn();
const mockCreateNotification = vi.fn();
const mockSendRecoverySettingEnabled = vi.fn();
const mockSendRecoveryMethodCreatedIfDataLocked = vi.fn();

const createMnemonicData: ReturnType<typeof selectMnemonicData> = {
    updateTime: null,
    isMnemonicSet: false,
    isMnemonicAvailable: true,
    mnemonicCanBeSet: true,
    mnemonicCanBeRegenerated: false,
    hasOutdatedMnemonic: false,
    createMnemonic: true,
    username: '',
    emailAddress: '',
    loading: false,
};
let mnemonicData: typeof createMnemonicData;

vi.mock('@proton/account/recovery/mnemonic', () => ({
    selectMnemonicData: () => mnemonicData,
}));
vi.mock('@proton/account/recovery/recoveryKit/recoveryPhraseActions', () => ({
    generateRecoveryKitData: () => mockGenerateRecoveryKit,
    setRecoveryPhrase: () => mockSaveRecoveryPhrase,
}));
vi.mock('@proton/account/store/hooks', () => ({
    useDispatch: () => (action: () => Promise<unknown>) => action(),
    useSelector: (selector: () => unknown) => selector(),
}));
vi.mock('@proton/redux-shared-store/sharedProvider', () => ({
    useDispatch: () => (action: () => Promise<unknown>) => action(),
}));
vi.mock('@proton/app-context/useNotifications', () => ({
    useNotifications: () => ({ createNotification: mockCreateNotification }),
}));
vi.mock('@proton/components/hooks/useErrorHandler', () => ({ default: () => mockHandleError }));
vi.mock('@proton/components/containers/mnemonic/DisableMnemonicModal', () => ({ default: () => null }));
vi.mock('@proton/components/components/modalTwo/Modal', () => ({
    default: ({ children, open }: { children: ReactNode; open: boolean }) => (open ? children : null),
}));
vi.mock('@proton/components/components/modalTwo/ModalHeader', () => ({ default: () => null }));
vi.mock('@proton/components/components/modalTwo/ModalContent', () => ({
    default: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('@proton/components/components/prompt/Prompt', () => ({
    default: ({ open, buttons }: PromptProps) => {
        const [continueButton, cancelButton] = Array.isArray(buttons) ? buttons : [buttons];
        return open ? (
            <>
                {continueButton}
                {cancelButton}
            </>
        ) : null;
    },
}));
vi.mock('./RecoveryKitContent', () => ({
    RecoveryKitContent: ({ recoveryKitData, onSaveRecoveryKit, loading }: RecoveryKitContentProps) => (
        <button type="button" disabled={loading} onClick={() => onSaveRecoveryKit('copy', recoveryKitData)}>
            Copy phrase
        </button>
    ),
}));
vi.mock('../recoverySettingsTelemetry', () => ({
    useRecoverySettingsTelemetry: () => ({
        sendRecoverySettingEnabled: mockSendRecoverySettingEnabled,
        sendRecoveryMethodCreatedIfDataLocked: mockSendRecoveryMethodCreatedIfDataLocked,
    }),
}));

const RecoveryPhraseSetup = () => {
    const { el, createPhrase } = useUpdateRecoveryKit(mnemonicData);
    return (
        <>
            <button type="button" onClick={createPhrase}>
                Create recovery phrase
            </button>
            {el}
        </>
    );
};

describe('Recovery phrase creation telemetry', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mnemonicData = createMnemonicData;
        const kit: TestRecoveryKit = {
            hasSentPayload: false,
            save: { handle: () => Promise.resolve() },
        };
        mockGenerateRecoveryKit.mockResolvedValue(kit);
        mockSaveRecoveryPhrase.mockResolvedValue({ ...kit, hasSentPayload: true });
    });

    it('reports a created phrase once, even though the user model says it is set by the time it is saved', async () => {
        const user = userEvent.setup();
        const save = Promise.withResolvers<TestRecoveryKit>();
        mockSaveRecoveryPhrase.mockReturnValueOnce(save.promise);
        const { rerender } = render(<RecoveryPhraseSetup />);

        await user.click(screen.getByRole('button', { name: 'Create recovery phrase' }));
        const copy = await screen.findByRole('button', { name: 'Copy phrase' });
        await user.click(copy);
        mnemonicData = { ...createMnemonicData, createMnemonic: false, isMnemonicSet: true };
        rerender(<RecoveryPhraseSetup />);
        expect(mockSendRecoveryMethodCreatedIfDataLocked).not.toHaveBeenCalled();

        save.resolve({ hasSentPayload: true, save: { handle: () => Promise.resolve() } });
        await waitFor(() =>
            expect(mockSendRecoveryMethodCreatedIfDataLocked).toHaveBeenCalledExactlyOnceWith('recovery_phrase')
        );

        await user.click(copy);
        expect(mockSaveRecoveryPhrase).toHaveBeenCalledTimes(1);
        expect(mockSendRecoveryMethodCreatedIfDataLocked).toHaveBeenCalledTimes(1);
    });

    it('skips the event when saving the phrase fails', async () => {
        const user = userEvent.setup();
        const error = new Error('offline');
        mockSaveRecoveryPhrase.mockRejectedValueOnce(error);
        render(<RecoveryPhraseSetup />);

        await user.click(screen.getByRole('button', { name: 'Create recovery phrase' }));
        await user.click(await screen.findByRole('button', { name: 'Copy phrase' }));

        expect(mockHandleError).toHaveBeenCalledWith(error);
        expect(mockSendRecoveryMethodCreatedIfDataLocked).not.toHaveBeenCalled();
    });

    it('skips the locked event when replacing an outdated phrase', async () => {
        const user = userEvent.setup();
        mnemonicData = {
            ...createMnemonicData,
            createMnemonic: false,
            hasOutdatedMnemonic: true,
            mnemonicCanBeRegenerated: true,
        };
        render(<RecoveryPhraseSetup />);

        await user.click(screen.getByRole('button', { name: 'Create recovery phrase' }));
        await user.click(screen.getByRole('button', { name: 'Continue' }));
        await user.click(await screen.findByRole('button', { name: 'Copy phrase' }));

        expect(mockSendRecoverySettingEnabled).toHaveBeenCalledExactlyOnceWith({ setting: 'recovery_phrase' });
        expect(mockSendRecoveryMethodCreatedIfDataLocked).not.toHaveBeenCalled();
    });
});
