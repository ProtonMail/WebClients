import { act, fireEvent, within } from '@testing-library/react';

import type { Attachment } from '@proton/shared/lib/interfaces/mail/Message';

import { clearAll } from '../../../../helpers/tests/helper';
import { mailTestRender } from '../../../../helpers/tests/render';
import type { AttachmentDriveSavesState } from '../../../../store/attachmentDriveSaves/attachmentDriveSavesSlice';
import AttachmentPreviewSaveToDriveButton from './AttachmentPreviewSaveToDriveButton';

const archive = { ID: 'ID1', Name: 'archive.zip', MIMEType: 'application/zip', Size: 10 } as Attachment;
const photo = { ID: 'ID2', Name: 'photo.png', MIMEType: 'image/png', Size: 20 } as Attachment;

const savingArchive = { ID1: { status: 'saving' as const, percentage: 40 } };

describe('AttachmentPreviewSaveToDriveButton', () => {
    afterEach(() => clearAll());

    const renderButton = async (attachment: Attachment, saves: AttachmentDriveSavesState = {}) => {
        const onSaveToDrive = vi.fn(() => Promise.resolve());
        const view = await mailTestRender(
            <AttachmentPreviewSaveToDriveButton attachment={attachment} onSaveToDrive={onSaveToDrive} />,
            { preloadedState: { attachmentDriveSaves: saves } }
        );

        return { ...view, onSaveToDrive, button: view.getByTestId('file-preview:actions:save-to-drive') };
    };

    it('is named Save to Proton Drive', async () => {
        const { button, getByRole } = await renderButton(archive);

        expect(getByRole('button', { name: 'Save to Proton Drive' })).toBe(button);
        expect(button.querySelector('svg.logo.glyph-only')).toBeInTheDocument();
    });

    it('clicking hands over the attachment', async () => {
        const { button, onSaveToDrive } = await renderButton(archive);

        fireEvent.click(button);

        expect(onSaveToDrive).toHaveBeenCalledWith(archive);
    });

    it('is busy and does nothing on click while that attachment saves', async () => {
        const { button, onSaveToDrive } = await renderButton(archive, { ID1: { status: 'saving' } });

        expect(button).toHaveAttribute('aria-disabled', 'true');
        expect(button).toHaveAttribute('aria-busy', 'true');
        expect(within(button).getByTestId('circle-loader')).toBeInTheDocument();

        fireEvent.click(button);

        expect(onSaveToDrive).not.toHaveBeenCalled();
    });

    it('shows the ring and the saving tooltip while the attachment saves', async () => {
        const { button, findByText } = await renderButton(archive, savingArchive);

        expect(button.querySelector('.progress-ring-arc')).toHaveAttribute('stroke-dasharray', '40, 100');

        act(() => button.focus());

        await findByText('Saving to Proton Drive… 40%');
    });

    it('names the button Saving to Proton Drive without the percentage', async () => {
        const { button, getByRole } = await renderButton(archive, savingArchive);

        expect(getByRole('button', { name: 'Saving to Proton Drive…' })).toBe(button);
    });

    it('keeps its ring out of the busy icon button style that hides a direct svg child', async () => {
        const { button } = await renderButton(archive, savingArchive);

        const ring = button.querySelector('svg.progress-ring');

        expect(ring?.parentElement?.parentElement).toBe(button);
    });

    it('is usable again once the save has ended', async () => {
        const { button, onSaveToDrive } = await renderButton(archive, { ID1: { status: 'failed' } });

        expect(button).toBeEnabled();
        expect(button.querySelector('svg.logo')).toBeInTheDocument();

        fireEvent.click(button);

        expect(onSaveToDrive).toHaveBeenCalledWith(archive);
    });

    it('shows another attachment’s state when given another attachment', async () => {
        const { button, onSaveToDrive, rerender, getByRole } = await renderButton(archive, savingArchive);
        expect(button).toHaveAttribute('aria-disabled', 'true');

        await rerender(<AttachmentPreviewSaveToDriveButton attachment={photo} onSaveToDrive={onSaveToDrive} />);

        const photoButton = getByRole('button', { name: 'Save to Proton Drive' });
        expect(photoButton).toBeEnabled();

        fireEvent.click(photoButton);

        expect(onSaveToDrive).toHaveBeenCalledWith(photo);
    });
});
