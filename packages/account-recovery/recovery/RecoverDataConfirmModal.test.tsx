import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { PromptProps } from '@proton/components/components/prompt/Prompt';

import RecoverDataConfirmModal from './RecoverDataConfirmModal';

const mockUpdateFeature = vi.fn<(value: boolean) => Promise<void>>();
const mockNotifyError = vi.fn();

vi.mock('@proton/features/useFeature', () => ({ default: () => ({ update: mockUpdateFeature }) }));
vi.mock('@proton/components/hooks/useErrorHandler', () => ({ useNotifyErrorHandler: () => mockNotifyError }));
vi.mock('@proton/components/components/prompt/Prompt', () => ({
    default: ({ buttons, onClose }: PromptProps) => {
        const [confirmButton, cancelButton] = Array.isArray(buttons) ? buttons : [buttons];
        return (
            <>
                {confirmButton}
                {cancelButton}
                <button type="button" onClick={onClose}>
                    Close prompt
                </button>
            </>
        );
    },
}));

describe('RecoverDataConfirmModal', () => {
    const onClose = vi.fn();
    const onDismissalCanceled = vi.fn();
    const onDismissalConfirmed = vi.fn();

    const setup = () => {
        render(
            <RecoverDataConfirmModal
                open
                onClose={onClose}
                onDismissalCanceled={onDismissalCanceled}
                onDismissalConfirmed={onDismissalConfirmed}
            />
        );
        return {
            user: userEvent.setup(),
            confirmButton: screen.getByRole('button', { name: "Don't show again" }),
            cancelButton: screen.getByRole('button', { name: 'Cancel' }),
        };
    };

    beforeEach(() => {
        vi.resetAllMocks();
    });

    it('reports a cancellation only for the cancel button', async () => {
        const { user, cancelButton } = setup();

        await user.click(screen.getByRole('button', { name: 'Close prompt' }));
        expect(onClose).toHaveBeenCalledTimes(1);
        expect(onDismissalCanceled).not.toHaveBeenCalled();

        await user.click(cancelButton);
        expect(onClose).toHaveBeenCalledTimes(2);
        expect(onDismissalCanceled).toHaveBeenCalledTimes(1);
        expect(mockUpdateFeature).not.toHaveBeenCalled();
    });

    it('confirms and closes only once the dismissal is saved', async () => {
        const save = Promise.withResolvers<void>();
        mockUpdateFeature.mockReturnValueOnce(save.promise);
        const { user, confirmButton, cancelButton } = setup();

        await user.click(confirmButton);
        expect(mockUpdateFeature).toHaveBeenCalledExactlyOnceWith(true);
        expect(confirmButton).toBeDisabled();
        expect(cancelButton).toBeDisabled();
        expect(onDismissalConfirmed).not.toHaveBeenCalled();
        expect(onClose).not.toHaveBeenCalled();

        await act(async () => save.resolve());
        expect(onDismissalConfirmed).toHaveBeenCalledTimes(1);
        expect(onClose).toHaveBeenCalledTimes(1);
        expect(onDismissalCanceled).not.toHaveBeenCalled();
    });

    it('stays open and can be retried or canceled when the save fails', async () => {
        const error = new Error('offline');
        mockUpdateFeature.mockRejectedValueOnce(error);
        const { user, confirmButton, cancelButton } = setup();

        await user.click(confirmButton);

        expect(mockNotifyError).toHaveBeenCalledExactlyOnceWith(error);
        expect(onDismissalConfirmed).not.toHaveBeenCalled();
        expect(onClose).not.toHaveBeenCalled();
        expect(confirmButton).toBeEnabled();
        expect(cancelButton).toBeEnabled();
    });
});
