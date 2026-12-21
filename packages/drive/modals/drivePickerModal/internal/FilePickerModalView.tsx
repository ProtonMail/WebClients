import useActiveBreakpoint from '@proton/components/hooks/useActiveBreakpoint';

import { FilePickerDesktopView } from './FilePickerDesktopView';
import { FilePickerPhoneView } from './FilePickerPhoneView';
import type { FilePickerModalState } from './useFilePickerModalState';

import './FilePickerModal.scss';

export type FilePickerViewProps = FilePickerModalState;

export const FilePickerModalView = (props: FilePickerViewProps) => {
    const { viewportWidth } = useActiveBreakpoint();
    return viewportWidth['<=small'] ? <FilePickerPhoneView {...props} /> : <FilePickerDesktopView {...props} />;
};
