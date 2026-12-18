import type { CSSProperties, KeyboardEvent, RefObject } from 'react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import { c } from 'ttag';

import { Portal } from '@proton/atoms/Portal/Portal';
import useFocusTrap from '@proton/components/components/focus/useFocusTrap';
import { IcMagnifier } from '@proton/icons/icons/IcMagnifier';
import clsx from '@proton/utils/clsx';
import generateUID from '@proton/utils/generateUID';

import type { PublicOf } from '../../../../viewModel/PublicOf';
import { useOptionalViewModel, useViewModel } from '../../../../viewModel/useViewModel';
import { AddFilterButton } from './AddFilterButton';
import { AddFilterMenu } from './AddFilterMenu';
import { FolderPill } from './FolderPill';
import { SearchFilterMenu } from './SearchFilterMenu';
import { SearchMenuPopover } from './SearchMenuPopover';
import { SearchPill } from './SearchPill';
import { getMenuItemID } from './searchMenuItems';
import { useOpenSearchMenu } from './useOpenSearchMenu';
import type { SearchViewModel } from './viewModels/SearchViewModel';

import './SearchDialog.scss';

/** Space kept between a menu and the bottom of the window, so a long menu scrolls inside it. */
const MENU_WINDOW_MARGIN = 16;
const MENU_OFFSET = 8;

interface MenuPosition {
    top: number;
    left: number;
    maxHeight: number;
}

const getMenuPosition = (root: HTMLElement, opener: HTMLElement): MenuPosition => {
    const rootRect = root.getBoundingClientRect();
    const openerRect = opener.getBoundingClientRect();
    return {
        top: openerRect.bottom - rootRect.top + MENU_OFFSET,
        left: openerRect.left - rootRect.left,
        maxHeight: window.innerHeight - openerRect.bottom - MENU_OFFSET - MENU_WINDOW_MARGIN,
    };
};

const getPopoverStyle = (anchor: HTMLElement | null): CSSProperties | undefined => {
    const rect = anchor?.getBoundingClientRect();
    if (!rect) {
        return undefined;
    }
    return {
        '--search-dialog-top': `${rect.top}px`,
        '--search-dialog-left': `${rect.left}px`,
    } as CSSProperties;
};

/** The pill whose menu is open: the menu opens under it. */
const getMenuOpener = (root: HTMLElement | null, menuID: string): HTMLElement | null => {
    return root?.querySelector<HTMLElement>(`[aria-haspopup="menu"][aria-controls="${CSS.escape(menuID)}"]`) ?? null;
};

interface Props {
    viewModel: PublicOf<SearchViewModel>;
    /** The header search box the dialog opens over. Without it (small screens), the dialog is centered. */
    anchorRef: RefObject<HTMLElement | null>;
}

export const SearchDialog = ({ viewModel, anchorRef }: Props) => {
    const { folderPill, filterPills, addFilter, keyword, fieldFocusRequest } = useViewModel(viewModel);
    const { menu: folderMenu } = useViewModel(folderPill);
    const { isOpen: isMenuOpen, itemsMenu } = useOpenSearchMenu(viewModel);
    const itemsMenuState = useOptionalViewModel(itemsMenu);

    const [uid] = useState(() => {
        return generateUID('search-dialog');
    });
    const menuID = `${uid}-menu`;

    const rootRef = useRef<HTMLDivElement>(null);
    const fieldRef = useRef<HTMLInputElement>(null);
    const menuRef = useRef<HTMLDivElement>(null);
    const [menuPosition, setMenuPosition] = useState<MenuPosition>();

    const focusTrapProps = useFocusTrap({ rootRef, active: true, enableInitialFocus: false });

    const focusField = () => {
        const field = fieldRef.current;
        if (!field) {
            return;
        }
        field.focus();
        field.setSelectionRange(field.value.length, field.value.length);
    };

    useEffect(() => {
        focusField();
    }, [fieldFocusRequest]);

    // A menu that had the focus (the date range picker) takes it away when it closes: give it back to the field
    useEffect(() => {
        if (!isMenuOpen && !rootRef.current?.contains(document.activeElement)) {
            focusField();
        }
    }, [isMenuOpen]);

    useLayoutEffect(() => {
        const opener = getMenuOpener(rootRef.current, menuID);
        if (!isMenuOpen || !rootRef.current || !opener) {
            setMenuPosition(undefined);
            return;
        }
        setMenuPosition(getMenuPosition(rootRef.current, opener));
        // The pills before + can move it to another line, so the + menu follows it
    }, [isMenuOpen, menuID, filterPills]);

    useEffect(() => {
        const handleMouseDown = ({ target }: MouseEvent) => {
            if (!(target instanceof Node)) {
                return;
            }
            if (!rootRef.current?.contains(target)) {
                viewModel.close();
                return;
            }
            // A pill's own click toggles its menu
            const isOnMenu =
                menuRef.current?.contains(target) ||
                (target instanceof Element && !!target.closest('[aria-haspopup="menu"]'));
            if (!isOnMenu) {
                viewModel.closeMenu();
            }
        };
        document.addEventListener('mousedown', handleMouseDown, { capture: true });
        return () => {
            document.removeEventListener('mousedown', handleMouseDown, { capture: true });
        };
    }, [viewModel]);

    const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
        switch (event.key) {
            case 'Escape':
                event.preventDefault();
                event.stopPropagation();
                viewModel.cancel();
                break;
            case 'ArrowDown':
                if (viewModel.highlightNext()) {
                    event.preventDefault();
                }
                break;
            case 'ArrowUp':
                if (viewModel.highlightPrevious()) {
                    event.preventDefault();
                }
                break;
            case 'ArrowRight':
                if (viewModel.goForward()) {
                    event.preventDefault();
                }
                break;
            case 'ArrowLeft':
                if (viewModel.goBack()) {
                    event.preventDefault();
                }
                break;
        }
    };

    const handleFieldKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
        if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
            event.preventDefault();
            viewModel.confirm();
            return;
        }
        if (event.key === 'Backspace') {
            const { selectionStart, selectionEnd } = event.currentTarget;
            if (selectionStart === 0 && selectionEnd === 0) {
                event.preventDefault();
                if (!viewModel.goBack()) {
                    viewModel.removeLastFilter();
                }
            }
        }
    };

    const activeDescendant = itemsMenuState ? getMenuItemID(menuID, itemsMenuState.highlightedIndex) : undefined;

    return (
        <Portal>
            {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions -- handles the keys bubbling up from the pills and the field */}
            <div
                ref={rootRef}
                className={clsx('search-dialog', !anchorRef.current && 'search-dialog--centered')}
                style={getPopoverStyle(anchorRef.current)}
                onKeyDown={handleKeyDown}
                {...focusTrapProps}
            >
                {/* eslint-disable-next-line jsx-a11y/prefer-tag-over-role -- a non-modal popover, which <dialog> would make modal or need show() */}
                <div role="dialog" aria-label={c('Label').t`Search`} className="search-dialog-popover">
                    <div className="search-dialog-input">
                        <IcMagnifier size={4} className="search-dialog-input-icon shrink-0 color-weak" />
                        <div className="search-dialog-pills">
                            <FolderPill viewModel={folderPill} menuID={menuID} />
                            {filterPills.map((pill) => {
                                return <SearchPill key={pill.id} viewModel={pill} />;
                            })}
                            <div className="search-dialog-field-unit">
                                {addFilter && <AddFilterButton viewModel={addFilter} menuID={menuID} />}
                                <input
                                    ref={fieldRef}
                                    type="text"
                                    className="search-dialog-field"
                                    value={keyword}
                                    aria-label={c('Label').t`Search`}
                                    placeholder={c('Placeholder').t`Search…`}
                                    aria-controls={isMenuOpen ? menuID : undefined}
                                    aria-activedescendant={activeDescendant}
                                    autoComplete="off"
                                    spellCheck={false}
                                    onChange={({ target }) => {
                                        viewModel.setKeyword(target.value);
                                    }}
                                    onKeyDown={handleFieldKeyDown}
                                    data-testid="search-dialog:field"
                                />
                            </div>
                        </div>
                    </div>
                </div>
                {isMenuOpen && (
                    <div
                        ref={menuRef}
                        className="search-dialog-menu-position"
                        style={
                            menuPosition && {
                                top: menuPosition.top,
                                left: menuPosition.left,
                                maxHeight: menuPosition.maxHeight,
                            }
                        }
                        hidden={!menuPosition}
                    >
                        <SearchMenuPopover>
                            {folderMenu && (
                                <SearchFilterMenu id={menuID} label={c('Label').t`Search in`} viewModel={folderMenu} />
                            )}
                            {!folderMenu && addFilter && <AddFilterMenu id={menuID} viewModel={addFilter} />}
                        </SearchMenuPopover>
                    </div>
                )}
            </div>
        </Portal>
    );
};
