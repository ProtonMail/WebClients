import { useCallback, useRef } from 'react';

import { useModalTwoStatic } from '@proton/components/components/modalTwo/useModalTwo';

import { withHoc } from '../../../internal/withHoc';
import { FilePickerModalView, type FilePickerViewProps } from './FilePickerModalView';
import type { DrivePickerModalOptions } from './types';
import { type UseFilePickerModalStateProps, useFilePickerModalState } from './useFilePickerModalState';

const FilePickerModalWithConfirm = (props: FilePickerViewProps) => (
    <>
        <FilePickerModalView {...props} />
        {props.confirmModal}
    </>
);

export const FilePickerModal = withHoc<UseFilePickerModalStateProps, FilePickerViewProps>(
    useFilePickerModalState,
    FilePickerModalWithConfirm
);

// Reopening while the previous modal is exiting must start with fresh navigation and selection.
const PickerSession = ({ session, ...props }: UseFilePickerModalStateProps & { session: number }) => (
    <FilePickerModal key={session} {...props} />
);

export const useDrivePickerModal = () => {
    const session = useRef(0);
    const [drivePickerModal, showModal] = useModalTwoStatic(PickerSession);
    const showDrivePickerModal = useCallback(
        (options: DrivePickerModalOptions) => showModal({ ...options, session: ++session.current }),
        [showModal]
    );
    return { drivePickerModal, showDrivePickerModal };
};
