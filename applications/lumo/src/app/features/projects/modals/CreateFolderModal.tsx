import React from 'react';

import { c } from 'ttag';

import { useNotifications } from '@proton/app-context/useNotifications';
import { Button } from '@proton/atoms/Button/Button';
import { InputField } from '@proton/atoms/InputField/InputField';
import { Modal } from '@proton/atoms/Modal/Modal';
import { ModalContent } from '@proton/atoms/Modal/ModalContent';
import { ModalFooter } from '@proton/atoms/Modal/ModalFooter';
import { ModalHeader } from '@proton/atoms/Modal/ModalHeader';
import useLoading from '@proton/hooks/useLoading';
import noop from '@proton/utils/noop';

import { useNativeComposerVisibilityApi } from '../../../components/Composer/hooks/useNativeComposerVisibilityApi';
import type { DriveBrowserHandle } from '../../../components/Files/DriveBrowser/DriveBrowser';
import { useDriveSDK } from '../../../hooks/useDriveSDK';
import { useUncontrolledField } from '../../../hooks/useUncontrolledField';

interface CreateFolderModalProps {
    open: boolean;
    folderId: string;
    driveBrowserRef: React.RefObject<DriveBrowserHandle | null>;
    onClose: () => void;
}

export const CreateFolderModal = ({ open, folderId, driveBrowserRef, onClose }: CreateFolderModalProps) => {
    const { createNotification } = useNotifications();
    const { createFolder } = useDriveSDK();
    const folderName = useUncontrolledField<HTMLInputElement>('');
    const [loading, withLoading] = useLoading();
    useNativeComposerVisibilityApi({ hideComposer: open });

    const handleClose = () => {
        folderName.reset('');
        onClose();
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        const trimmedFolderName = folderName.getValue().trim();
        if (!trimmedFolderName) return;

        try {
            await createFolder(folderId, trimmedFolderName);
            createNotification({
                text: c('collider_2025:Success').t`Folder "${trimmedFolderName}" created successfully`,
                type: 'success',
            });
            folderName.reset('');
            onClose();
            driveBrowserRef.current?.triggerRefresh();
        } catch (error) {
            console.error('Failed to create folder:', error);
            createNotification({
                text: error instanceof Error ? error.message : c('collider_2025:Error').t`Failed to create folder`,
                type: 'error',
            });
        }
    };

    return (
        <Modal
            as="form"
            disableCloseOnEscape={loading}
            onClose={handleClose}
            onSubmit={(e: React.FormEvent) => withLoading(handleSubmit(e)).catch(noop)}
            size="large"
            open={open}
        >
            <ModalHeader closeButtonProps={{ disabled: loading }} title={c('Title').t`Create a new folder`} />
            <ModalContent>
                <InputField
                    dir="auto"
                    {...folderName.bind}
                    id="folder-name"
                    autoFocus
                    label={c('Label').t`Folder name`}
                    placeholder={c('Placeholder').t`Enter a new folder name`}
                    required
                />
            </ModalContent>
            <ModalFooter>
                <Button type="button" onClick={handleClose} disabled={loading}>
                    {c('Action').t`Cancel`}
                </Button>
                <Button color="norm" type="submit" loading={loading} disabled={!folderName.value.trim()}>
                    {c('Action').t`Create`}
                </Button>
            </ModalFooter>
        </Modal>
    );
};
