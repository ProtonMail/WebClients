import type { ReactNode, RefObject } from 'react';
import { useEffect, useState } from 'react';

import generateUID from '@proton/utils/generateUID';

import type { DropdownBorderRadius, DropdownProps } from '../Dropdown/Dropdown';
import { Dropdown } from '../Dropdown/Dropdown';
import type { PopperPosition } from '../Popper/interface';
import { cornerPopperPlacements } from '../Popper/utils';

export interface ContextMenuProps {
    anchorRef: RefObject<HTMLElement | null>;
    isOpen: boolean;
    children: ReactNode;
    position?: PopperPosition;
    close: () => void;
    autoClose?: boolean;
    size?: DropdownProps['size'];
    className?: string;
    borderRadius?: DropdownBorderRadius;
}

export const ContextMenu = ({
    anchorRef,
    children,
    isOpen,
    position,
    close,
    autoClose = true,
    size,
    className,
    borderRadius,
}: ContextMenuProps) => {
    const [uid] = useState(generateUID('context-menu'));

    useEffect(() => {
        if (!isOpen) {
            return;
        }

        const handleContextMenu = () => {
            if (autoClose) {
                close();
            }
        };

        document.addEventListener('contextmenu', handleContextMenu, { capture: true });

        return () => {
            document.removeEventListener('contextmenu', handleContextMenu, { capture: true });
        };
    }, [isOpen, autoClose, close]);

    return (
        <Dropdown
            id={uid}
            isOpen={isOpen}
            anchorRef={anchorRef}
            anchorPosition={position || null}
            availablePlacements={cornerPopperPlacements}
            noCaret
            autoCloseOutsideAnchor={false}
            originalPlacement="bottom-start"
            offset={1}
            onClose={close}
            onContextMenu={(e) => e.stopPropagation()}
            size={size}
            className={className}
            borderRadius={borderRadius}
        >
            {children}
        </Dropdown>
    );
};
