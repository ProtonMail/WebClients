import { getFileIcon } from '@proton/file-icons/getFileIcon';
import { MimeFolder } from '@proton/file-icons/icons/MimeFolder';
import type { IconSize } from '@proton/icons/types';
import clsx from '@proton/utils/clsx';

import { useThumbnail } from '../../../modules/thumbnails';
import { NodeType } from '../../../sdk';

type Props = {
    type?: NodeType;
    mediaType?: string;
    /** Shows the file's thumbnail once loaded, like the Drive explorer, instead of its type icon. */
    revisionUid?: string;
    size: IconSize;
    className?: string;
};

export const FilePickerItemIcon = ({ type, mediaType, revisionUid, size, className }: Props) => {
    const thumbnailUrl = useThumbnail(type === NodeType.Folder ? undefined : revisionUid)?.sdUrl;
    if (thumbnailUrl) {
        // Icon sizes are in quarters of a rem, so the thumbnail takes the icon's place exactly.
        const side = `${size / 4}rem`;
        return (
            <img
                src={thumbnailUrl}
                alt=""
                draggable={false}
                className={clsx('rounded-sm object-cover w-custom h-custom', className)}
                style={{ '--w-custom': side, '--h-custom': side }}
            />
        );
    }
    const Icon = type === NodeType.Folder ? MimeFolder : getFileIcon(mediaType ?? '');
    return <Icon size={size} className={className} />;
};
