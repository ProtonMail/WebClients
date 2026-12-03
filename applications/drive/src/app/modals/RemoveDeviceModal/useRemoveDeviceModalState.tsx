import { useEffect, useState } from 'react';

import { c } from 'ttag';

import { useNotifications } from '@proton/app-context/useNotifications';
import type { ModalStateProps } from '@proton/components/components/modalTwo/useModalState';
import useFormErrors from '@proton/components/components/v2/useFormErrors';
import { handleSdkError } from '@proton/drive/legacy/errorHandling';
import { BusDriverEventName, getBusDriver } from '@proton/drive/modules/busDriver';
import { getDeviceName } from '@proton/drive/modules/nodes';
import type { ProtonDriveClient } from '@proton/drive/sdk';
import { ValidationError, getDrive } from '@proton/drive/sdk';
import useLoading from '@proton/hooks/useLoading';
import { requiredValidator } from '@proton/shared/lib/helpers/formValidators';

import { getDeviceByUid } from '../../utils/sdk/getDeviceByUid';

// The modal shows the name as HTML, which collapses ordinary whitespace and does not display
// invisible format characters (zero-width, direction marks, word joiner, soft hyphen...), and a
// non-breaking space only looks like a space. So compare the names after normalizing: same
// Unicode form, no format characters (Unicode category Cf), single spaces. Other invisible
// characters (variation selectors, Hangul filler, braille blank...) are not removed, so a name
// containing them must still be typed with them.
const INVISIBLE_FORMAT_CHARACTERS = /\p{Cf}/gu;

const normalizeDeviceName = (name: string) =>
    name.normalize('NFC').replace(INVISIBLE_FORMAT_CHARACTERS, '').replace(/\s+/g, ' ').trim();

const deviceNameValidator = (value: string, deviceName: string) => {
    const mismatch = c('Error').t`Device name does not match`;
    // No name known yet (lookup loading, failed or not found): nothing can match.
    if (deviceName === '') {
        return mismatch;
    }
    const normalizedDeviceName = normalizeDeviceName(deviceName);
    // A stored name made only of invisible characters normalizes to '': compare it exactly,
    // otherwise any such typed text would match.
    if (normalizedDeviceName === '') {
        return value === deviceName ? '' : mismatch;
    }
    return normalizeDeviceName(value) !== normalizedDeviceName ? mismatch : '';
};

type UseRemoveDeviceInnerProps = {
    deviceUid: string;
    drive?: ProtonDriveClient;
    onClose?: () => void;
};
export type UseRemoveDeviceModalProps = ModalStateProps & UseRemoveDeviceInnerProps;

export const useRemoveDeviceModalState = ({
    deviceUid,
    drive = getDrive(),
    onClose,
    ...modalProps
}: UseRemoveDeviceModalProps) => {
    const { createNotification } = useNotifications();
    const [submitting, withSubmitting] = useLoading();
    const [deviceName, setDeviceName] = useState<string>('');
    const { validator, onFormSubmit } = useFormErrors();
    const [model, setModel] = useState(() => {
        return {
            name: '',
        };
    });

    const { open } = modalProps;

    useEffect(() => {
        // The modal stays mounted while it fades out after closing, so a closed modal must not
        // start a lookup, and closing cancels the one in flight (no late toast).
        if (!open) {
            return;
        }
        let cancelled = false;

        const getDeviceFromUid = async () => {
            const cannotRetrieveText = c('Error').t`Can't retrieve device name`;
            try {
                const device = await getDeviceByUid(deviceUid);
                if (cancelled) {
                    return;
                }
                if (!device) {
                    // Removal stays disabled without a name, so tell the user why. A
                    // ValidationError is expected (stale row), so it is not sent to Sentry.
                    throw new ValidationError(cannotRetrieveText);
                }
                setDeviceName(getDeviceName(device));
            } catch (e) {
                if (!cancelled) {
                    handleSdkError(e, { showNotification: true, fallbackMessage: cannotRetrieveText });
                }
            }
        };

        void getDeviceFromUid();

        return () => {
            cancelled = true;
        };
    }, [deviceUid, open]);

    const handleSubmit = async () => {
        if (!onFormSubmit()) {
            return;
        }
        const successNotificationText = c('Notification').t`Device removed`;
        const unhandledErrorNotificationText = c('Notification').t`Failed to remove device`;
        await getBusDriver().emit(
            {
                type: BusDriverEventName.REMOVED_DEVICES,
                deviceUids: [deviceUid],
            },
            drive
        );
        await drive
            .deleteDevice(deviceUid)
            .then(async () => {
                createNotification({ text: successNotificationText });
            })
            .catch((e) => {
                handleSdkError(e, { fallbackMessage: unhandledErrorNotificationText, extra: { deviceUid } });
            });

        onClose?.();
    };

    const deviceNameValidation = validator([
        requiredValidator(model.name),
        deviceNameValidator(model.name, deviceName),
    ]);

    return {
        model,
        setModel,
        submitting,
        handleSubmit: () => withSubmitting(handleSubmit()),
        deviceNameValidation,
        deviceName,
        onClose,
        ...modalProps,
    };
};

export type UseRemoveDeviceModalState = ReturnType<typeof useRemoveDeviceModalState>;
