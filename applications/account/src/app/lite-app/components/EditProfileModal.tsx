import type { FormEvent } from 'react';
import { useState } from 'react';

import { c } from 'ttag';

import { updateAddressThunk } from '@proton/account/addresses/updateAddress';
import { Button } from '@proton/atoms/Button/Button';
import { Form } from '@proton/atoms/Form/Form';
import { useFormErrors } from '@proton/atoms/Form/useFormErrors';
import { InputField } from '@proton/atoms/InputField/InputField';
import { Modal } from '@proton/atoms/Modal/Modal';
import type { ModalProps } from '@proton/atoms/Modal/Modal';
import { ModalContent } from '@proton/atoms/Modal/ModalContent';
import { ModalFooter } from '@proton/atoms/Modal/ModalFooter';
import { ModalHeader } from '@proton/atoms/Modal/ModalHeader';
import type { SimpleEditorActions } from '@proton/components/containers/editor/SimpleEditorContext';
import useErrorHandler from '@proton/components/hooks/useErrorHandler';
import useLoading from '@proton/hooks/useLoading';
import SimpleEditor from '@proton/mail-composer/components/editor/SimpleEditor';
import { useMailSettings } from '@proton/mail/store/mailSettings/hooks';
import { useDispatch } from '@proton/redux-shared-store/sharedProvider';
import type { Address } from '@proton/shared/lib/interfaces/Address';

interface Props extends ModalProps {
    address: Address;
}

const EditProfileModal = ({ address, ...rest }: Props) => {
    const dispatch = useDispatch();
    const [mailSettings] = useMailSettings();
    const [displayName, setDisplayName] = useState(address.DisplayName);
    const [signature, setSignature] = useState(address.Signature);
    const [submitting, withLoading] = useLoading();
    const { onFormSubmit } = useFormErrors();
    const handleError = useErrorHandler();

    const handleSubmit = async () => {
        try {
            await dispatch(updateAddressThunk({ address, displayName, signature }));
            rest.onClose?.();
        } catch (e) {
            handleError(e);
        }
    };
    const handleClose = submitting ? undefined : rest.onClose;
    const handleReady = (actions: SimpleEditorActions) => {
        actions.setContent(signature);
    };

    return (
        <Modal
            as={Form}
            {...rest}
            onClose={handleClose}
            onSubmit={(event: FormEvent) => {
                event.preventDefault();
                event.stopPropagation();
                if (!onFormSubmit()) {
                    return;
                }
                void withLoading(handleSubmit());
            }}
        >
            <ModalHeader title={c('Title').t`Edit profile`} />
            <ModalContent>
                <InputField
                    id="displayName"
                    autoFocus
                    value={displayName}
                    placeholder={c('Placeholder').t`Choose display name`}
                    maxLength={255}
                    onValue={setDisplayName}
                    label={c('Label').t`New display name`}
                />
                <label className="field-two-label-container flex justify-space-between flex-nowrap items-end gap-2">{c(
                    'Label'
                ).t`Signature`}</label>
                <SimpleEditor onReady={handleReady} onChange={setSignature} mailSettings={mailSettings} />
            </ModalContent>
            <ModalFooter>
                <Button onClick={handleClose} disabled={submitting}>
                    {c('Action').t`Cancel`}
                </Button>
                <Button type="submit" loading={submitting} color="norm">
                    {c('Action').t`Save`}
                </Button>
            </ModalFooter>
        </Modal>
    );
};

export default EditProfileModal;
