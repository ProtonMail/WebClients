import type { FC } from 'react';

import { Form, FormikProvider, useFormik } from 'formik';
import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { Modal } from '@proton/atoms/Modal/Modal';
import { ModalContent } from '@proton/atoms/Modal/ModalContent';
import { ModalFooter } from '@proton/atoms/Modal/ModalFooter';
import { ModalHeader } from '@proton/atoms/Modal/ModalHeader';

import type { Item } from '../../../lib/db/entities/items';
import type { EntryDTO } from '../../../lib/entries/items';
import { getAlgorithmFromUri, getDigitsFromUri } from '../../../lib/entries/items';
import { validateItemForm } from '../../../lib/entries/validation';
import { editEntry } from '../../../store/entries';
import { useAppDispatch } from '../../../store/utils';
import { ItemForm } from './ItemForm';

const FORM_ID = 'edit-entry-form';

type Props = { item: Item; onClose: () => void };

export const ItemEdit: FC<Props> = ({ item, onClose }) => {
    const dispatch = useAppDispatch();

    const form = useFormik<EntryDTO>({
        initialValues: {
            name: item.name,
            type: item.entryType,
            issuer: item.issuer,
            secret: item.secret,
            period: item.period,
            digits: getDigitsFromUri(item.uri) ?? 6,
            algorithm: getAlgorithmFromUri(item.uri) ?? 'SHA1',
            note: item.note,
        },
        onSubmit: async (values) => {
            void dispatch(editEntry({ ...values, id: item.id }));
            onClose();
        },
        validate: validateItemForm,
        validateOnChange: true,
    });

    return (
        <Modal open onClose={onClose} onBackdropClick={onClose}>
            <ModalHeader title={c('authenticator-2025:Title').t`Edit code`} />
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
