import type { RefObject } from 'react';
import { memo, useImperativeHandle } from 'react';

import { useMarkAs } from '../../hooks/actions/markAs/useMarkAs';

type MarkAsFn = ReturnType<typeof useMarkAs>['markAs'];

interface Props {
    markAsRef: RefObject<MarkAsFn | null>;
}

const HotkeyMarkAllModalComponent = ({ markAsRef }: Props) => {
    const { markAs, selectAllMarkModal } = useMarkAs();

    useImperativeHandle(markAsRef, () => {
        return markAs;
    }, [markAs]);

    return <>{selectAllMarkModal}</>;
};

export const HotkeyMarkAllModal = memo(HotkeyMarkAllModalComponent);
