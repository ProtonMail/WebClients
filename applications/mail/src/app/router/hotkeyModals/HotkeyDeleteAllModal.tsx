import type { RefObject } from 'react';
import { memo, useImperativeHandle } from 'react';

import { usePermanentDeleteAll } from '../../hooks/actions/delete/usePermanentDeleteAll';
import { selectLabelID } from '../../store/elements/elementsSelectors';
import { useMailSelector } from '../../store/hooks';

type DeleteAllFn = ReturnType<typeof usePermanentDeleteAll>['handleDeleteAll'];

interface Props {
    deleteAllRef: RefObject<DeleteAllFn | null>;
}

const HotkeyDeleteAllModalComponent = ({ deleteAllRef }: Props) => {
    const labelID = useMailSelector(selectLabelID);
    const { handleDeleteAll, deleteAllModal } = usePermanentDeleteAll(labelID);

    useImperativeHandle(deleteAllRef, () => {
        return handleDeleteAll;
    }, [handleDeleteAll]);

    return <>{deleteAllModal}</>;
};

export const HotkeyDeleteAllModal = memo(HotkeyDeleteAllModalComponent);
