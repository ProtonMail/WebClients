import type { ReactNode } from 'react';
import { createContext, useCallback, useContext, useLayoutEffect, useState } from 'react';

import noop from '@proton/utils/noop';

type ModalPositions = [any[], (id: any) => () => void];

const emptyModalPositions: ModalPositions = [[], () => noop];
const ModalPositionsContext = createContext<ModalPositions | null>(null);

export const ModalPositionsProvider = ({ children }: { children: ReactNode }) => {
    const [modals, setModals] = useState<any[]>([]);

    const addModal = useCallback((id: any) => {
        setModals((oldModals) => [id, ...oldModals]);
        return () => {
            setModals((oldModals) =>
                oldModals.filter((otherId) => {
                    return id !== otherId;
                })
            );
        };
    }, []);

    return <ModalPositionsContext.Provider value={[modals, addModal]}>{children}</ModalPositionsContext.Provider>;
};

export const useHasModalPositionsProvider = () => {
    return useContext(ModalPositionsContext) !== null;
};

export const useModalPositions = () => {
    return useContext(ModalPositionsContext) ?? emptyModalPositions;
};

export const useModalPosition = (open: boolean): boolean => {
    const [modals, addModal] = useModalPositions();
    const [id] = useState(() => ({}));

    useLayoutEffect(() => {
        if (!open) {
            return;
        }
        const removeModal = addModal(id);
        return () => {
            removeModal();
        };
    }, [open]);

    return modals[0] === id;
};
