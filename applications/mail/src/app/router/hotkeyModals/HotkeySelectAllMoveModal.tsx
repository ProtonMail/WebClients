import type { RefObject } from 'react';
import { memo, useImperativeHandle } from 'react';

import { useMoveAllToFolder } from '../../hooks/actions/move/useMoveAllToFolder';

type MoveAllFn = ReturnType<typeof useMoveAllToFolder>['moveAllToFolder'];

interface Props {
    moveAllRef: RefObject<MoveAllFn | null>;
}

const HotkeySelectAllMoveModalComponent = ({ moveAllRef }: Props) => {
    const { moveAllToFolder, selectAllMoveModal } = useMoveAllToFolder();

    useImperativeHandle(moveAllRef, () => {
        return moveAllToFolder;
    }, [moveAllToFolder]);

    return <>{selectAllMoveModal}</>;
};

export const HotkeySelectAllMoveModal = memo(HotkeySelectAllMoveModalComponent);
