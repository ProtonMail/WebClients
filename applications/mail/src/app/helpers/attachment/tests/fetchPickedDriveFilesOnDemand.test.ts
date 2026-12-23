import type { PickedFile } from '@proton/drive/public/drivePickerModal';
import type { ProtonDriveClient } from '@proton/drive/sdk';
import { traceInitiativeError } from '@proton/shared/lib/helpers/sentry';

import { fetchPickedDriveFiles } from '../fetchPickedDriveFiles';
import { fetchPickedDriveFilesOnDemand } from '../fetchPickedDriveFilesOnDemand';

vi.mock('@proton/shared/lib/helpers/sentry', async () => ({
    ...(await vi.importActual('@proton/shared/lib/helpers/sentry')),
    traceInitiativeError: vi.fn(),
}));
vi.mock('../fetchPickedDriveFiles', () => ({ fetchPickedDriveFiles: vi.fn() }));

const drive = {} as ProtonDriveClient;
const pickedFiles: PickedFile[] = [];

describe('fetchPickedDriveFilesOnDemand', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('reads the bytes in use when fetching and passes the result through', async () => {
        const signal = new AbortController().signal;
        vi.mocked(fetchPickedDriveFiles).mockResolvedValue({ status: 'done', files: [] });

        const result = await fetchPickedDriveFilesOnDemand(drive, pickedFiles, { getUsedBytes: () => 700, signal });

        expect(result).toEqual({ status: 'done', files: [] });
        expect(fetchPickedDriveFiles).toHaveBeenCalledWith(drive, pickedFiles, { usedBytes: 700, signal });
    });

    it('is cancelled when the picker closed before the fetch started', async () => {
        const controller = new AbortController();
        controller.abort();

        const result = await fetchPickedDriveFilesOnDemand(drive, pickedFiles, {
            getUsedBytes: () => 0,
            signal: controller.signal,
        });

        expect(result).toEqual({ status: 'cancelled' });
        expect(fetchPickedDriveFiles).not.toHaveBeenCalled();
    });

    it('is cancelled when the picker closed while a too big result came back', async () => {
        const controller = new AbortController();
        vi.mocked(fetchPickedDriveFiles).mockImplementation(async () => {
            controller.abort();
            return { status: 'tooBig' };
        });

        const result = await fetchPickedDriveFilesOnDemand(drive, pickedFiles, {
            getUsedBytes: () => 0,
            signal: controller.signal,
        });

        expect(result).toEqual({ status: 'cancelled' });
    });

    it("reports an unexpected error with reason 'attachFailed' and rethrows it", async () => {
        const unexpected = new TypeError('Cannot read secret-report.pdf');
        vi.mocked(fetchPickedDriveFiles).mockRejectedValue(unexpected);

        await expect(
            fetchPickedDriveFilesOnDemand(drive, pickedFiles, {
                getUsedBytes: () => 0,
                signal: new AbortController().signal,
            })
        ).rejects.toBe(unexpected);

        expect(traceInitiativeError).toHaveBeenCalledTimes(1);
        expect(vi.mocked(traceInitiativeError).mock.calls[0][2]).toEqual({
            tags: { reason: 'attachFailed' },
            extra: { errorName: 'TypeError' },
        });
    });
});
