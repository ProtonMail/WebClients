import { type FC, useRef, useState } from 'react';
import { useSelector } from 'react-redux';

import { Form, FormikProvider, useFormik } from 'formik';
import { c } from 'ttag';

import Option from '@proton/components/components/option/Option';
import { IcAlias } from '@proton/icons/icons/IcAlias';
import { IcArrowUpAndRightBig } from '@proton/icons/icons/IcArrowUpAndRightBig';
import { IcCardIdentity } from '@proton/icons/icons/IcCardIdentity';
import { IcExclamationCircle } from '@proton/icons/icons/IcExclamationCircle';
import { IcNote } from '@proton/icons/icons/IcNote';

import { MAX_ITEM_NAME_LENGTH, MAX_ITEM_NOTE_LENGTH } from '../../../constants';
import { useAliasDetails } from '../../../hooks/useAliasDetails';
import { useAliasOptions } from '../../../hooks/useAliasOptions';
import { useDeobfuscatedValue } from '../../../hooks/useDeobfuscatedValue';
import { useItemDraft } from '../../../hooks/useItemDraft';
import { fileAttachmentBuilder } from '../../../lib/file-attachments/helpers';
import { deobfuscateExtraFields, obfuscateExtraFields } from '../../../lib/items/item.obfuscation';
import { bindOTPSanitizer, formatDisplayNameWithEmail, sanitizeExtraField } from '../../../lib/items/item.utils';
import { createEditAliasFormValidator } from '../../../lib/validation/alias';
import { selectAliasDetails } from '../../../store/selectors/alias';
import { PassFeature } from '../../../types/api/features';
import type { AliasMailbox } from '../../../types/data/alias';
import type { EditAliasFormValues } from '../../../types/forms/item';
import type { MaybeNull } from '../../../types/utils';
import { awaiter } from '../../../utils/fp/promises';
import { obfuscate } from '../../../utils/obfuscate/xor';
import { FeatureFlag } from '../../Core/WithFeatureFlag';
import { FileAttachmentsFieldEdit } from '../../FileAttachments/FileAttachmentsFieldEdit';
import { ValueControl } from '../../Form/Field/Control/ValueControl';
import { ExtraFieldGroup } from '../../Form/Field/ExtraFieldGroup/ExtraFieldGroup';
import { Field } from '../../Form/Field/Field';
import { FieldsetCluster } from '../../Form/Field/Layout/FieldsetCluster';
import { SelectField } from '../../Form/Field/SelectField';
import { TextField } from '../../Form/Field/TextField';
import { TextAreaField } from '../../Form/Field/TextareaField';
import { TitleField } from '../../Form/Field/TitleField';
import { ItemEditPanel } from '../../Layout/Panel/ItemEditPanel';
import type { ItemEditViewProps } from '../../Views/types';
import { AliasSLNoteLabel } from './AliasSLNoteLabel';

const FORM_ID = 'edit-alias';

export const AliasEdit: FC<ItemEditViewProps<'alias'>> = ({ share, revision, onCancel, onSubmit }) => {
    const { shareId } = share;
    const { data: item, itemId, revision: lastRevision, folderId } = revision;
    const { metadata, ...uneditable } = item;
    const aliasEmail = revision.aliasEmail!;

    /** To ensure proper sequencing in handling alias options and details. we use an awaiter.
     * If alias options or details are cached, the execution order of 'onAliasOptionsLoaded'
     * after the 'aliasOptions.request()' call cannot be guaranteed. The awaiter is employed to
     * ensure that the sequence is maintained correctly. */
    const { current: draftHydrated } = useRef(awaiter<MaybeNull<EditAliasFormValues>>());
    const { current: aliasDetailsLoaded } = useRef(awaiter<void>());

    const [reconciled, setReconciled] = useState(false);
    const aliasDetails = useSelector(selectAliasDetails(aliasEmail));
    const aliasOwner = aliasDetails?.modify ?? false;

    /* Keeping a ref to the alias details for composing the result
     * of `onAliasDetailsLoaded` with `onAliasOptionsLoading` effect */
    const mailboxesForAlias = useRef<AliasMailbox[]>([]);

    const note = useDeobfuscatedValue(metadata.note);
    const validateEditAliasForm = createEditAliasFormValidator(aliasOwner);

    const form = useFormik<EditAliasFormValues>({
        initialValues: {
            name: metadata.name,
            note,
            files: fileAttachmentBuilder(),
            mailboxes: [],
            extraFields: deobfuscateExtraFields(item.extraFields),
            shareId,
            folderId,
            displayName: aliasDetails?.name ?? '',
            slNote: aliasDetails?.slNote ?? '',
        },
        onSubmit: ({ name, note, mailboxes, shareId, displayName, slNote, files, extraFields }) => {
            const sanitizeOTP = bindOTPSanitizer(aliasEmail, name);

            onSubmit({
                ...uneditable,
                extraData: { aliasOwner, mailboxes, aliasEmail, displayName, slNote },
                itemId,
                lastRevision,
                files,
                metadata: { ...metadata, name, note: obfuscate(note) },
                shareId,
                extraFields: obfuscateExtraFields(extraFields.map(sanitizeExtraField(sanitizeOTP))),
            });
        },
        validate: validateEditAliasForm,
        validateOnChange: true,
        validateOnMount: true,
    });

    const emailSender = (
        <strong key="alias-edit-display-name">{formatDisplayNameWithEmail(form.values.displayName, aliasEmail)}</strong>
    );

    const aliasOptions = useAliasOptions({
        shareId,
        lazy: true,
        onAliasOptions: async (res) => {
            try {
                await aliasDetailsLoaded;
                if (!res.ok) return;

                const { mailboxes } = res.aliasOptions;
                const draft = await draftHydrated;
                const formValues = draft ?? form.values;
                const prevMailboxes = draft?.mailboxes ?? mailboxesForAlias.current;
                const sanitizedMailboxes = mailboxes.filter((mailbox) =>
                    prevMailboxes.some(({ id }) => id === mailbox.id)
                );

                const values = { ...formValues, mailboxes: sanitizedMailboxes };
                const errors = validateEditAliasForm(values);

                if (draft) {
                    await form.setValues(values);
                    form.setErrors(errors);
                } else form.resetForm({ values, errors });
            } finally {
                setReconciled(true);
            }
        },
    });

    const aliasDetailsMailboxes = useAliasDetails({
        aliasEmail,
        itemId,
        shareId,
        onAliasMailboxes: (res) => {
            mailboxesForAlias.current = res.ok ? res.mailboxes : [];
            aliasOptions.request();
            aliasDetailsLoaded.resolve();
        },
    });

    const mailboxes = aliasOptions.value?.mailboxes ?? [];
    const disabledMailboxes = !aliasOptions;

    useItemDraft<EditAliasFormValues>(form, {
        mode: 'edit',
        itemId: itemId,
        shareId,
        revision: lastRevision,
        onHydrated: draftHydrated.resolve,
    });

    /* check for length in case request gets revalidated in the background */
    const detailsLoading = aliasDetailsMailboxes.loading && aliasDetailsMailboxes.mailboxes.length === 0;
    const optionsLoading = aliasOptions.loading;
    const loading = !reconciled || detailsLoading || optionsLoading;

    const { isValid, dirty, status } = form;
    const valid = !(aliasOwner && loading) && isValid && dirty && !status?.isBusy;

    return (
        <ItemEditPanel type="alias" formId={FORM_ID} valid={valid} discardable={!dirty} handleCancelClick={onCancel}>
            {() => (
                <FormikProvider value={form}>
                    <Form id={FORM_ID}>
                        <FieldsetCluster>
                            <Field
                                lengthLimiters
                                name="name"
                                label={c('Label').t`Title`}
                                placeholder={c('Label').t`Untitled`}
                                component={TitleField}
                                maxLength={MAX_ITEM_NAME_LENGTH}
                                disabled={loading}
                            />
                        </FieldsetCluster>

                        <FieldsetCluster mode="read" as="div">
                            <ValueControl icon={IcAlias} label={c('Label').t`Alias address`}>
                                {aliasEmail}
                            </ValueControl>

                            {aliasOwner ? (
                                <Field
                                    name="mailboxes"
                                    label={c('Label').t`Forwards to`}
                                    placeholder={c('Label').t`Select an email address`}
                                    component={SelectField}
                                    icon={IcArrowUpAndRightBig}
                                    multiple
                                    disabled={disabledMailboxes}
                                    loading={loading}
                                >
                                    {mailboxes.map((mailbox) => (
                                        <Option value={mailbox} title={mailbox.email} key={mailbox.id}>
                                            {mailbox.email}
                                        </Option>
                                    ))}
                                </Field>
                            ) : (
                                <ValueControl
                                    icon={IcArrowUpAndRightBig}
                                    label={c('Label').t`Forwards to`}
                                    loading={loading}
                                >
                                    {!loading ? (
                                        <span className="mt-1 text-xs color-weak flex items-center gap-1">
                                            <IcExclamationCircle size={4} />
                                            <span className="text-pre-wrap flex-1">{c('Info')
                                                .t`You cannot change the mailboxes for this alias.`}</span>
                                        </span>
                                    ) : undefined}
                                </ValueControl>
                            )}
                        </FieldsetCluster>

                        <FieldsetCluster>
                            <Field
                                name="note"
                                label={c('Label').t`Note`}
                                placeholder={c('Placeholder').t`Enter a note...`}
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

                        {aliasOwner && (
                            <>
                                {aliasDetails?.slNote && (
                                    <FieldsetCluster>
                                        <Field
                                            name="slNote"
                                            label={<AliasSLNoteLabel />}
                                            placeholder={c('Placeholder').t`Note from SimpleLogin`}
                                            component={TextAreaField}
                                            icon={IcNote}
                                            maxLength={MAX_ITEM_NOTE_LENGTH}
                                        />
                                    </FieldsetCluster>
                                )}

                                <FieldsetCluster>
                                    <Field
                                        name="displayName"
                                        label={c('Label').t`Display name`}
                                        placeholder={c('Placeholder').t`Name displayed in emails`}
                                        component={TextField}
                                        icon={IcCardIdentity}
                                        maxLength={MAX_ITEM_NAME_LENGTH}
                                    />
                                </FieldsetCluster>

                                {form.values.displayName && (
                                    <span className="color-weak mt-2">{c('Info')
                                        .jt`When sending an email from this alias, the email will display ${emailSender} as sender.`}</span>
                                )}

                                <FeatureFlag feature={PassFeature.PassCustomTypeV1}>
                                    <ExtraFieldGroup form={form} />
                                </FeatureFlag>
                            </>
                        )}
                    </Form>
                </FormikProvider>
            )}
        </ItemEditPanel>
    );
};
