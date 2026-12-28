import { useState } from 'react';

import { Banner } from '@proton/atoms/Banner/Banner';
import { Button } from '@proton/atoms/Button/Button';
import Prompt from '@proton/components/components/prompt/Prompt';
import { RECURRING_TYPES } from '@proton/shared/lib/calendar/constants';

import type { InviteActions } from '../../../../interfaces/Invite';
import SelectRecurringType from '../SelectRecurringType';
import {
    getCalendarChangeForbiddenTexts,
    getRecurringWarningText,
    getRruleWarningText,
    getTexts,
} from './editRecurringConfirmationTexts';

interface Props {
    types: RECURRING_TYPES[];
    hasSingleEdits: boolean;
    hasSingleDeletes: boolean;
    hasSingleEditsAfter: boolean;
    hasSingleDeletesAfter: boolean;
    hasRruleModification: boolean;
    hasCalendarModification: boolean;
    isBreakingChange: boolean;
    isOrganizer: boolean;
    isAttendee: boolean;
    canEditOnlyPersonalPart: boolean;
    inviteActions: InviteActions;
    onConfirm: ({ type, inviteActions }: { type: RECURRING_TYPES; inviteActions: InviteActions }) => void;
    onClose: () => void;
    isOpen: boolean;
}
const EditRecurringConfirmModal = ({
    types,
    hasSingleEdits,
    hasSingleDeletes,
    hasSingleEditsAfter,
    hasSingleDeletesAfter,
    hasRruleModification,
    hasCalendarModification,
    isBreakingChange,
    isOrganizer,
    isAttendee,
    canEditOnlyPersonalPart,
    inviteActions,
    onConfirm,
    onClose,
    isOpen,
}: Props) => {
    const [type, setType] = useState(types[0]);

    const hasPreviousSingleEdits =
        (type === RECURRING_TYPES.ALL && hasSingleEdits) || (type === RECURRING_TYPES.FUTURE && hasSingleEditsAfter);
    const hasPreviousSingleDeletes =
        (type === RECURRING_TYPES.ALL && hasSingleDeletes) ||
        (type === RECURRING_TYPES.FUTURE && hasSingleDeletesAfter);
    const hasPreviousModifications = hasPreviousSingleEdits || hasPreviousSingleDeletes;

    if (isAttendee && hasCalendarModification && hasPreviousModifications) {
        const attendeeCopy = getCalendarChangeForbiddenTexts();

        return (
            <Prompt
                title={attendeeCopy.title}
                onClose={onClose}
                open={isOpen}
                buttons={[<Button onClick={onClose}>{attendeeCopy.cancel}</Button>]}
            >
                {attendeeCopy.alertText}
            </Prompt>
        );
    }

    const handleSubmit = () => {
        onConfirm({ type, inviteActions });
    };

    const handleCancel = () => {
        onClose();
    };

    const editCopy = getTexts(types, inviteActions);

    const showRruleWarning = !isAttendee && type === RECURRING_TYPES.SINGLE && hasRruleModification;
    const rruleWarningText = showRruleWarning ? getRruleWarningText() : '';
    const recurringWarningText = getRecurringWarningText({
        inviteActions,
        hasPreviousSingleEdits,
        hasPreviousSingleDeletes,
        isOrganizer,
        isBreakingChange,
        canEditOnlyPersonalPart,
    });

    return (
        <Prompt
            title={editCopy.title}
            buttons={[
                <Button color="norm" onClick={handleSubmit}>
                    {editCopy.confirm}
                </Button>,
                <Button onClick={handleCancel}>{editCopy.cancel}</Button>,
            ]}
            onSubmit={handleSubmit}
            onClose={handleCancel}
            open={isOpen}
        >
            <div className="mb-4">{editCopy.alertText}</div>
            {types.length > 1 ? (
                <SelectRecurringType
                    types={types}
                    type={type}
                    setType={setType}
                    data-testid="update-recurring-popover:update-option-radio"
                />
            ) : null}
            {recurringWarningText ? (
                <Banner className="mb-4" variant="warning-outline">
                    <output>{recurringWarningText}</output>
                </Banner>
            ) : null}
            {rruleWarningText ? (
                <Banner className="mb-4" variant="warning-outline">
                    <output>{rruleWarningText}</output>
                </Banner>
            ) : null}
        </Prompt>
    );
};

export default EditRecurringConfirmModal;
