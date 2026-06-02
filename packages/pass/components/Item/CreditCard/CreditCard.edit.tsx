import type { FC } from 'react';

import { Form, FormikProvider, useFormik } from 'formik';
import { c } from 'ttag';

import { IcCalendarToday } from '@proton/icons/icons/IcCalendarToday';
import { IcCreditCard } from '@proton/icons/icons/IcCreditCard';
import { IcGrid3 } from '@proton/icons/icons/IcGrid3';
import { IcNote } from '@proton/icons/icons/IcNote';
import { IcUser } from '@proton/icons/icons/IcUser';

import { MAX_ITEM_NAME_LENGTH, MAX_ITEM_NOTE_LENGTH } from '../../../constants';
import { useDeobfuscatedItem } from '../../../hooks/useDeobfuscatedItem';
import { useItemDraft } from '../../../hooks/useItemDraft';
import { fileAttachmentBuilder } from '../../../lib/file-attachments/helpers';
import { obfuscateExtraFields } from '../../../lib/items/item.obfuscation';
import { bindOTPSanitizer, sanitizeExtraField } from '../../../lib/items/item.utils';
import { validateCreditCardForm } from '../../../lib/validation/credit-card';
import { PassFeature } from '../../../types/api/features';
import type { CreditCardItemFormValues } from '../../../types/forms/item';
import { obfuscate } from '../../../utils/obfuscate/xor';
import { formatExpirationDateMMYY } from '../../../utils/time/expiration-date';
import { FeatureFlag } from '../../Core/WithFeatureFlag';
import { FileAttachmentsFieldEdit } from '../../FileAttachments/FileAttachmentsFieldEdit';
import { ExtraFieldGroup } from '../../Form/Field/ExtraFieldGroup/ExtraFieldGroup';
import { Field } from '../../Form/Field/Field';
import { FieldsetCluster } from '../../Form/Field/Layout/FieldsetCluster';
import { MaskedTextField } from '../../Form/Field/MaskedTextField';
import { TextField } from '../../Form/Field/TextField';
import { TextAreaField } from '../../Form/Field/TextareaField';
import { TitleField } from '../../Form/Field/TitleField';
import { cardNumberHiddenValue, cardNumberMask, expDateMask } from '../../Form/Field/masks/credit-card';
import { ItemEditPanel } from '../../Layout/Panel/ItemEditPanel';
import type { ItemEditViewProps } from '../../Views/types';
import { getCreditCardType } from './CreditCard.utils';

const FORM_ID = 'edit-creditCard';

export const CreditCardEdit: FC<ItemEditViewProps<'creditCard'>> = ({ share, revision, onSubmit, onCancel }) => {
    const { shareId } = share;
    const { data: item, itemId, revision: lastRevision, folderId } = revision;

    const { metadata, content, extraFields, ...uneditable } = useDeobfuscatedItem(item);

    const form = useFormik<CreditCardItemFormValues>({
        initialValues: {
            ...content,
            expirationDate: formatExpirationDateMMYY(content.expirationDate),
            name: metadata.name,
            note: metadata.note,
            files: fileAttachmentBuilder(),
            shareId,
            folderId,
            extraFields,
        },
        onSubmit: async ({ name, note, files, extraFields, ...creditCardValues }) => {
            const sanitizeOTP = bindOTPSanitizer(name);
            onSubmit({
                ...uneditable,
                files,
                content: {
                    ...creditCardValues,
                    cardType: await getCreditCardType(creditCardValues.number),
                    expirationDate: creditCardValues.expirationDate,
                    number: obfuscate(creditCardValues.number),
                    pin: obfuscate(creditCardValues.pin),
                    verificationNumber: obfuscate(creditCardValues.verificationNumber),
                },
                extraFields: obfuscateExtraFields(extraFields.map(sanitizeExtraField(sanitizeOTP))),
                itemId,
                lastRevision,
                metadata: { ...metadata, name, note: obfuscate(note) },
                shareId,
            });
        },
        validate: validateCreditCardForm,
        validateOnChange: true,
        validateOnMount: true,
    });

    useItemDraft<CreditCardItemFormValues>(form, {
        mode: 'edit',
        itemId,
        revision: lastRevision,
        shareId: form.values.shareId,
    });

    return (
        <ItemEditPanel
            type="creditCard"
            formId={FORM_ID}
            valid={form.isValid && form.dirty && !form.status?.isBusy}
            discardable={!form.dirty}
            handleCancelClick={onCancel}
        >
            {() => (
                <FormikProvider value={form}>
                    <Form id={FORM_ID}>
                        <FieldsetCluster>
                            <Field
                                lengthLimiters
                                name="name"
                                label={c('Label').t`Title`}
                                component={TitleField}
                                maxLength={MAX_ITEM_NAME_LENGTH}
                            />
                        </FieldsetCluster>

                        <FieldsetCluster>
                            <Field
                                name="cardholderName"
                                component={TextField}
                                icon={IcUser}
                                label={c('Label').t`Name on card`}
                                placeholder={c('Placeholder').t`Full Name`}
                            />
                            <Field
                                hidden
                                name="number"
                                component={MaskedTextField}
                                hiddenValue={cardNumberHiddenValue(form.values.number)}
                                icon={IcCreditCard}
                                label={c('Label').t`Card number`}
                                mask={cardNumberMask(form.values.number)}
                                placeholder="1234 1234 1234 1234"
                            />
                            <Field
                                name="expirationDate"
                                component={MaskedTextField}
                                icon={IcCalendarToday}
                                label={c('Label').t`Expiration date`}
                                mask={expDateMask}
                                placeholder={c('Placeholder').t`MM/YY`}
                            />
                            <Field
                                hidden
                                name="verificationNumber"
                                component={MaskedTextField}
                                hiddenValue="••••"
                                icon={IcCreditCard}
                                label={c('Label').t`Security code`}
                                mask={{ mask: '0000' }}
                                placeholder="123"
                            />
                            <Field
                                hidden
                                name="pin"
                                component={MaskedTextField}
                                hiddenValue="••••"
                                icon={IcGrid3}
                                label={c('Label').t`PIN`}
                                mask={{ mask: '000000000000' }}
                                placeholder="1234"
                            />
                        </FieldsetCluster>

                        <FieldsetCluster>
                            <Field
                                name="note"
                                label={c('Label').t`Note`}
                                placeholder={c('Placeholder').t`Add note`}
                                component={TextAreaField}
                                icon={IcNote}
                                maxLength={MAX_ITEM_NOTE_LENGTH}
                            />
                        </FieldsetCluster>

                        <FieldsetCluster>
                            <Field
                                name="files"
                                component={FileAttachmentsFieldEdit}
                                shareId={shareId}
                                itemId={itemId}
                                revision={lastRevision}
                            />
                        </FieldsetCluster>

                        <FeatureFlag feature={PassFeature.PassCustomTypeV1}>
                            <ExtraFieldGroup form={form} />
                        </FeatureFlag>
                    </Form>
                </FormikProvider>
            )}
        </ItemEditPanel>
    );
};
