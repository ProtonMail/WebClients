import type { ReactNode } from 'react';

interface Props {
    role?: string;
    children: ReactNode;
}

export const TreeViewContainer = ({ role = 'tree', children }: Props) => {
    return (
        <ul role={role} className="treeview-container unstyled my-0">
            {children}
        </ul>
    );
};
