import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import type { ModalStateReturnObj } from '@proton/components/components/modalTwo/useModalState';
import { validateNodeName } from '@proton/drive/modules/validation';
import { MAX_NAME_LENGTH } from '@proton/shared/lib/drive/constants';

import { RenameAlbumModal } from './RenameAlbumModal';

// The warning text comes from the validator shared with the file rename modal.
const LENGTH_WARNING = validateNodeName('a'.repeat(MAX_NAME_LENGTH + 1)) as string;

const renderModal = (initialName = 'My album') => {
    const renameAlbumModal: ModalStateReturnObj = {
        modalProps: { open: true, onClose: vi.fn(), onExit: vi.fn() },
        openModal: vi.fn(),
        render: true,
    };
    const renameAlbum = vi.fn().mockResolvedValue(undefined);
    render(
        <RenameAlbumModal renameAlbumModal={renameAlbumModal} renameAlbum={renameAlbum} initialName={initialName} />
    );
    return { renameAlbum, openModal: renameAlbumModal.openModal };
};

const typeName = (name: string) => {
    fireEvent.change(screen.getByLabelText('Album name'), { target: { value: name } });
};

const submit = () => {
    // The modal's dialog is marked aria-hidden in JSDOM, so `hidden: true` is needed to query its buttons.
    fireEvent.click(screen.getByRole('button', { name: 'Rename', hidden: true }));
};

describe('RenameAlbumModal', () => {
    it('has a length warning to check against', () => {
        expect(LENGTH_WARNING).toBeTruthy();
    });

    it('shows no warning and renames the album below the limit', async () => {
        const { renameAlbum, openModal } = renderModal();
        const name = 'a'.repeat(MAX_NAME_LENGTH - 1);

        typeName(name);
        expect(screen.queryByText(LENGTH_WARNING)).not.toBeInTheDocument();

        submit();
        expect(renameAlbum).toHaveBeenCalledWith(name);
        await waitFor(() => expect(openModal).toHaveBeenCalledWith(false));
    });

    it('shows no warning and renames the album at the limit', async () => {
        const { renameAlbum, openModal } = renderModal();
        const name = 'a'.repeat(MAX_NAME_LENGTH);

        typeName(name);
        expect(screen.queryByText(LENGTH_WARNING)).not.toBeInTheDocument();

        submit();
        expect(renameAlbum).toHaveBeenCalledWith(name);
        await waitFor(() => expect(openModal).toHaveBeenCalledWith(false));
    });

    it('shows the length warning while typing above the limit and does not rename', () => {
        const { renameAlbum } = renderModal();

        typeName('a'.repeat(MAX_NAME_LENGTH + 1));
        // Shown before any submit attempt, like the file rename modal
        expect(screen.getByText(LENGTH_WARNING)).toBeInTheDocument();

        submit();
        expect(renameAlbum).not.toHaveBeenCalled();
        expect(screen.getByText(LENGTH_WARNING)).toBeInTheDocument();
    });

    it('removes the warning once the name is back within the limit', () => {
        renderModal();

        typeName('a'.repeat(MAX_NAME_LENGTH + 1));
        expect(screen.getByText(LENGTH_WARNING)).toBeInTheDocument();

        typeName('a'.repeat(MAX_NAME_LENGTH));
        expect(screen.queryByText(LENGTH_WARNING)).not.toBeInTheDocument();
    });

    it('opens with the current album name and no warning', () => {
        renderModal('Holidays');

        expect(screen.getByLabelText('Album name')).toHaveValue('Holidays');
        expect(screen.queryByText(validateNodeName('') as string)).not.toBeInTheDocument();
    });
});
