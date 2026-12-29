import { render, renderHook, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { selectRecoveryFileData } from '@proton/account/recovery/recoveryFile';
import { RecoveryFileShareAbortedError } from '@proton/shared/lib/recoveryFile/recoveryFile';

import ExportRecoveryFileButton from './ExportRecoveryFileButton';
import { useUpdateRecoveryFile } from './useUpdateRecoveryFile';

const mockDispatch = (action: () => Promise<unknown>) => action();
const mockUpdateDeviceRecovery = vi.fn<(deviceRecovery: boolean) => Promise<boolean>>();
const mockDownloadRecoveryFile = vi.fn<() => Promise<string | undefined>>();
const mockExportRecoveryFile = vi.fn<(contents: string) => Promise<void>>();
const mockCreateNotification = vi.fn();
const mockSendSettingEnabled = vi.fn();
const mockSendMethodCreatedIfDataLocked = vi.fn();

const recoveryFileData: ReturnType<typeof selectRecoveryFileData> = {
    isAvailableOnDevice: false,
    isRecoveryFileAvailable: true,
    hasCurrentRecoveryFile: true,
    hasOutdatedRecoveryFile: false,
    recoverySecrets: [],
    canRevokeRecoveryFiles: true,
    hasDeviceRecoveryEnabled: false,
    loading: false,
};

vi.mock('@proton/account/recovery/deviceRecovery', () => ({
    updateDeviceRecoverySettingsThunk:
        ({ deviceRecovery }: { deviceRecovery: boolean }) =>
        () =>
            mockUpdateDeviceRecovery(deviceRecovery),
}));
vi.mock('@proton/account/recovery/recoveryFile', () => ({
    downloadRecoveryFileThunk: () => mockDownloadRecoveryFile,
}));
vi.mock('@proton/account/store/hooks', () => ({ useDispatch: () => mockDispatch }));
vi.mock('@proton/redux-shared-store/sharedProvider', () => ({
    useDispatch: () => mockDispatch,
}));
vi.mock('@proton/app-context/useNotifications', () => ({
    useNotifications: () => ({ createNotification: mockCreateNotification }),
}));
vi.mock('@proton/shared/lib/recoveryFile/recoveryFile', () => ({
    exportRecoveryFile: (contents: string) => mockExportRecoveryFile(contents),
    RecoveryFileShareAbortedError: class extends Error {},
}));
vi.mock('./VoidRecoveryFilesModal', () => ({ default: () => null }));
vi.mock('./recoverySettingsTelemetry', () => ({
    useRecoverySettingsTelemetry: () => ({
        sendRecoverySettingEnabled: mockSendSettingEnabled,
        sendRecoveryMethodCreatedIfDataLocked: mockSendMethodCreatedIfDataLocked,
    }),
}));

describe('Recovery methods set up while data is locked', () => {
    beforeEach(() => {
        vi.resetAllMocks();
        mockUpdateDeviceRecovery.mockResolvedValue(true);
        mockDownloadRecoveryFile.mockResolvedValue('test recovery file');
        mockExportRecoveryFile.mockResolvedValue(undefined);
    });

    it('reports device recovery once it is enabled', async () => {
        const { result } = renderHook(() => useUpdateRecoveryFile(recoveryFileData));

        await result.current.toggleDeviceRecovery(true);

        expect(mockSendSettingEnabled).toHaveBeenCalledExactlyOnceWith({ setting: 'device_recovery' });
        expect(mockSendMethodCreatedIfDataLocked).toHaveBeenCalledExactlyOnceWith('device_recovery');
    });

    it('skips the device recovery event when disabling, when already enabled, or when enabling fails', async () => {
        const { result } = renderHook(() => useUpdateRecoveryFile(recoveryFileData));
        await result.current.toggleDeviceRecovery(false);

        mockUpdateDeviceRecovery.mockResolvedValueOnce(false);
        await result.current.toggleDeviceRecovery(true);

        const error = new Error('enable failed');
        mockUpdateDeviceRecovery.mockRejectedValueOnce(error);
        await expect(result.current.toggleDeviceRecovery(true)).rejects.toBe(error);

        expect(mockSendSettingEnabled).not.toHaveBeenCalled();
        expect(mockSendMethodCreatedIfDataLocked).not.toHaveBeenCalled();
    });

    it('reports the recovery file once it is exported', async () => {
        const user = userEvent.setup();
        render(<ExportRecoveryFileButton />);

        await user.click(screen.getByRole('button', { name: 'Download recovery file' }));

        expect(mockExportRecoveryFile).toHaveBeenCalledExactlyOnceWith('test recovery file');
        expect(mockSendSettingEnabled).toHaveBeenCalledExactlyOnceWith({ setting: 'recovery_file_download' });
        expect(mockSendMethodCreatedIfDataLocked).toHaveBeenCalledExactlyOnceWith('recovery_file_download');
    });

    it.each([new RecoveryFileShareAbortedError(), new Error('export failed')])(
        'skips telemetry when file export rejects with %s',
        async (error) => {
            mockExportRecoveryFile.mockRejectedValueOnce(error);
            const user = userEvent.setup();
            render(<ExportRecoveryFileButton />);

            await user.click(screen.getByRole('button', { name: 'Download recovery file' }));

            expect(mockExportRecoveryFile).toHaveBeenCalledTimes(1);
            expect(mockSendSettingEnabled).not.toHaveBeenCalled();
            expect(mockSendMethodCreatedIfDataLocked).not.toHaveBeenCalled();
        }
    );

    it('skips telemetry when there is no recovery file to export', async () => {
        mockDownloadRecoveryFile.mockResolvedValueOnce(undefined);
        const user = userEvent.setup();
        render(<ExportRecoveryFileButton />);

        await user.click(screen.getByRole('button', { name: 'Download recovery file' }));

        expect(mockExportRecoveryFile).not.toHaveBeenCalled();
        expect(mockSendSettingEnabled).not.toHaveBeenCalled();
        expect(mockSendMethodCreatedIfDataLocked).not.toHaveBeenCalled();
    });
});
