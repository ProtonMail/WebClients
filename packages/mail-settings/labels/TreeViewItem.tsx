import type { DragEvent, ReactNode } from 'react';

interface Props {
    disabled?: boolean;
    content?: ReactNode;
    toggled?: boolean;
    focussed?: boolean;
    children?: ReactNode;
    onDragEnd?: () => void;
    onFocus?: () => void;
    onDragStart?: () => void;
    onDragOver?: (event: DragEvent) => void;
    onDrop?: () => void;
    onDrag?: () => void;
    draggable?: boolean;
    title?: string;
}

export const TreeViewItem = ({
    draggable = false,
    onDragEnd,
    onDragStart,
    onDragOver,
    onDrop,
    onDrag,
    disabled,
    content,
    toggled = false,
    focussed = false,
    children,
    onFocus,
    title,
}: Props) => {
    return (
        <li
            title={title}
            role={children ? 'treeitem' : 'none'}
            tabIndex={focussed ? 0 : -1}
            onFocus={onFocus}
            aria-expanded={toggled}
            className="treeview-item"
        >
            <div
                className="treeview-content"
                draggable={!disabled && draggable}
                onDragStart={onDragStart}
                onDragEnd={onDragEnd}
                onDragOver={onDragOver}
                onDrop={onDrop}
                onDrag={onDrag}
            >
                {content}
            </div>
            {toggled ? children : null}
        </li>
    );
};
