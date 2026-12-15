import type { CSSProperties, HTMLAttributes, ReactNode, Ref } from 'react';

import { Portal } from '../Portal/Portal';

interface Props extends HTMLAttributes<HTMLDivElement> {
    divRef: Ref<HTMLDivElement>;
    role?: string;
    isOpen?: boolean;
    children: ReactNode;
    style?: CSSProperties;
    /** The document to render into instead of the global one, such as a picture-in-picture window's. */
    ownerDocument?: Document;
}

export const Popper = ({ children, isOpen = false, divRef, role = 'tooltip', ownerDocument, ...rest }: Props) => {
    if (!isOpen) {
        return null;
    }

    return (
        <Portal ownerDocument={ownerDocument}>
            <div {...rest} ref={divRef} role={role} hidden={!isOpen} aria-hidden={!isOpen}>
                {children}
            </div>
        </Portal>
    );
};
