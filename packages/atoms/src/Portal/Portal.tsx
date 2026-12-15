import type { ReactNode } from 'react';
import ReactDOM from 'react-dom';

interface Props {
    children: ReactNode;
    /** The document to render into instead of the global one, such as a picture-in-picture window's. */
    ownerDocument?: Document;
}

export const Portal = ({ children, ownerDocument }: Props) => {
    return ReactDOM.createPortal(children, (ownerDocument ?? document).body);
};
