import { c } from 'ttag';

import ToolbarButton from '@proton/components/components/toolbar/ToolbarButton';
import { IcEye } from '@proton/icons/icons/IcEye';
import { useFlag } from '@proton/unleash/useFlag';

import { hasFoldersSelected, isMultiSelect } from '../../../legacy/components/sections/ToolbarButtons/utils';
import { ContextMenuButton } from '../../../statelessComponents/ContextMenu';
import { isDrivePreviewAvailable } from '../../../utils/isPreviewOrFallbackAvailable';
import type { ActionButtonProps } from '../../buttons/types';

type Item = {
    uid: string;
    isFile: boolean;
    mimeType: string;
    name: string;
    rootShareId: string;
    linkId: string;
    size?: number;
};

type Props = Omit<ActionButtonProps, 'onClick'> & {
    selectedItems: Item[];
    onClick: () => void;
};

export const PreviewButton = ({ selectedItems, type, close, onClick }: Props) => {
    const enableStreamPlayer = useFlag('DriveWebVideoStreaming');
    const item = selectedItems[0];

    const disabled =
        isMultiSelect(selectedItems) ||
        hasFoldersSelected(selectedItems) ||
        !item ||
        !isDrivePreviewAvailable(item.mimeType, item.size, item.name, enableStreamPlayer);
    if (disabled) {
        return null;
    }

    const title = c('Action').t`Preview`;

    if (type === 'toolbar') {
        return (
            <ToolbarButton title={title} icon={<IcEye alt={title} />} onClick={onClick} data-testid="toolbar-preview" />
        );
    }

    if (type === 'context') {
        return (
            <ContextMenuButton
                name={title}
                icon={<IcEye />}
                testId="context-menu-preview"
                action={onClick}
                close={() => close?.()}
            />
        );
    }
};
