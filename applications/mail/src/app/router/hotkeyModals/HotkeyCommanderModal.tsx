import type { RefObject } from 'react';
import { memo, useImperativeHandle } from 'react';

import { useModalState } from '@proton/atoms/Modal/useModalState';
import Commander from '@proton/components/components/commander/Commander';

import { useMailCommander } from '../../hooks/commander/useMailCommander';

interface Props {
    commanderRef: RefObject<((status: boolean) => void) | null>;
}

const HotkeyCommanderModalComponent = ({ commanderRef }: Props) => {
    const [commanderModalProps, showCommander, commanderRender] = useModalState();
    const { commanderList } = useMailCommander();

    useImperativeHandle(commanderRef, () => {
        return showCommander;
    }, [showCommander]);

    return commanderRender ? <Commander list={commanderList} {...commanderModalProps} /> : null;
};

export const HotkeyCommanderModal = memo(HotkeyCommanderModalComponent);
