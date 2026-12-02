import { fireEvent } from '@testing-library/react';

import useAppLink from '@proton/components/components/link/useAppLink';
import { APPS } from '@proton/shared/lib/constants';
import type { Attachment } from '@proton/shared/lib/interfaces/mail/Message';

import { clearAll } from '../../../../helpers/tests/helper';
import { mailTestRender } from '../../../../helpers/tests/render';
import type { AttachmentDriveSaveState } from '../../../../hooks/attachments/useAttachmentDriveSaveStates';
import { useAttachmentDriveSaveStates } from '../../../../hooks/attachments/useAttachmentDriveSaveStates';
import AttachmentDriveSaveRow, { getShownPercentage } from './AttachmentDriveSaveRow';

vi.mock('@proton/components/components/link/useAppLink');
vi.mock('../../../../hooks/attachments/useAttachmentDriveSaveStates');

const archive = { ID: 'ID3', Name: 'archive.zip' } as Attachment;

const renderRow = async (state?: AttachmentDriveSaveState) => {
    const retry = vi.fn();
    const appLink = vi.fn();
    vi.mocked(useAttachmentDriveSaveStates).mockReturnValue({ states: state ? { ID3: state } : {}, retry });
    vi.mocked(useAppLink).mockReturnValue(appLink);

    const view = await mailTestRender(<AttachmentDriveSaveRow attachment={archive} />);
    return { ...view, retry, appLink };
};

describe('AttachmentDriveSaveRow', () => {
    afterEach(() => clearAll());

    it.each([
        ['NaN', NaN, undefined],
        ['Infinity', Infinity, undefined],
        ['below 0', -5, 0],
        ['above 100', 150, 100],
        ['a fraction, rounded down', 99.6, 99],
        ['0, kept as a number', 0, 0],
    ])('shows the right percentage for %s', (_, percentage, expected) => {
        expect(getShownPercentage(percentage)).toBe(expected);
    });

    it('shows nothing when the attachment has no save', async () => {
        const { queryByTestId } = await renderRow();

        expect(queryByTestId('attachment-drive-save-row')).toBe(null);
    });

    it('a busy row shows no number and a busy bar', async () => {
        const { getByTestId, queryByText } = await renderRow({ status: 'saving' });

        expect(getByTestId('attachment-drive-save-row:bar')).toHaveClass('message-attachmentDriveSaveRow-bar--busy');
        expect(queryByText(/%/)).toBe(null);
    });

    it('a row at 25% shows 25% and a bar at 25', async () => {
        const { getByTestId, getByText } = await renderRow({ status: 'saving', percentage: 25 });

        expect(getByTestId('attachment-drive-save-row:bar')).toHaveAttribute('value', '25');
        getByText('25%');
    });

    it('the padlock reads Encrypted, and the bar and the percentage are hidden from screen readers', async () => {
        const { getByTestId, getByText } = await renderRow({ status: 'saving', percentage: 25 });

        getByText('Encrypted');
        expect(getByTestId('attachment-drive-save-row:bar')).toHaveAttribute('aria-hidden', 'true');
        expect(getByText('25%')).toHaveAttribute('aria-hidden', 'true');
    });

    it('the saved row shows Saved to Drive, and Open in Drive opens Drive in a new tab', async () => {
        const { getByRole, getByText, appLink } = await renderRow({ status: 'saved' });

        getByText('Saved to Drive');
        fireEvent.click(getByRole('button', { name: 'Open in Drive' }));

        expect(appLink).toHaveBeenCalledWith('/', APPS.PROTONDRIVE, true);
    });

    it("the couldn't-save row shows Couldn't save, and Try again retries the attachment", async () => {
        const { getByRole, getByText, retry } = await renderRow({ status: 'failed' });

        getByText("Couldn't save");
        fireEvent.click(getByRole('button', { name: 'Try again' }));

        expect(retry).toHaveBeenCalledWith(archive);
    });
});
