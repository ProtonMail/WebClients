import { useCallback } from 'react';

import { useModalTwoStatic } from '@proton/components/components/modalTwo/useModalTwo';

import { withHoc } from '../../../internal/withHoc';
import { FilePickerModalView, type FilePickerViewProps } from './FilePickerModalView';
import type { FilePickerModalOptions } from './types';
import { type UseFilePickerModalStateProps, useFilePickerModalState } from './useFilePickerModalState';

const FilePickerModalWithConfirm = (props: FilePickerViewProps) => (
    <>
        <FilePickerModalView {...props} />
        {props.confirmModal}
    </>
);

const FilePickerModal = withHoc<UseFilePickerModalStateProps, FilePickerViewProps>(
    useFilePickerModalState,
    FilePickerModalWithConfirm
);

/**
 * The shared Drive file picker: browse My files, Shared with me and Computers, and pick files.
 *
 * Render `filePickerModal` once, then call `showFilePickerModal` with the options.
 * TODO: move and copy modes, which reuse this modal to pick a destination folder.
 */
export const useFilePickerModal = () => {
    const [filePickerModal, showModal] = useModalTwoStatic(FilePickerModal);

    const showFilePickerModal = useCallback(
        (options: FilePickerModalOptions) => {
            showModal(options);
        },
        [showModal]
    );

    return { filePickerModal, showFilePickerModal };
};
