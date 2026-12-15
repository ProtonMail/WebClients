import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { IcCross } from '@proton/icons/icons/IcCross';
import clsx from '@proton/utils/clsx';

import { FilePickerItemIcon } from './FilePickerItemIcon';
import { formatSize } from './labels';
import type { PickedFile } from './types';

type Props = {
    files: (PickedFile & { revisionUid?: string })[];
    onRemove: (uid: string) => void;
    /** Phone: bigger text and 44px round remove buttons. */
    isPhone?: boolean;
};

/** The picked files, each with a remove button. Only the remove button is interactive. */
export const SelectedFilesList = ({ files, onRemove, isPhone = false }: Props) => (
    <ul className="unstyled m-0">
        {files.map((file) => (
            <li
                key={file.uid}
                className={clsx('flex flex-nowrap items-center gap-3', isPhone ? 'min-h-custom' : 'py-1.5 pl-4 pr-2')}
                style={isPhone ? { '--min-h-custom': '3.5rem' } : undefined}
            >
                <FilePickerItemIcon
                    mediaType={file.mediaType}
                    revisionUid={file.revisionUid}
                    size={isPhone ? 5 : 4}
                    className="shrink-0"
                />
                <div className="flex-1 flex flex-column flex-nowrap">
                    <span className={clsx('text-ellipsis', isPhone && 'text-lg')} title={file.name}>
                        {file.name}
                    </span>
                    <span className="text-sm color-weak">{formatSize(file.size)}</span>
                </div>
                <Button
                    icon
                    pill={isPhone}
                    shape={isPhone ? 'solid' : 'ghost'}
                    color="weak"
                    size={isPhone ? 'large' : 'medium'}
                    className="shrink-0"
                    onClick={() => onRemove(file.uid)}
                    title={c('Action').t`Remove ${file.name}`}
                >
                    <IcCross alt={c('Action').t`Remove ${file.name}`} />
                </Button>
            </li>
        ))}
    </ul>
);
