import type { FC } from 'react';

import { Form, FormikProvider, useFormik } from 'formik';
import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { Modal } from '@proton/atoms/Modal/Modal';
import { ModalContent } from '@proton/atoms/Modal/ModalContent';
import { ModalFooter } from '@proton/atoms/Modal/ModalFooter';
import { ModalHeader } from '@proton/atoms/Modal/ModalHeader';

import type { EntryDTO } from '../../../lib/entries/items';
import { validateItemForm } from '../../../lib/entries/validation';
import { addEntry } from '../../../store/entries';
import { useAppDispatch } from '../../../store/utils';
import { ItemForm } from './ItemForm';

const FORM_ID = 'add-entry-form';

export const ItemAdd: FC<{ onClose: () => void }> = ({ onClose }) => {
    const dispatch = useAppDispatch();

    const form = useFormik<EntryDTO>({
        initialValues: {
            name: '',
            type: 'Totp',
            issuer: '',
            secret: '',
            period: 30,
            digits: 6,
            algorithm: 'SHA1',
            note: '',
        },
        onSubmit: async (values) => {
            void dispatch(addEntry(values));
            onClose();
        },
        validate: validateItemForm,
        validateOnChange: true,
    });

    return (
        <Modal open onClose={onClose} onBackdropClick={onClose}>
            <ModalHeader title={c('authenticator-2025:Title').t`New code`} />
            <ModalContent>
                <FormikProvider value={form}>
                    <Form id={FORM_ID} className="flex flex-col">
                        <ItemForm form={form} />
                    </Form>
                </FormikProvider>
            </ModalContent>
            <ModalFooter>
                <div className="flex w-full justify-end">
                    <Button className="ml-auto cta-button" type="submit" color="norm" form={FORM_ID} pill>{c(
                        'authenticator-2025:Action'
                    ).t`Save code`}</Button>
                </div>
            </ModalFooter>
        </Modal>
    );
};
