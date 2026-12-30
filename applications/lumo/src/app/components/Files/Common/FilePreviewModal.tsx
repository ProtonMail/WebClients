import { Modal } from '@proton/atoms/Modal/Modal';
import type { ModalStateProps } from '@proton/atoms/Modal/useModalState';

import type { Attachment } from '../../../types';
import { FilePreviewPanel } from './FilePreviewPanel';

import './FilePreviewModal.scss';

interface FilePreviewModalProps extends ModalStateProps {
    attachment: Attachment;
}

export const FilePreviewModal = ({ attachment, ...modalProps }: FilePreviewModalProps) => {
    const handleClose = () => modalProps.onClose?.();

    return (
        <Modal {...modalProps} size="large" className="file-preview-modal">
            <FilePreviewPanel attachment={attachment} onBack={handleClose} onClose={handleClose} />
        </Modal>
    );
};
