import type { ReactNode, Ref } from 'react';
import { forwardRef, useEffect, useRef } from 'react';

import { c, msgid } from 'ttag';

import { useNotifications } from '@proton/app-context/useNotifications';
import type { ButtonProps } from '@proton/atoms/Button/Button';
import FileInput from '@proton/components/components/input/FileInput';
import useCombinedRefs from '@proton/hooks/useCombinedRefs';
import { KEY_FILE_EXTENSION } from '@proton/shared/lib/constants';
import { readFileAsString } from '@proton/shared/lib/helpers/file';
import type { KeyWithRecoverySecret } from '@proton/shared/lib/interfaces/Key';
import type { ArmoredKeyWithInfo } from '@proton/shared/lib/keys/keyImport';
import { parseKeys } from '@proton/shared/lib/keys/keyImport';
import { parseRecoveryFiles } from '@proton/shared/lib/recoveryFile/recoveryFile';

const RECOVERY_FILE_EXPR = /-----BEGIN PGP MESSAGE-----(?:(?!-----)[\s\S])*-----END PGP MESSAGE-----/g;

const BACKUP_PRIVATE_KEY_EXPR =
    /-----BEGIN PGP PRIVATE KEY BLOCK-----(?:(?!-----)[\s\S])*-----END PGP PRIVATE KEY BLOCK-----/g;

export interface Props {
    recoverySecrets: KeyWithRecoverySecret[];
    onUpload: (keys: ArmoredKeyWithInfo[]) => void;
    autoClick?: boolean;
    multiple?: boolean;
    className?: string;
    children?: ReactNode;
    disabled?: boolean;
    shape?: ButtonProps['shape'];
    color?: ButtonProps['color'];
}

const SelectRecoveryFiles = (
    {
        recoverySecrets,
        onUpload,
        autoClick = false,
        multiple = false,
        className = '',
        children = c('Select files').t`Upload`,
        disabled,
        shape,
        color,
    }: Props,
    ref: Ref<HTMLInputElement>
) => {
    const fileRef = useRef<HTMLInputElement>(null);
    const { createNotification } = useNotifications();

    useEffect(() => {
        if (autoClick) {
            fileRef.current?.click();
        }
    }, [autoClick]);

    const displayRecoveryFileNotifications = (keys: ArmoredKeyWithInfo[], numberOfFilesUploaded: number) => {
        if (numberOfFilesUploaded === 0 || keys.length > 0) {
            return;
        }

        // Without recovery secrets no recovery file can be decrypted, so trying other files won't help.
        if (recoverySecrets.length === 0) {
            createNotification({
                type: 'error',
                text: c('Error')
                    .t`Recovery files can't be used because your account has no active recovery file. Try another recovery method instead.`,
            });
            return;
        }

        createNotification({
            type: 'error',
            text:
                numberOfFilesUploaded === 1
                    ? c('Error')
                          .t`This recovery file doesn't match your account's current recovery data. It may be outdated or belong to a different account. Try another recovery method instead.`
                    : c('Error')
                          .t`These recovery files don't match your account's current recovery data. They may be outdated or belong to a different account. Try another recovery method instead.`,
        });
    };

    const displayUnrecognizedFileNotification = () => {
        createNotification({
            type: 'error',
            text: c('Error')
                .t`The uploaded file is not a recovery file or a private key. Please check the file and try again.`,
        });
    };

    const displayBackupKeyNotifications = (keys: ArmoredKeyWithInfo[], numberOfFilesUploaded: number) => {
        if (numberOfFilesUploaded === 0) {
            return;
        }

        const privateKeys = keys.filter(({ keyIsPrivate }) => keyIsPrivate);
        if (privateKeys.length === 0) {
            createNotification({
                type: 'error',
                text:
                    keys.length === 1
                        ? c('Error').t`Uploaded file is not a valid private key. Please verify and try again.`
                        : c('Error').t`Uploaded files are not valid private keys. Please verify and try again.`,
            });
            return;
        }

        const numberOfNonPrivateKeys = numberOfFilesUploaded - privateKeys.length;
        if (numberOfNonPrivateKeys > 0) {
            createNotification({
                type: 'info',
                text:
                    numberOfNonPrivateKeys === 1
                        ? c('Info').t`Uploaded file is not a valid private key. Please verify and try again.`
                        : // translator: the singular version won't be used, it's the string "Uploaded file is not a valid private key. Please verify and try again." that will be used.
                          c('Info').ngettext(
                              msgid`${numberOfNonPrivateKeys} uploaded file is not a valid private key. Please verify and try again.`,
                              `${numberOfNonPrivateKeys} uploaded files are not valid private keys. Please verify and try again.`,
                              numberOfNonPrivateKeys
                          ),
            });
        }
    };

    return (
        <FileInput
            accept={KEY_FILE_EXTENSION}
            ref={useCombinedRefs(fileRef, ref)}
            className={className}
            multiple={multiple}
            onChange={async ({ target }) => {
                const files = Array.from(target.files as FileList);

                const filesAsStrings = await Promise.all(files.map((file) => readFileAsString(file))).catch(() => []);
                const concatenatedFilesAsString = filesAsStrings.join('\n');

                const recoveryFilesAsStrings = concatenatedFilesAsString.match(RECOVERY_FILE_EXPR) || [];
                const backupKeysAsStrings = concatenatedFilesAsString.match(BACKUP_PRIVATE_KEY_EXPR) || [];

                if (files.length > 0 && recoveryFilesAsStrings.length === 0 && backupKeysAsStrings.length === 0) {
                    displayUnrecognizedFileNotification();
                    return;
                }

                const [recoveryFileKeys, backupKeyFileKeys] = await Promise.all([
                    parseRecoveryFiles(recoveryFilesAsStrings, recoverySecrets),
                    parseKeys(backupKeysAsStrings),
                ]);

                displayRecoveryFileNotifications(recoveryFileKeys, recoveryFilesAsStrings.length);
                displayBackupKeyNotifications(backupKeyFileKeys, backupKeysAsStrings.length);

                const allKeys = [...recoveryFileKeys, ...backupKeyFileKeys];

                if (allKeys.length === 0) {
                    return;
                }

                onUpload(allKeys);
            }}
            disabled={disabled}
            shape={shape}
            color={color}
        >
            {children}
        </FileInput>
    );
};

export default forwardRef<HTMLInputElement, Props>(SelectRecoveryFiles);
