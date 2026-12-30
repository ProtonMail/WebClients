import type { ReactNode } from 'react';

import { ModalBackdrop } from './ModalBackdrop';
import { ModalPositionsProvider, useHasModalPositionsProvider } from './modalPositions';

interface Props {
    children: ReactNode;
}

/** Creates a modal stack and its backdrop only when there is no parent modal positions provider. */
export const ModalStackProvider = ({ children }: Props) => {
    const hasParentStack = useHasModalPositionsProvider();
    if (hasParentStack) {
        return children;
    }

    return (
        <ModalPositionsProvider>
            <ModalBackdrop />
            {children}
        </ModalPositionsProvider>
    );
};
