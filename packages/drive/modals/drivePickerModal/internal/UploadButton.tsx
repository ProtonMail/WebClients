import { useRef } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { IcArrowUpLine } from '@proton/icons/icons/IcArrowUpLine';
import { IcCheckmark } from '@proton/icons/icons/IcCheckmark';

import { UploadBlockedReason } from './types';

const getBlockedTitle = (reason: UploadBlockedReason) => {
    switch (reason) {
        case UploadBlockedReason.Unavailable:
            return c('Info').t`Could not check folder permissions`;
        case UploadBlockedReason.NotAFolder:
            return c('Info').t`Open a folder to upload into it`;
        case UploadBlockedReason.DeviceRoot:
            return c('Info').t`Open a folder of this device to upload into it`;
        case UploadBlockedReason.ReadOnly:
            return c('Info').t`You can't upload into this folder`;
        case UploadBlockedReason.Checking:
            return c('Info').t`Checking if you can upload into this folder`;
    }
};

type Props = {
    /** Like the picker's `accept`: the file dialog offers the same files. */
    accept: string[] | undefined;
    /** Like the picker's `multiple`: with `false`, the file dialog lets the user choose one file. */
    multiple: boolean;
    /** Set when the open folder can't take uploads: the button is off, and its tooltip says why. */
    blockedReason: UploadBlockedReason | undefined;
    uploadingCount: number;
    /** Percent of the bytes uploaded so far, over the files being uploaded. */
    progress: number;
    /** An upload just ended: "Uploaded" for a moment. */
    isDone: boolean;
    onUpload: (files: FileList | null) => void;
    /** Phone: an icon button in the toolbar, without label. */
    isPhone?: boolean;
};

/** Uploads files into the open folder, through a hidden file input. While uploading, the button fills up. */
export const UploadButton = ({
    accept,
    multiple,
    blockedReason,
    uploadingCount,
    progress,
    isDone,
    onUpload,
    isPhone = false,
}: Props) => {
    const inputRef = useRef<HTMLInputElement>(null);
    const isUploading = uploadingCount > 0;
    const isJustDone = isDone && !isUploading;
    let label = c('Action').t`Upload`;
    if (isUploading) {
        label = c('Info').t`Uploading ${progress}%`;
    } else if (isJustDone) {
        label = c('Info').t`Uploaded`;
    }
    const title = blockedReason ? getBlockedTitle(blockedReason) : label;

    return (
        <>
            <input
                ref={inputRef}
                type="file"
                multiple={multiple}
                hidden
                data-testid="file-picker-upload-input"
                accept={accept?.join(',')}
                onChange={(event) => {
                    onUpload(event.currentTarget.files);
                    // The same file can be picked again.
                    event.currentTarget.value = '';
                }}
            />
            {/* Screen readers hear the upload end, as sighted users see the checkmark. */}
            <span className="sr-only" aria-live="polite">
                {isJustDone ? label : ''}
            </span>
            <Button
                icon={isPhone}
                color="weak"
                shape="solid"
                size={isPhone ? 'small' : undefined}
                disabled={Boolean(blockedReason)}
                title={title}
                aria-busy={isUploading || undefined}
                // Flex on the button, and on an inner block `flex` span for the gap and centring: the Button's own classes
                // don't space or centre its children. Never `inline-flex` there, it sits on the text baseline and makes
                // the button taller than its neighbours.
                className="relative overflow-hidden inline-flex flex-nowrap items-center justify-center"
                onClick={() => inputRef.current?.click()}
            >
                {isUploading && (
                    <span
                        aria-hidden="true"
                        className="absolute top-0 left-0 h-full w-custom bg-primary opacity-30 transition-all"
                        style={{ '--w-custom': `${progress}%` }}
                    />
                )}
                <span className="relative flex flex-nowrap items-center gap-2">
                    {/* The fill alone shows the progress, like the Figma: no loader on top of it. */}
                    {isJustDone ? (
                        <IcCheckmark className="shrink-0 color-success" alt={label} />
                    ) : (
                        <IcArrowUpLine className="shrink-0" alt={label} />
                    )}
                    {!isPhone && label}
                </span>
            </Button>
        </>
    );
};
