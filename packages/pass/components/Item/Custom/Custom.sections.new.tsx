import type { FC } from 'react';
import { useSelector } from 'react-redux';

import { Form, FormikProvider, useFormik } from 'formik';
import type { FormikHelpers } from 'formik/dist/types';
import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { ModalContent } from '@proton/atoms/Modal/ModalContent';
import { ModalFooter } from '@proton/atoms/Modal/ModalFooter';
import { ModalHeader } from '@proton/atoms/Modal/ModalHeader';
import { useModalState } from '@proton/atoms/Modal/useModalState';
import { IcPlus } from '@proton/icons/icons/IcPlus';

import type { UpsellRef } from '../../../constants';
import { validateCustomSectionName } from '../../../lib/validation/custom-item';
import { selectPassPlan } from '../../../store/selectors/user';
import { UserPassPlan } from '../../../types/api/plan';
import type { ItemSectionFormValues } from '../../../types/forms/item';
import { Field } from '../../Form/Field/Field';
import { FieldsetCluster } from '../../Form/Field/Layout/FieldsetCluster';
import { TextField } from '../../Form/Field/TextField';
import { PassModal } from '../../Layout/Modal/PassModal';
import { useUpselling } from '../../Upsell/UpsellingProvider';

const FORM_ID = 'new-section-modal';
/** : UpsellRef.IDENTITY_CUSTOM_FIELDS */

type Props = { onAdd: (value: string) => void; upsellRef: UpsellRef };

export const CustomNewSection: FC<Props> = ({ onAdd, upsellRef }) => {
    const [{ open, onClose }, setModal] = useModalState();
    const isFreePlan = useSelector(selectPassPlan) === UserPassPlan.FREE;
    const upsell = useUpselling();

    const closeModal = (resetForm: FormikHelpers<ItemSectionFormValues>['resetForm']) => {
        resetForm();
        onClose();
    };

    const form = useFormik<ItemSectionFormValues>({
        initialValues: { sectionName: '' },
        onSubmit: ({ sectionName }, { resetForm }) => {
            onAdd(sectionName);
            closeModal(resetForm);
        },
        validate: validateCustomSectionName,
        validateOnBlur: true,
    });

    return (
        <>
            <Button
                className="rounded-full w-full mb-1"
                color="weak"
                shape="solid"
                onClick={() => (isFreePlan ? upsell({ type: 'pass-plus', upsellRef }) : setModal(true))}
            >
                <div className="flex items-center justify-center">
                    <IcPlus />
                    <div className="ml-2 text-semibold">{c('Label').t`Add section`}</div>
                </div>
            </Button>
            <PassModal size="small" open={open} enableCloseWhenClickOutside onClose={() => closeModal(form.resetForm)}>
                <ModalHeader title={c('Action').t`Custom section`} />
                <FormikProvider value={form}>
                    <Form id={FORM_ID}>
                        <ModalContent>
                            <FieldsetCluster>
                                <Field
                                    component={TextField}
                                    label={c('Action').t`Section name`}
                                    error={form.errors.sectionName}
                                    name="sectionName"
                                    type="text"
                                    autoFocus
                                    unstyled
                                />
                            </FieldsetCluster>
                        </ModalContent>
                    </Form>
                </FormikProvider>
                <ModalFooter>
                    <Button
                        className="rounded-full w-full"
                        form={FORM_ID}
                        disabled={!form.isValid}
                        color="weak"
                        shape="solid"
                        pill
                        type="submit"
                    >
                        <span className="text-ellipsis">{c('Action').t`Add section`}</span>
                    </Button>
                </ModalFooter>
            </PassModal>
        </>
    );
};
