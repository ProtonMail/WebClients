import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { reactivateKeysThunk } from '@proton/account/addressKeys/reactivateKeysActions';
import type { ProcessedKey } from '@proton/components/containers/keys/importKeys/useProcessKey';
import type {
    KeyReactivationRequestState,
    KeyReactivationRequestStateData,
    ReactivateKeysResult,
} from '@proton/shared/lib/keys/reactivation/interface';

import { FileForm, FileFormId } from './FileForm';
import type { ReactivateKeysEntryPoint } from './interface';

const mockReactivateKeys =
    vi.fn<(options: Parameters<typeof reactivateKeysThunk>[0]) => Promise<ReactivateKeysResult>>();
const mockSendFileRecoverySucceeded = vi.fn();
const mockCreateNotification = vi.fn();
const mockHandleError = vi.fn();

const inactiveKeys = ['first', 'second'].map((id): KeyReactivationRequestStateData => ({
    id,
    fingerprint: id,
    Key: { ID: `key-${id}` } as KeyReactivationRequestStateData['Key'],
}));
const keyReactivationStates = [
    {
        address: { ID: 'address' },
        keysToReactivate: inactiveKeys,
    } as KeyReactivationRequestState,
];
const processedKeys = inactiveKeys.map(
    ({ fingerprint }) =>
        ({
            armoredKeyWithInfo: { fingerprint },
            privateKey: {},
        }) as ProcessedKey
);
let uploadedKeys: ProcessedKey[];

vi.mock('@proton/account/addressKeys/reactivateKeysActions', () => ({
    reactivateKeysThunk: (options: Parameters<typeof mockReactivateKeys>[0]) => () => mockReactivateKeys(options),
}));
vi.mock('@proton/account/recovery/recoveryFile', () => ({
    selectRecoveryFileData: () => ({ recoverySecrets: [], canRevokeRecoveryFiles: false }),
}));
vi.mock('@proton/app-context/useNotifications', () => ({
    useNotifications: () => ({ createNotification: mockCreateNotification }),
}));
vi.mock('@proton/components/hooks/useErrorHandler', () => ({ default: () => mockHandleError }));
vi.mock('@proton/redux-shared-store/sharedProvider', () => ({
    useDispatch: () => (action: () => Promise<unknown>) => action(),
    useSelector: (selector: () => unknown) => selector(),
}));
vi.mock('../recoverySettingsTelemetry', () => ({
    useRecoveryEventTelemetry: () => ({ sendFileRecoverySucceeded: mockSendFileRecoverySucceeded }),
}));
vi.mock('./FileContent', () => ({
    FileContent: ({ setUploadedKeys }: { setUploadedKeys: (keys: ProcessedKey[]) => void }) => (
        <button type="button" onClick={() => setUploadedKeys(uploadedKeys)}>
            Select recovery file
        </button>
    ),
}));

const submitFileRecovery = async (entryPoint?: ReactivateKeysEntryPoint) => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(
        <>
            <FileForm
                keyReactivationStates={keyReactivationStates}
                entryPoint={entryPoint}
                loading={false}
                onLoading={vi.fn()}
                onClose={onClose}
            />
            <button type="submit" form={FileFormId}>
                Recover data
            </button>
        </>
    );

    await user.click(screen.getByRole('button', { name: 'Select recovery file' }));
    await user.click(screen.getByRole('button', { name: 'Recover data' }));
    return { onClose };
};

describe('FileForm recovery telemetry', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        uploadedKeys = processedKeys;
        mockReactivateKeys.mockReset().mockResolvedValue({ details: [{ id: 'first', type: 'success' }] });
    });

    it('reports a recovery with the source that opened the modal', async () => {
        uploadedKeys = [processedKeys[0]];

        const { onClose } = await submitFileRecovery('banner');

        expect(mockReactivateKeys).toHaveBeenCalledExactlyOnceWith({
            keyReactivationRecords: [
                expect.objectContaining({ keysToReactivate: [expect.objectContaining({ id: 'first' })] }),
            ],
        });
        expect(mockSendFileRecoverySucceeded).toHaveBeenCalledExactlyOnceWith('banner');
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('reports the source as other when the modal is opened without one', async () => {
        await submitFileRecovery();

        expect(mockSendFileRecoverySucceeded).toHaveBeenCalledExactlyOnceWith('other');
    });

    it('skips the event when no key is restored', async () => {
        mockReactivateKeys.mockResolvedValue({ details: [{ id: 'first', type: 'error', error: new Error() }] });

        const { onClose } = await submitFileRecovery('banner');

        expect(onClose).toHaveBeenCalledTimes(1);
        expect(mockSendFileRecoverySucceeded).not.toHaveBeenCalled();
    });

    it('skips the event when the recovery fails', async () => {
        const error = new Error('restore failed');
        mockReactivateKeys.mockRejectedValue(error);

        const { onClose } = await submitFileRecovery('banner');

        expect(mockHandleError).toHaveBeenCalledWith(error);
        expect(onClose).not.toHaveBeenCalled();
        expect(mockSendFileRecoverySucceeded).not.toHaveBeenCalled();
    });
});
