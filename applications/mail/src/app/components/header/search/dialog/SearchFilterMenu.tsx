import type { ReactNode } from 'react';
import { useRef } from 'react';

import { IcCheckmark } from '@proton/icons/icons/IcCheckmark';
import { IcChevronRight } from '@proton/icons/icons/IcChevronRight';
import clsx from '@proton/utils/clsx';

import type { PublicOf } from '../../../../viewModel/PublicOf';
import { useViewModel } from '../../../../viewModel/useViewModel';
import { getSearchIcon } from './searchIconComponents';
import { getMenuItemID, useScrollHighlightedIntoView } from './searchMenuItems';
import type { MenuItem, MenuViewModel } from './viewModels/MenuViewModel';

interface Group {
    heading?: string;
    rows: ReactNode[];
}

interface Props {
    id: string;
    /** The menu's accessible name. */
    label: string;
    viewModel: PublicOf<MenuViewModel>;
}

/** The items of any menu of search. The field keeps the focus, and moves and picks the highlight with the keys. */
export const SearchFilterMenu = ({ id, label, viewModel }: Props) => {
    const { items, highlightedIndex } = useViewModel(viewModel);
    const menuRef = useRef<HTMLDivElement>(null);

    useScrollHighlightedIntoView(menuRef, id, highlightedIndex);

    const renderItem = (item: MenuItem, index: number) => {
        const Icon = item.icon ? getSearchIcon(item.icon) : undefined;
        return (
            // eslint-disable-next-line jsx-a11y/click-events-have-key-events -- the keyboard picks items from the field, through aria-activedescendant
            <div
                key={item.id}
                id={getMenuItemID(id, index)}
                role={item.checked === undefined ? 'menuitem' : 'menuitemradio'}
                aria-checked={item.checked}
                aria-haspopup={item.opensMenu ? 'menu' : undefined}
                tabIndex={-1}
                className={clsx('search-dialog-menu-item', index === highlightedIndex && 'is-active')}
                style={item.depth ? { '--search-dialog-menu-item-depth': item.depth } : undefined}
                onMouseMove={() => {
                    viewModel.highlight(index);
                }}
                onClick={() => {
                    viewModel.pick(index);
                }}
                data-testid={`search-dialog:item-${item.id}`}
            >
                {Icon && <Icon size={4} className="shrink-0" />}
                <span className="flex-1 text-ellipsis">{item.label}</span>
                {item.checked && <IcCheckmark size={4} className="shrink-0 color-primary" />}
                {item.opensMenu && <IcChevronRight size={4} className="shrink-0 color-weak" />}
            </div>
        );
    };

    const groups: Group[] = [];
    items.forEach((item, index) => {
        if (groups.length === 0 || item.startsGroup) {
            groups.push({ heading: item.startsGroup?.heading, rows: [] });
        }
        groups[groups.length - 1].rows.push(renderItem(item, index));
    });

    return (
        <div
            ref={menuRef}
            id={id}
            role="menu"
            tabIndex={-1}
            aria-label={label}
            // Clicking keeps the focus in the field
            onMouseDown={(event) => {
                event.preventDefault();
            }}
        >
            {groups.map(({ heading, rows }, index) => {
                if (index === 0) {
                    return rows;
                }
                if (!heading) {
                    return [<hr key={`separator-${index}`} className="search-dialog-menu-separator" />, ...rows];
                }
                const headingID = `${id}-group-${index}`;
                return (
                    // eslint-disable-next-line jsx-a11y/prefer-tag-over-role -- a group of menu items, which no tag provides
                    <div key={headingID} role="group" aria-labelledby={headingID}>
                        <div id={headingID} className="search-dialog-menu-heading">
                            {heading}
                        </div>
                        {rows}
                    </div>
                );
            })}
        </div>
    );
};
