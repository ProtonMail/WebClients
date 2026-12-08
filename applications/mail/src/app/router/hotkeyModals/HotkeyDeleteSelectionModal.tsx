import type { RefObject } from 'react';
import { memo, useImperativeHandle } from 'react';

import { usePermanentDeleteSelection } from '../../hooks/actions/delete/usePermanentDeleteSelection';
import { selectLabelID } from '../../store/elements/elementsSelectors';
import { useMailSelector } from '../../store/hooks';

type DeleteSelectionFn = ReturnType<typeof usePermanentDeleteSelection>['handleDeleteSelection'];

interface Props {
    deleteSelectionRef: RefObject<DeleteSelectionFn | null>;
}

const HotkeyDeleteSelectionModalComponent = ({ deleteSelectionRef }: Props) => {
    const labelID = useMailSelector(selectLabelID);
    const { handleDeleteSelection, deleteSelectionModal } = usePermanentDeleteSelection(labelID);

    useImperativeHandle(deleteSelectionRef, () => {
        return handleDeleteSelection;
    }, [handleDeleteSelection]);

    return <>{deleteSelectionModal}</>;
};

export const HotkeyDeleteSelectionModal = memo(HotkeyDeleteSelectionModalComponent);
