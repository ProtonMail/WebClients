import { fireEvent } from '@testing-library/react';

import type { Attachment } from '@proton/shared/lib/interfaces/mail/Message';

import { clearAll } from '../../../../helpers/tests/helper';
import { mailTestRender } from '../../../../helpers/tests/render';
import type { AttachmentDriveSaveState } from '../../../../store/attachmentDriveSaves/attachmentDriveSavesSlice';
import AttachmentDriveSaveRow from './AttachmentDriveSaveRow';

const archive = { ID: 'ID3', Name: 'archive.zip' } as Attachment;

const renderRow = async (state?: AttachmentDriveSaveState) => {
    const onRetry = vi.fn();

    const view = await mailTestRender(<AttachmentDriveSaveRow attachment={archive} onRetry={onRetry} />, {
        preloadedState: { attachmentDriveSaves: state ? { ID3: state } : {} },
    });
    return { ...view, onRetry };
};

describe('AttachmentDriveSaveRow', () => {
    afterEach(() => clearAll());

    it('shows nothing when the attachment has no save', async () => {
        const { queryByTestId } = await renderRow();

        expect(queryByTestId('attachment-drive-save-row')).toBe(null);
    });

    it('shows nothing while saving', async () => {
        const { queryByTestId } = await renderRow({ status: 'saving', percentage: 25 });

        expect(queryByTestId('attachment-drive-save-row')).toBe(null);
    });

    it('shows nothing once saved, as the open icon on the attachment shows it', async () => {
        const { queryByTestId } = await renderRow({ status: 'saved', drivePath: '/volume/file' });

        expect(queryByTestId('attachment-drive-save-row')).toBe(null);
    });

    it("the couldn't-save row shows Couldn't save, and Try again calls onRetry", async () => {
        const { getByRole, getByText, onRetry } = await renderRow({ status: 'failed' });

        getByText("Couldn't save");
        fireEvent.click(getByRole('button', { name: 'Try again' }));

        expect(onRetry).toHaveBeenCalledTimes(1);
    });
});
