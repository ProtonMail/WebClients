import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import SelectRecoveryFiles from './SelectRecoveryFiles';

const createNotification = vi.fn();

vi.mock('@proton/app-context/useNotifications', () => ({ useNotifications: () => ({ createNotification }) }));

const upload = async (content: string) => {
    const onUpload = vi.fn();
    render(<SelectRecoveryFiles recoverySecrets={[]} onUpload={onUpload} />);
    await userEvent.upload(screen.getByLabelText('Upload'), new File([content], 'recovery.asc'));
    return onUpload;
};

describe('SelectRecoveryFiles', () => {
    beforeEach(() => {
        createNotification.mockClear();
    });

    it('says the file is not a recovery file or a private key when it contains neither', async () => {
        const onUpload = await upload('not a key');

        await waitFor(() =>
            expect(createNotification).toHaveBeenCalledWith({
                type: 'error',
                text: 'The uploaded file is not a recovery file or a private key. Please check the file and try again.',
            })
        );
        expect(onUpload).not.toHaveBeenCalled();
    });

    it('says recovery files cannot be used when the account has no active recovery file', async () => {
        const onUpload = await upload('-----BEGIN PGP MESSAGE-----\n\nwcBMA\n-----END PGP MESSAGE-----');

        await waitFor(() =>
            expect(createNotification).toHaveBeenCalledWith({
                type: 'error',
                text: "Recovery files can't be used because your account has no active recovery file. Try another recovery method instead.",
            })
        );
        expect(onUpload).not.toHaveBeenCalled();
    });
});
