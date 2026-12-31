import type { SetStateAction } from 'react';
import { useId, useRef, useState } from 'react';

import { clsx } from 'clsx';
import { c } from 'ttag';

import { useNotifications } from '@proton/app-context/useNotifications';
import { Button } from '@proton/atoms/Button/Button';
import { Checkbox } from '@proton/atoms/Checkbox/Checkbox';
import { InputField } from '@proton/atoms/InputField/InputField';
import { Modal } from '@proton/atoms/Modal/Modal';
import { ModalContent } from '@proton/atoms/Modal/ModalContent';
import { ModalFooter } from '@proton/atoms/Modal/ModalFooter';
import { ModalHeader } from '@proton/atoms/Modal/ModalHeader';
import type { ModalStateProps } from '@proton/atoms/Modal/useModalState';
import { useModalStateObject } from '@proton/atoms/Modal/useModalState';
import { TextArea } from '@proton/atoms/TextArea/TextArea';
import { Toggle } from '@proton/atoms/Toggle/Toggle';
import { LUMO_SHORT_APP_NAME } from '@proton/shared/lib/constants';
import { getNonEmptyErrorMessage } from '@proton/shared/lib/helpers/error';

import { LumoIcon } from '../../../../components/LumoIcon/LumoIcon';
import { NativeNotificationPermissionBanner } from '../../../../components/Notifications/NativeNotificationPermissionBanner';
import { RecurrenceRuleFieldset } from '../../../../components/RecurrenceRuleFieldset/RecurrenceRuleFieldset';
import type { RecurrenceRule } from '../../../../components/RecurrenceRuleFieldset/types';
import { useDeviceSettings } from '../../../../providers/DeviceSettingsProvider';
import type { SpaceId } from '../../../../types';
import type { ScheduleDetails } from '../../types';
import { ConnectorList } from '../ConnectorList';
import { MissedRunPolicyField } from '../MissedRunPolicyField';
import { SkillList } from '../SkillList';
import type { ScheduleDetailsValidationField } from '../utils/schedules';
import { getScheduleDetailsValidationErrors } from '../utils/schedules';
import { DeleteScheduledTaskPrompt } from './DeleteScheduledTaskPrompt';
import { DiscardScheduledTaskEditsPrompt } from './DiscardScheduledTaskEditsPrompt';

import './ScheduledTaskEditorModal.scss';

interface ScheduledTaskEditorModalProps extends ModalStateProps {
    /** The initial values for the scheduled task (e.g. from a template). */
    initialValues: ScheduleDetails;
    /** The space that owns the scheduled task. */
    spaceId: SpaceId;
    /** The mode of the scheduled task editor modal (e.g. create a new task or edit an existing task). */
    mode?: 'create' | 'edit';
    /** The function to call when the user deletes the scheduled task (edit mode). */
    onDelete?: (id: SpaceId) => void;
    /** The function to call when the user saves the scheduled task details. */
    onSave?: (id: SpaceId, values: ScheduleDetails) => boolean | void;
}

export const ScheduledTaskEditorModal = ({
    initialValues,
    spaceId,
    mode = 'create',
    onClose: closeModal,
    onDelete,
    onSave,
    ...modalProps
}: ScheduledTaskEditorModalProps) => {
    const formId = useId();
    const { createNotification } = useNotifications();
    const {
        notificationSettings: { requestPermission },
    } = useDeviceSettings();
    const [values, setValues] = useState<ScheduleDetails>(() => initialValues);
    const [fieldErrors, setFieldErrors] = useState<Partial<Record<ScheduleDetailsValidationField, string>>>({});
    const [saving, setSaving] = useState(false);
    const hasEditedRef = useRef(false);
    const discardEditsPrompt = useModalStateObject();
    const deleteTaskPrompt = useModalStateObject();

    const updateValues = (action: SetStateAction<ScheduleDetails>) => {
        hasEditedRef.current = true;
        setValues(action);
    };

    const clearFieldError = (field: ScheduleDetailsValidationField | ScheduleDetailsValidationField[]) => {
        const fields = Array.isArray(field) ? field : [field];

        setFieldErrors((prevFieldErrors) => {
            let nextFieldErrors: Partial<Record<ScheduleDetailsValidationField, string>> | undefined;

            for (const key of fields) {
                if (!prevFieldErrors[key]) continue;
                nextFieldErrors ??= { ...prevFieldErrors };
                delete nextFieldErrors[key];
            }

            return nextFieldErrors ?? prevFieldErrors;
        });
    };

    const handleRequestClose = () => {
        if (hasEditedRef.current) {
            discardEditsPrompt.openModal(true);
        } else {
            closeModal();
        }
    };

    const requestCompletionNotifications = async () => {
        let granted = false;
        try {
            granted = await requestPermission();
        } catch (error) {
            console.warn('Could not enable scheduled task notifications', error);
        }
        if (!granted) {
            createNotification({
                text: c('collider_2025:Info').t`Task saved, but desktop notifications could not be enabled.`,
                type: 'warning',
            });
        }
    };

    const handleSave = async () => {
        if (saving) return;
        const errors = getScheduleDetailsValidationErrors(values);
        setFieldErrors(errors);

        if (Object.keys(errors).length === 0) {
            setSaving(true);
            try {
                const saved = await onSave?.(spaceId, {
                    ...values,
                    name: values.name.trim(),
                    instructions: values.instructions.trim(),
                });
                if (saved === false) return;
                closeModal();
                if (values.notifyOnComplete) {
                    void requestCompletionNotifications();
                }
            } catch (error) {
                console.error('Could not save scheduled task', error);
                createNotification({
                    text: getNonEmptyErrorMessage(error, typeof error === 'string' ? error : undefined),
                    type: 'error',
                });
            } finally {
                setSaving(false);
            }
        } else {
            createNotification({
                text: c('collider_2025:Alert').t`Please fix the form errors and try again.`,
                type: 'error',
            });
        }
    };

    const taskDisplayName = values.name.trim() || c('collider_2025:Label').t`Untitled task`;

    return (
        <>
            <Modal className="scheduled-task-editor-modal" size="large" {...modalProps} onClose={handleRequestClose}>
                <ModalHeader
                    title={
                        mode === 'create'
                            ? // translator: Title for the modal to create a new scheduled task.
                              c('collider_2025:Title').t`New scheduled task`
                            : // translator: Title for the modal to edit an existing scheduled task.
                              c('collider_2025:Title').t`Edit scheduled task`
                    }
                    titleClassName="scheduled-task-editor-modal__title"
                />
                <ModalContent className="m-6 mb-7">
                    <div className="flex flex-column flex-nowrap gap-6">
                        {/* Name input field */}
                        <InputField
                            dir="auto"
                            assistContainerClassName={fieldErrors.name ? undefined : 'hidden'}
                            className="lumo-border radius-8"
                            error={fieldErrors.name}
                            id={`${formId}-name`}
                            label={
                                // translator: Label for the name input field of the scheduled task.
                                c('collider_2025:Label').t`Name`
                            }
                            labelContainerClassName="mb-2"
                            maxLength={64}
                            onValue={(name) => {
                                clearFieldError('name');
                                updateValues((prev) => ({ ...prev, name }));
                            }}
                            value={values.name}
                        />

                        {/* Instructions input field */}
                        <InputField
                            dir="auto"
                            as={TextArea}
                            assistContainerClassName={fieldErrors.instructions ? undefined : 'hidden'}
                            className="block px-3 lumo-border radius-8"
                            error={fieldErrors.instructions}
                            id={`${formId}-instructions`}
                            label={
                                // translator: Label for the instructions input field of the scheduled task.
                                c('collider_2025:Label').t`What should ${LUMO_SHORT_APP_NAME} do each time?`
                            }
                            labelContainerClassName="mb-2"
                            maxLength={20000}
                            onValue={(instructions) => {
                                clearFieldError('instructions');
                                updateValues((prev) => ({ ...prev, instructions }));
                            }}
                            rows={5}
                            value={values.instructions}
                        />

                        {/* Recurrence rule fieldset */}
                        <section className="flex flex-column">
                            <RecurrenceRuleFieldset
                                fieldErrors={{
                                    dateTime: fieldErrors.dateTime,
                                    monthDayPicker: fieldErrors.monthDayPicker,
                                    time: fieldErrors.time,
                                    weekDayPicker: fieldErrors.weekDayPicker,
                                }}
                                onChange={(recurrenceRule: RecurrenceRule) =>
                                    updateValues((prev) => ({ ...prev, recurrenceRule }))
                                }
                                onClearValidationField={clearFieldError}
                                recurrenceRule={values.recurrenceRule}
                                title={
                                    // translator: Label for the section configuring the recurrence rule of the scheduled task.
                                    c('collider_2025:Label').t`Schedule`
                                }
                            />
                            <p className="flex flex-nowrap items-center gap-2 m-0 mt-3 lumo-color-glyph-mid">
                                <LumoIcon aria-hidden className="shrink-0" name="LaptopMinimal" size={14} />
                                <span className="lumo-body-small">
                                    {
                                        // translator: Help text explaining the timing of the scheduled task.
                                        c('collider_2025:Info')
                                            .t`Runs on an available computer while ${LUMO_SHORT_APP_NAME} is open. Computers in the same timezone share one run for each occurrence.`
                                    }
                                </span>
                            </p>
                        </section>

                        <MissedRunPolicyField
                            value={values.missedRunPolicy}
                            onChange={(missedRunPolicy) => updateValues((prev) => ({ ...prev, missedRunPolicy }))}
                        />

                        <SkillList
                            value={values.skillIdsOrSubSkillRefs ?? []}
                            onChange={(skillIdsOrSubSkillRefs) =>
                                updateValues((prev) => ({ ...prev, skillIdsOrSubSkillRefs }))
                            }
                        />

                        <ConnectorList
                            editMode
                            headerClassName="lumo-body-medium"
                            value={values.connectors}
                            onChange={(connectors) => updateValues((prev) => ({ ...prev, connectors }))}
                        />

                        {/* Auto-approve toggle */}
                        {values.connectors.length > 0 && (
                            <div className="flex flex-nowrap items-center gap-4 py-3">
                                <div className="scheduled-task-editor-modal__auto-approve-icon flex shrink-0 items-center justify-center border radius-8">
                                    <LumoIcon aria-hidden className="lumo-color-glyph-mid" name="Clock" size={20} />
                                </div>
                                <div className="flex flex-column flex-1 gap-0.5 min-w-0">
                                    <span className="lumo-title-small" id={`${formId}-auto-approve-label`}>{
                                        // translator: Label for the auto-approve toggle to automatically approve the use of connectors (bridges to external systems/tools).
                                        c('collider_2025:Title').t`Auto-approve`
                                    }</span>
                                    <span
                                        className="lumo-body-small lumo-color-glyph-mid"
                                        id={`${formId}-auto-approve-description`}
                                    >
                                        {
                                            // translator: Description for the auto-approve toggle to automatically approve the use of connectors (bridges to external systems/tools).
                                            c('collider_2025:Description')
                                                .t`Allow this task to use these tools without asking each time.`
                                        }
                                    </span>
                                </div>
                                <Toggle
                                    aria-describedby={`${formId}-auto-approve-description`}
                                    aria-labelledby={`${formId}-auto-approve-label`}
                                    checked={values.autoApprove}
                                    className="shrink-0"
                                    id={`${formId}-auto-approve`}
                                    onChange={() =>
                                        updateValues((prev) => ({ ...prev, autoApprove: !prev.autoApprove }))
                                    }
                                    title={
                                        // translator: Accessible label for the auto-approve toggle to automatically approve the use of connectors (bridges to external systems/tools).
                                        c('collider_2025:Title').t`Auto-approve`
                                    }
                                />
                            </div>
                        )}

                        {/* Notify on complete checkbox */}
                        <Checkbox
                            checked={values.notifyOnComplete}
                            onChange={(event) =>
                                updateValues((prev) => ({ ...prev, notifyOnComplete: event.target.checked }))
                            }
                        >
                            {
                                // translator: Label for the checkbox to notify the user when a run of the scheduled task finishes.
                                c('collider_2025:Label').t`Notify me when a run finishes`
                            }
                        </Checkbox>
                        {values.notifyOnComplete && <NativeNotificationPermissionBanner />}
                    </div>
                </ModalContent>
                <ModalFooter
                    className={clsx(
                        'scheduled-task-editor-modal__footer flex flex-nowrap gap-3 m-0 px-6 py-4 border-top',
                        mode === 'edit' ? 'justify-space-between' : 'justify-end'
                    )}
                >
                    {mode === 'edit' && (
                        <Button
                            color="danger"
                            onClick={() => deleteTaskPrompt.openModal(true)}
                            shape="outline"
                            size="large"
                        >
                            {
                                // translator: Button to delete the scheduled task from the editor.
                                c('collider_2025:Button').t`Delete task`
                            }
                        </Button>
                    )}
                    <div className="flex flex-nowrap gap-3 m-0">
                        <Button color="weak" onClick={handleRequestClose} size="large">
                            {
                                // translator: Button to cancel the scheduled task editor modal.
                                c('collider_2025:Button').t`Cancel`
                            }
                        </Button>
                        <Button color="norm" onClick={handleSave} size="large">
                            {mode === 'edit'
                                ? // translator: Button to save changes to an existing scheduled task.
                                  c('collider_2025:Button').t`Save changes`
                                : // translator: Button to create a new scheduled task.
                                  c('collider_2025:Button').t`Create task`}
                        </Button>
                    </div>
                </ModalFooter>
            </Modal>

            {discardEditsPrompt.render && (
                <DiscardScheduledTaskEditsPrompt {...discardEditsPrompt.modalProps} onConfirm={closeModal} />
            )}

            {deleteTaskPrompt.render && (
                <DeleteScheduledTaskPrompt
                    {...deleteTaskPrompt.modalProps}
                    onConfirm={() => {
                        onDelete?.(spaceId);
                        closeModal();
                    }}
                    taskName={taskDisplayName}
                />
            )}
        </>
    );
};
