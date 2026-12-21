import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { createHappyDomPageDriver } from '../../../modules/testing/happyDomPageDriver';
import { UploadButton } from './UploadButton';
import { UploadBlockedReason } from './types';

const driver = createHappyDomPageDriver();
const button = driver.root.getByRole('button', { name: /Upload/ });

const renderButton = (props: Partial<Parameters<typeof UploadButton>[0]> = {}) => {
    const onUpload = vi.fn();
    render(
        <UploadButton
            accept={undefined}
            multiple
            blockedReason={undefined}
            uploadingCount={0}
            progress={0}
            isDone={false}
            onUpload={onUpload}
            {...props}
        />
    );
    return { onUpload };
};

describe('UploadButton', () => {
    it('is on, labelled "Upload", when the folder takes uploads', async () => {
        renderButton();

        await driver.expect.enabled(button, true);
        await driver.expect.attribute(button, 'title', 'Upload');
    });

    it('shows the progress while uploading', async () => {
        renderButton({ uploadingCount: 2, progress: 40 });
        await driver.expect.attribute(button, 'title', 'Uploading 40%');
        await driver.expect.attribute(button, 'aria-busy', 'true');
    });

    it('shows "Uploaded" once an upload just ended', async () => {
        renderButton({ isDone: true });

        await driver.expect.attribute(button, 'title', 'Uploaded');
    });

    it('is only an icon on phone, still named for screen readers', async () => {
        renderButton({ isPhone: true });

        await driver.expect.visible(button);
        // The label is the icon's alternative text: no text next to it.
        expect(screen.getByRole('button').textContent).toBe('Upload');
    });

    it.each([
        [UploadBlockedReason.NotAFolder, 'Open a folder to upload into it'],
        [UploadBlockedReason.DeviceRoot, 'Open a folder of this device to upload into it'],
        [UploadBlockedReason.ReadOnly, "You can't upload into this folder"],
        [UploadBlockedReason.Checking, 'Checking if you can upload into this folder'],
    ])('is off, and its tooltip says why, when %s', async (blockedReason, tooltip) => {
        renderButton({ blockedReason });

        await driver.expect.enabled(button, false);
        await driver.expect.attribute(button, 'title', tooltip);
    });

    it('hands the files chosen in the file dialog to onUpload, and offers the accepted types', async () => {
        const { onUpload } = renderButton({ accept: ['.pdf', 'image/*'] });
        const input = screen.getByTestId('file-picker-upload-input');
        const file = new File(['x'], 'report.pdf', { type: 'application/pdf' });

        await userEvent.upload(input, file);

        expect(input).toHaveAttribute('accept', '.pdf,image/*');
        expect(onUpload).toHaveBeenCalledTimes(1);
        expect(onUpload.mock.calls[0][0]).toHaveLength(1);
    });

    it('lets the file dialog choose several files only when the picker picks several', () => {
        renderButton({ multiple: false });
        expect(screen.getByTestId('file-picker-upload-input')).not.toHaveAttribute('multiple');
    });
});
