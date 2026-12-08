import type { RefObject } from 'react';
import { memo, useImperativeHandle } from 'react';

import Commander from '@proton/components/components/commander/Commander';
import useModalState from '@proton/components/components/modalTwo/useModalState';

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
