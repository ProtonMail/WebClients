import { act, renderHook } from '@testing-library/react';
import { vi } from 'vitest';

import { resumeImport } from '../api/api';
import { ApiImportProvider } from '../api/api.interface';
import { EASY_SWITCH_FEATURES, ImportType } from '../interface';
import type { Importer } from '../logic/importers/importers.interface';
import { useResumeImport } from './useResumeImport';

const mockApi = vi.fn();
vi.mock('@proton/app-context/useApi', () => ({ useApi: () => mockApi }));

const mockCall = vi.fn().mockResolvedValue(undefined);
vi.mock('@proton/components/hooks/useEventManager', () => ({
    __esModule: true,
    default: () => ({ call: mockCall }),
}));

const mockCreateNotification = vi.fn();
vi.mock('@proton/app-context/useNotifications', () => ({
    useNotifications: () => ({ createNotification: mockCreateNotification }),
}));

const mockTrackEvent = vi.fn();
vi.mock('./useTrackImportAction', () => ({
    useTrackImportAction: () => mockTrackEvent,
}));

const importer: Importer = {
    ID: 'importer-id',
    account: 'jane@gmail.com',
    products: [ImportType.MAIL, ImportType.DRIVE],
    provider: ApiImportProvider.GOOGLE,
};

const renderResume = () => renderHook(() => useResumeImport(importer, ImportType.DRIVE)).result.current;

describe('useResumeImport', () => {
    it('resumes the import of the product, refreshes the events, confirms and tracks the resume once', async () => {
        mockApi.mockResolvedValue({ Code: 1000 });
        const onResumed = vi.fn();
        const resume = renderResume();

        await act(() => resume({ onResumed }));

        expect(mockApi).toHaveBeenCalledTimes(1);
        expect(mockApi).toHaveBeenCalledWith(
            resumeImport({ ImporterID: 'importer-id', Features: [EASY_SWITCH_FEATURES.IMPORT_DRIVE] })
        );
        expect(onResumed).toHaveBeenCalledTimes(1);
        expect(mockCall).toHaveBeenCalledTimes(1);
        expect(mockCreateNotification).toHaveBeenCalledTimes(1);
        expect(mockCreateNotification).toHaveBeenCalledWith({ text: 'Resuming import' });
        expect(mockTrackEvent).toHaveBeenCalledTimes(1);
        expect(mockTrackEvent).toHaveBeenCalledWith('resume_import');
    });

    it('confirms the resume even when the events refresh fails', async () => {
        mockApi.mockResolvedValue({ Code: 1000 });
        mockCall.mockRejectedValueOnce(new Error('Offline'));
        const onResumed = vi.fn();
        const resume = renderResume();

        await act(() => resume({ onResumed }));

        expect(onResumed).toHaveBeenCalledTimes(1);
        expect(mockCall).toHaveBeenCalledTimes(1);
        expect(mockCreateNotification).toHaveBeenCalledTimes(1);
        expect(mockCreateNotification).toHaveBeenCalledWith({ text: 'Resuming import' });
    });

    it('rejects without refreshing the events or confirming when the resume request fails', async () => {
        const error = new Error('Import is not paused');
        mockApi.mockRejectedValue(error);
        const onResumed = vi.fn();
        const resume = renderResume();

        await expect(act(() => resume({ onResumed }))).rejects.toBe(error);

        expect(onResumed).not.toHaveBeenCalled();
        expect(mockCall).not.toHaveBeenCalled();
        expect(mockCreateNotification).not.toHaveBeenCalled();
    });
});
