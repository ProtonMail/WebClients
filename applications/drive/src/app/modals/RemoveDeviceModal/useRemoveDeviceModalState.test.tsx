import { act, renderHook, waitFor } from '@testing-library/react';

import { useNotifications } from '@proton/app-context/useNotifications';
import useFormErrors from '@proton/components/components/v2/useFormErrors';
import { handleSdkError } from '@proton/drive/legacy/errorHandling';
import { BusDriverEventName, getBusDriver } from '@proton/drive/modules/busDriver';
import { getDeviceName } from '@proton/drive/modules/nodes';
import { ValidationError } from '@proton/drive/sdk';
import useLoading from '@proton/hooks/useLoading';

import { getDeviceByUid } from '../../utils/sdk/getDeviceByUid';
import { type UseRemoveDeviceModalProps, useRemoveDeviceModalState } from './useRemoveDeviceModalState';

vi.mock('@proton/components/components/v2/useFormErrors', () => ({
    __esModule: true,
    default: vi.fn(),
}));

vi.mock('@proton/app-context/useNotifications', () => ({
    useNotifications: vi.fn(),
}));

vi.mock('@proton/hooks/useLoading', () => ({
    __esModule: true,
    default: vi.fn(),
}));

vi.mock('@proton/drive/legacy/errorHandling');

vi.mock('../../utils/sdk/getDeviceByUid', () => ({
    getDeviceByUid: vi.fn(),
}));

vi.mock('@proton/drive/modules/nodes', () => ({
    getDeviceName: vi.fn(),
}));

vi.mock('@proton/drive/modules/busDriver', async () => ({
    ...(await vi.importActual('@proton/drive/modules/busDriver')),
    getBusDriver: vi.fn(),
}));

vi.mock('@proton/shared/lib/helpers/formValidators', () => ({
    requiredValidator: vi.fn((value: string) => ({ type: 'required', value })),
}));

const mockValidator = vi.fn();
const mockOnFormSubmit = vi.fn();
const mockCreateNotification = vi.fn();
const mockHandleError = vi.fn();
const mockWithSubmitting = vi.fn();
const mockEmit = vi.fn();
const mockDevice = { uid: 'device-uid' } as any;
const DEVICE_UID = 'device-uid';

describe('useRemoveDeviceModalState', () => {
    beforeEach(() => {
        vi.mocked(useFormErrors).mockReturnValue({
            validator: mockValidator,
            onFormSubmit: mockOnFormSubmit,
        } as any);

        vi.mocked(useNotifications).mockReturnValue({
            createNotification: mockCreateNotification,
        } as any);

        vi.mocked(useLoading).mockReturnValue([false, mockWithSubmitting] as any);
        mockWithSubmitting.mockImplementation((promise: Promise<unknown>) => promise);

        vi.mocked(getBusDriver).mockReturnValue({
            emit: mockEmit,
        } as any);

        vi.mocked(getDeviceByUid).mockResolvedValue(mockDevice);
        vi.mocked(getDeviceName).mockReturnValue('My device');

        mockValidator.mockReturnValue(null);
        mockOnFormSubmit.mockReturnValue(true);
        mockEmit.mockResolvedValue(undefined);
        mockCreateNotification.mockClear();
        mockHandleError.mockClear();
    });

    afterEach(() => {
        vi.clearAllMocks();
    });

    const renderRemoveDeviceModal = () => {
        const mockDrive = {
            deleteDevice: vi.fn().mockResolvedValue(undefined),
        };
        const onClose = vi.fn();
        const hookProps: UseRemoveDeviceModalProps = {
            deviceUid: DEVICE_UID,
            drive: mockDrive as any,
            onClose,
            open: true,
            onExit: vi.fn(),
        };

        const hook = renderHook((props: UseRemoveDeviceModalProps) => useRemoveDeviceModalState(props), {
            initialProps: hookProps,
        });

        return { hook, mockDrive, onClose, hookProps };
    };

    it('loads and exposes the device name for the provided uid', async () => {
        const { hook } = renderRemoveDeviceModal();

        await waitFor(() => {
            expect(hook.result.current.deviceName).toBe('My device');
        });

        expect(getDeviceByUid).toHaveBeenCalledWith(DEVICE_UID);
        expect(getDeviceName).toHaveBeenCalledWith(mockDevice);
    });

    const getLastNameMatchError = () => mockValidator.mock.calls.at(-1)?.[0][1];

    it.each([
        ['the same name', 'My Name Files', 'My Name Files'],
        ['surrounding spaces', '  My Name Files ', 'My Name Files'],
        ['a double space in the stored name', 'My Name Files', 'My Name  Files'],
        ['a non-breaking space in the stored name', 'My Name Files', 'My Name\u{00A0}Files'],
        ['a zero-width space in the stored name', 'My Name Files', 'My Name\u{200B} Files'],
        ['a left-to-right mark in the stored name', 'My Name Files', 'My Name\u{200E} Files'],
        ['a word joiner in the stored name', 'My Name Files', 'My Name\u{2060} Files'],
        ['a soft hyphen in the stored name', 'My Name Files', 'My Name\u{00AD} Files'],
        ['a decomposed accent', 'Caf\u{00E9}', 'Cafe\u{0301}'],
        ['a zero-width space in the typed name', 'My Name\u{200B} Files', 'My Name Files'],
        ['a non-breaking space in the typed name', 'My Name\u{00A0}Files', 'My Name Files'],
        ['a decomposed accent in the typed name', 'Cafe\u{0301}', 'Caf\u{00E9}'],
        ['an invisible-only name typed exactly', '\u{200B}', '\u{200B}'],
    ])('accepts the name with %s', async (_, typed, stored) => {
        vi.mocked(getDeviceName).mockReturnValue(stored);
        const { hook } = renderRemoveDeviceModal();

        await waitFor(() => {
            expect(hook.result.current.deviceName).toBe(stored);
        });

        act(() => {
            hook.result.current.setModel({ name: typed });
        });

        expect(getLastNameMatchError()).toBe('');
    });

    it.each([
        ['a different name', 'My Other Files'],
        ['a different case', 'my name files'],
    ])('rejects %s', async (_, typed) => {
        vi.mocked(getDeviceName).mockReturnValue('My Name Files');
        const { hook } = renderRemoveDeviceModal();

        await waitFor(() => {
            expect(hook.result.current.deviceName).toBe('My Name Files');
        });

        act(() => {
            hook.result.current.setModel({ name: typed });
        });

        expect(getLastNameMatchError()).toBe('Device name does not match');
    });

    it('rejects a zero-width space while no device name is known', async () => {
        vi.mocked(getDeviceByUid).mockResolvedValue(undefined);
        const { hook } = renderRemoveDeviceModal();

        await waitFor(() => {
            expect(handleSdkError).toHaveBeenCalled();
        });

        act(() => {
            hook.result.current.setModel({ name: '\u{200B}' });
        });

        expect(hook.result.current.deviceName).toBe('');
        expect(getLastNameMatchError()).toBe('Device name does not match');
    });

    it('rejects other text for a name made only of invisible characters', async () => {
        vi.mocked(getDeviceName).mockReturnValue('\u{200B}');
        const { hook } = renderRemoveDeviceModal();

        await waitFor(() => {
            expect(hook.result.current.deviceName).toBe('\u{200B}');
        });

        act(() => {
            hook.result.current.setModel({ name: '\u{200B}\u{200B}' });
        });

        expect(getLastNameMatchError()).toBe('Device name does not match');
    });

    it.each([
        ['the device is not found', () => vi.mocked(getDeviceByUid).mockResolvedValue(undefined)],
        ['the device lookup fails', () => vi.mocked(getDeviceByUid).mockRejectedValue(new Error('network'))],
    ])('tells the user when %s', async (_, setup) => {
        setup();
        const { hook } = renderRemoveDeviceModal();

        await waitFor(() => {
            expect(handleSdkError).toHaveBeenCalledWith(
                expect.any(Error),
                expect.objectContaining({ showNotification: true, fallbackMessage: "Can't retrieve device name" })
            );
        });

        expect(hook.result.current.deviceName).toBe('');
    });

    it('raises a ValidationError, which is not tracked, when the device is not found', async () => {
        vi.mocked(getDeviceByUid).mockResolvedValue(undefined);
        renderRemoveDeviceModal();

        await waitFor(() => {
            expect(handleSdkError).toHaveBeenCalledWith(expect.any(ValidationError), expect.anything());
        });
        const error = vi.mocked(handleSdkError).mock.calls[0][0] as ValidationError;
        expect(error.message).toBe("Can't retrieve device name");
    });

    it.each([
        ['resolves without a device', () => Promise.resolve(undefined)],
        ['fails', () => Promise.reject(new Error('network'))],
    ])('stays silent when the modal is closed before the lookup %s', async (_, lookup) => {
        let settle!: () => void;
        vi.mocked(getDeviceByUid).mockImplementation(
            () =>
                new Promise((resolve, reject) => {
                    settle = () => lookup().then(resolve, reject);
                }) as any
        );
        const { hook } = renderRemoveDeviceModal();

        hook.unmount();
        await act(async () => {
            settle();
            await new Promise((resolve) => setTimeout(resolve, 0));
        });

        expect(handleSdkError).not.toHaveBeenCalled();
    });

    it.each([
        ['resolves without a device', () => Promise.resolve(undefined)],
        ['fails', () => Promise.reject(new Error('network'))],
    ])('stays silent when the modal closes but stays mounted before the lookup %s', async (_, lookup) => {
        let settle!: () => void;
        vi.mocked(getDeviceByUid).mockImplementation(
            () =>
                new Promise((resolve, reject) => {
                    settle = () => lookup().then(resolve, reject);
                }) as any
        );
        const { hook, hookProps } = renderRemoveDeviceModal();

        hook.rerender({ ...hookProps, open: false });
        await act(async () => {
            settle();
            await new Promise((resolve) => setTimeout(resolve, 0));
        });

        expect(handleSdkError).not.toHaveBeenCalled();
    });

    it('does not look up the device while the modal is not open', () => {
        const mockDrive = { deleteDevice: vi.fn() };
        renderHook(() =>
            useRemoveDeviceModalState({
                deviceUid: DEVICE_UID,
                drive: mockDrive as any,
                open: false,
                onClose: vi.fn(),
                onExit: vi.fn(),
            })
        );

        expect(getDeviceByUid).not.toHaveBeenCalled();
    });

    it('submits removal when validation succeeds', async () => {
        const { hook, mockDrive, onClose } = renderRemoveDeviceModal();

        await waitFor(() => {
            expect(hook.result.current.deviceName).toBe('My device');
        });

        act(() => {
            hook.result.current.setModel({ name: 'My device' });
        });

        await act(async () => {
            await hook.result.current.handleSubmit();
        });

        expect(mockOnFormSubmit).toHaveBeenCalled();
        expect(mockEmit).toHaveBeenCalledWith(
            {
                type: BusDriverEventName.REMOVED_DEVICES,
                deviceUids: [DEVICE_UID],
            },
            mockDrive
        );
        expect(mockDrive.deleteDevice).toHaveBeenCalledWith(DEVICE_UID);
        expect(mockCreateNotification).toHaveBeenCalledWith({ text: 'Device removed' });
        expect(onClose).toHaveBeenCalled();
    });

    it('aborts removal when validation fails', async () => {
        mockOnFormSubmit.mockReturnValue(false);
        const { hook, mockDrive } = renderRemoveDeviceModal();

        await waitFor(() => {
            expect(hook.result.current.deviceName).toBe('My device');
        });

        await act(async () => {
            await hook.result.current.handleSubmit();
        });

        expect(mockOnFormSubmit).toHaveBeenCalled();
        expect(mockEmit).not.toHaveBeenCalled();
        expect(mockDrive.deleteDevice).not.toHaveBeenCalled();
        expect(mockCreateNotification).not.toHaveBeenCalled();
    });
});
