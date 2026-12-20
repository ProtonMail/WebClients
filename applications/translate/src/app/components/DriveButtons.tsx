import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { Tooltip } from '@proton/atoms/Tooltip/Tooltip';
import useLoading from '@proton/hooks/useLoading';
import { IcBrandProtonDrive } from '@proton/icons/icons/IcBrandProtonDrive';
import { DRIVE_APP_NAME } from '@proton/shared/lib/constants';

import type { DriveFileRequest } from '../drive/TranslateDriveProvider';
import { useTranslateDrive } from '../drive/TranslateDriveProvider';

export const ChooseFromDriveButton = (request: DriveFileRequest) => {
    const drive = useTranslateDrive();
    if (!drive) {
        return null;
    }
    return (
        <Button shape="outline" size="large" onClick={() => drive.chooseFile(request)}>
            <IcBrandProtonDrive className="mr-2" />
            {c('Action').t`Choose from ${DRIVE_APP_NAME}`}
        </Button>
    );
};

interface SaveProps {
    file: Blob;
    name: string;
    size?: 'small' | 'medium';
    onSaved?: () => void;
}

export const SaveToDriveButton = ({ file, name, size = 'small', onSaved }: SaveProps) => {
    const drive = useTranslateDrive();
    const [isSaving, withSaving] = useLoading();
    if (!drive) {
        return null;
    }
    const label = c('Action').t`Save to ${DRIVE_APP_NAME}`;
    return (
        <Tooltip originalPlacement="bottom" title={label}>
            <Button
                icon
                size={size}
                className="shrink-0"
                loading={isSaving}
                onClick={() => {
                    void withSaving(drive.saveFile(file, name).then(onSaved));
                }}
                aria-label={label}
            >
                <IcBrandProtonDrive />
            </Button>
        </Tooltip>
    );
};
