import { useModalStatic } from '@proton/atoms/Modal/useModal';

import ContactMergeDetailsModal from '../merge/ContactMergeDetailsModal';
import type { ContactMergeProps } from '../merge/ContactMergeModal';
import ContactMergeModal from '../merge/ContactMergeModal';
import type { ContactMergePreviewModalProps } from '../merge/ContactMergePreviewModal';
import ContactMergePreviewModal from '../merge/ContactMergePreviewModal';

export const useContactMergeModals = () => {
    const [contactMergeModal, handleShowContactMergeModal] = useModalStatic(ContactMergeModal);

    const [contactMergePreviewModal, handleShowContactMergePreviewModal] = useModalStatic(ContactMergePreviewModal);

    const [contactMergeDetailsModal, handleShowContactMergeDetailsModal] = useModalStatic(ContactMergeDetailsModal);

    const handleMergeDetails = (contactID: string) => {
        handleShowContactMergeDetailsModal({ contactID });
    };

    const handleMergePreview = (props: ContactMergePreviewModalProps) => {
        handleShowContactMergePreviewModal(props);
    };

    const handleMerge = (props: ContactMergeProps) => {
        handleShowContactMergeModal({
            ...props,
            onMergeDetails: handleMergeDetails,
            onMergePreview: handleMergePreview,
        });
    };

    const modals = (
        <>
            {contactMergeModal}
            {contactMergePreviewModal}
            {contactMergeDetailsModal}
        </>
    );

    return {
        modals,
        onMerge: handleMerge,
    };
};
