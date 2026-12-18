import type { ReactNode } from 'react';

interface Props {
    children: ReactNode;
}

/** The box of the menu open under a pill or +. Clicking it keeps the focus in the field, except in its own inputs. */
export const SearchMenuPopover = ({ children }: Props) => {
    return (
        // eslint-disable-next-line jsx-a11y/no-static-element-interactions -- only keeps the focus in the field
        <div
            className="search-dialog-menu"
            onMouseDown={(event) => {
                if (!(event.target instanceof HTMLInputElement)) {
                    event.preventDefault();
                }
            }}
        >
            {children}
        </div>
    );
};
