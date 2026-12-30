import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { Modal } from '@proton/atoms/Modal/Modal';
import { ModalContent } from '@proton/atoms/Modal/ModalContent';
import { ModalFooter } from '@proton/atoms/Modal/ModalFooter';
import { ModalHeader } from '@proton/atoms/Modal/ModalHeader';

import { useNativeComposerVisibilityApi } from '../../../components/Composer/hooks/useNativeComposerVisibilityApi';

interface ConfirmRemoveAllFilesModalProps {
    open: boolean;
    fileCount: number;
    onClose: () => void;
    onConfirm: () => void;
}

export const ConfirmRemoveAllFilesModal = ({
    open,
    fileCount,
    onClose,
    onConfirm,
}: ConfirmRemoveAllFilesModalProps) => {
    useNativeComposerVisibilityApi({ hideComposer: open });

    return (
        <Modal onClose={onClose} size="small" open={open}>
            <ModalHeader title={c('collider_2025:Title').t`Remove all files?`} />
            <ModalContent>
                <p className="m-0">
                    {c('collider_2025:Info')
                        .t`This will remove all ${fileCount} files from this project. This action cannot be undone.`}
                </p>
            </ModalContent>
            <ModalFooter>
                <Button type="button" onClick={onClose}>
                    {c('Action').t`Cancel`}
                </Button>
                <Button color="danger" onClick={onConfirm}>
                    {c('collider_2025:Action').t`Remove all`}
                </Button>
            </ModalFooter>
        </Modal>
    );
};
