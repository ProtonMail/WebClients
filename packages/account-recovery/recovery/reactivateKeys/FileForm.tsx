import { useState } from 'react';

import { c } from 'ttag';

import { reactivateKeysThunk } from '@proton/account/addressKeys/reactivateKeysActions';
import { selectRecoveryFileData } from '@proton/account/recovery/recoveryFile';
import { useNotifications } from '@proton/app-context/useNotifications';
import { useFormErrors } from '@proton/atoms/Form/useFormErrors';
import type { ProcessedKey } from '@proton/components/containers/keys/importKeys/useProcessKey';
import useErrorHandler from '@proton/components/hooks/useErrorHandler';
import { useDispatch, useSelector } from '@proton/redux-shared-store/sharedProvider';
import { requiredValidator } from '@proton/shared/lib/helpers/formValidators';
import type { KeyReactivationRequestStateData } from '@proton/shared/lib/keys/reactivation/interface';
import isTruthy from '@proton/utils/isTruthy';

import { useRecoveryEventTelemetry } from '../recoverySettingsTelemetry';
import { FileContent } from './FileContent';
import type { ReactivateKeysContentProps } from './interface';
import { getKeyReactivationNotification } from './reactivateHelper';

export const FileFormId = 'file-form';

export const FileForm = ({
    keyReactivationStates,
    entryPoint = 'other',
    loading,
    onLoading,
    onClose,
}: ReactivateKeysContentProps) => {
    const { sendFileRecoverySucceeded } = useRecoveryEventTelemetry();
    const { validator, onFormSubmit } = useFormErrors();
    const [uploadedFileKeys, setUploadedFileKeys] = useState<ProcessedKey[]>([]);
    const { createNotification } = useNotifications();
    const dispatch = useDispatch();
    const handleError = useErrorHandler();

    const handleSubmit = async () => {
        try {
            onLoading(true);

            const mapToUploadedPrivateKey = ({ id, Key, fingerprint }: KeyReactivationRequestStateData) => {
                const uploadedPrivateKey = uploadedFileKeys.find((decryptedBackupKey) => {
                    return fingerprint === decryptedBackupKey.armoredKeyWithInfo.fingerprint;
                })?.privateKey;
                if (!uploadedPrivateKey) {
                    return;
                }
                return {
                    id,
                    Key,
                    privateKey: uploadedPrivateKey,
                };
            };

            const records = keyReactivationStates
                .map((keyReactivationRecordState) => {
                    const uploadedKeysToReactivate = keyReactivationRecordState.keysToReactivate
                        .map(mapToUploadedPrivateKey)
                        .filter(isTruthy);

                    if (!uploadedKeysToReactivate.length) {
                        return;
                    }

                    return {
                        ...keyReactivationRecordState,
                        keysToReactivate: uploadedKeysToReactivate,
                    };
                })
                .filter(isTruthy);

            const result = await dispatch(reactivateKeysThunk({ keyReactivationRecords: records }));
            createNotification(getKeyReactivationNotification(result));
            if (result.details.some(({ type }) => type === 'success')) {
                sendFileRecoverySucceeded(entryPoint);
            }

            onClose?.();
        } catch (error) {
            handleError(error);
        } finally {
            onLoading(false);
        }
    };

    const { recoverySecrets, canRevokeRecoveryFiles } = useSelector(selectRecoveryFileData);

    const fileDescription = canRevokeRecoveryFiles
        ? c('Info').t`This is a recovery file or encryption key you may have previously saved.`
        : c('Info').t`This is an encryption key you may have previously saved.`;

    return (
        <form
            id={FileFormId}
            onSubmit={(event) => {
                event.preventDefault();
                if (!onFormSubmit()) {
                    return;
                }
                void handleSubmit();
            }}
        >
            <div className="mb-4">{fileDescription}</div>
            <FileContent
                recoverySecrets={recoverySecrets}
                uploadedKeys={uploadedFileKeys}
                setUploadedKeys={setUploadedFileKeys}
                disabled={loading}
                error={validator([
                    requiredValidator(uploadedFileKeys.map((key) => key.armoredKeyWithInfo.fingerprint).join()),
                ])}
            />
        </form>
    );
};
