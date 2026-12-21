import { type ReactNode, useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { MiddleEllipsis } from '@proton/atoms/MiddleEllipsis/MiddleEllipsis';
import CollapsingBreadcrumbs from '@proton/components/components/collapsingBreadcrumbs/CollapsingBreadcrumbs';
import Dropdown from '@proton/components/components/dropdown/Dropdown';
import { DropdownSizeUnit } from '@proton/components/components/dropdown/utils';
import ModalTwo from '@proton/components/components/modalTwo/Modal';
import ModalTwoFooter from '@proton/components/components/modalTwo/ModalFooter';
import ModalTwoHeader from '@proton/components/components/modalTwo/ModalHeader';
import { Tabs } from '@proton/components/components/tabs/Tabs';
import TimeIntl from '@proton/components/components/time/TimeIntl';
import { IcArrowLeft } from '@proton/icons/icons/IcArrowLeft';
import { IcArrowRight } from '@proton/icons/icons/IcArrowRight';
import { IcChevronDown } from '@proton/icons/icons/IcChevronDown';
import { IcChevronRight } from '@proton/icons/icons/IcChevronRight';
import { IcChevronUp } from '@proton/icons/icons/IcChevronUp';
import { IcFolderPlus } from '@proton/icons/icons/IcFolderPlus';
import { SORT_DIRECTION } from '@proton/shared/lib/constants';
import { LayoutSetting } from '@proton/shared/lib/interfaces/drive/userSettings';
import clsx from '@proton/utils/clsx';

import { DriveExplorer } from '../../../components/DriveExplorer/DriveExplorer';
import { type CellDefinition, SelectionState } from '../../../components/DriveExplorer/types';
import { NodeType } from '../../../sdk';
import { FilePickerItemIcon } from './FilePickerItemIcon';
import { FilePickerListState } from './FilePickerListState';
import type { FilePickerViewProps } from './FilePickerModalView';
import { NewFolderRow } from './NewFolderRow';
import { SelectedFilesList } from './SelectedFilesList';
import { SignatureIssueIcon } from './SignatureIssueIcon';
import { UploadButton } from './UploadButton';
import { getExtensionLength } from './getExtensionLength';
import {
    FILE_PICKER_SORT_FIELDS,
    formatSize,
    getAddButtonLabel,
    getLimitLabel,
    getShortLimitLabel,
    getLocationLabel,
    getNoFoldersLabel,
    getNotSupportedLabel,
    getSelectedCountLabel,
    getSortLabel,
    getViewOnlyLabel,
} from './labels';
import { SORT_CONFIGS, SORT_FIELDS } from './sortPickerItems';
import type { FilePickerRow } from './useFilePickerModalState';
import { useHasMoreBelow } from './useHasMoreBelow';

// Column widths from the Figma.
const COLUMN_WIDTHS = {
    modified: '8.75rem',
    // Wider than the Figma's 5rem, so that sizes like "987 bytes" aren't cut.
    size: '6rem',
    chevron: '2.75rem',
};

const ROW_HEIGHT_REM = 3;

const NO_ROWS: FilePickerRow[] = [];

// Like the Drive explorer's date cell, through TimeIntl, without the time: "30 Nov 2026".
const LONG_DATE: Intl.DateTimeFormatOptions = { year: 'numeric', month: 'short', day: 'numeric' };

const isUnsupported = (row: FilePickerRow) => row.type !== NodeType.Folder && !row.isSelectable;

/** Dimmed rows, with a label why: unsupported files, and in folder mode, view-only folders. They still open. */
const getDimmedLabel = (row: FilePickerRow, isFolderMode: boolean) => {
    if (isUnsupported(row)) {
        return getNotSupportedLabel();
    }
    if (isFolderMode && row.isViewOnly) {
        return getViewOnlyLabel();
    }
    return undefined;
};

// A folder that can't be selected  opens with a single click, with the hand cursor. One that can be selected would be selected
// by a single click, and open with a double click like in the Drive explorer.
const opensOnClick = (row: FilePickerRow | undefined) => row?.type === NodeType.Folder && !row.isSelectable;

const NameCell = ({ row, isFolderMode }: { row: FilePickerRow; isFolderMode: boolean }) => {
    const isFolder = row.type === NodeType.Folder;
    const dimmedLabel = getDimmedLabel(row, isFolderMode);
    // "Not supported": dimmed, no checkbox, the label stays readable.
    const dimmed = clsx(dimmedLabel && 'opacity-50');
    return (
        <>
            <FilePickerItemIcon
                type={row.type}
                mediaType={row.mediaType}
                revisionUid={row.revisionUid}
                size={4}
                className={clsx('shrink-0', dimmed)}
            />
            <MiddleEllipsis
                text={row.name}
                charsToDisplayEnd={isFolder ? 0 : getExtensionLength(row.name)}
                displayTitle={false}
                displayTooltip
                splitOnlyTooLong
                className={dimmed}
            />
            {row.hasSignatureIssues && <SignatureIssueIcon type={row.type} className="shrink-0 color-danger" />}
            {dimmedLabel && <span className="text-sm color-weak shrink-0">{dimmedLabel}</span>}
        </>
    );
};

const getCells = (
    getRow: (uid: string) => FilePickerRow | undefined,
    openFolder: (row: FilePickerRow) => void,
    isFolderMode: boolean
) => {
    const renderRow = (render: (row: FilePickerRow) => ReactNode) => {
        const renderCell = (uid: string) => {
            const row = getRow(uid);
            // Never null: the explorer would draw an empty cell without the column's width.
            return row ? render(row) : <span />;
        };
        return renderCell;
    };
    const cells: CellDefinition[] = [
        {
            id: 'name',
            headerText: getSortLabel('name'),
            sortField: SORT_FIELDS.name,
            sortConfig: SORT_CONFIGS.name,
            className: 'flex-1',
            cellProps: { className: 'flex-nowrap gap-2' },
            render: renderRow((row) => <NameCell row={row} isFolderMode={isFolderMode} />),
        },
        {
            id: 'modificationTime',
            headerText: getSortLabel('modificationTime'),
            sortField: SORT_FIELDS.modificationTime,
            sortConfig: SORT_CONFIGS.modificationTime,
            width: COLUMN_WIDTHS.modified,
            cellProps: { className: 'color-weak' },
            render: renderRow((row) => (
                <TimeIntl
                    className={clsx('text-ellipsis', getDimmedLabel(row, isFolderMode) && 'opacity-50')}
                    options={LONG_DATE}
                >
                    {row.modificationTime}
                </TimeIntl>
            )),
        },
    ];
    if (!isFolderMode) {
        // Folders have no size: folder mode lists only folders.
        cells.push({
            id: 'size',
            headerText: getSortLabel('size'),
            sortField: SORT_FIELDS.size,
            sortConfig: SORT_CONFIGS.size,
            width: COLUMN_WIDTHS.size,
            cellProps: { className: 'color-weak' },
            render: renderRow((row) =>
                row.type === NodeType.Folder ? (
                    <span />
                ) : (
                    <span className={clsx('text-ellipsis', isUnsupported(row) && 'opacity-50')}>
                        {formatSize(row.size)}
                    </span>
                )
            ),
        });
    }
    cells.push({
        // The chevron opens a folder in one click, even one that can be picked. It sits above the row's button, like the checkbox.
        id: 'open',
        width: COLUMN_WIDTHS.chevron,
        cellProps: { className: 'justify-center relative z-up' },
        render: renderRow((row) =>
            row.type === NodeType.Folder ? (
                <Button
                    icon
                    shape="ghost"
                    size="small"
                    tabIndex={-1}
                    onClick={() => openFolder(row)}
                    title={c('Action').t`Open ${row.name}`}
                >
                    <IcChevronRight className="color-weak" alt={c('Action').t`Open ${row.name}`} />
                </Button>
            ) : (
                <span />
            )
        ),
    });
    return cells;
};

/**
 * The Drive explorer's list, with the picker's own rules: folders are opened, never picked; files picked in other
 * folders stay picked; the header keeps its columns and sorting while files are picked, since the footer counts them.
 */
const FileList = (props: FilePickerViewProps) => {
    const {
        listing,
        sort,
        changeSort,
        multiple,
        openFolder,
        toggleItem,
        selectItem,
        selectRange,
        selectAllInFolder,
        clearFolderSelection,
        loadRowThumbnail,
        retry,
        mode,
        hasHiddenItems,
    } = props;
    const isFolderMode = mode === 'folder';
    const scrollRef = useRef<HTMLDivElement>(null);
    const rows = listing.status === 'error' ? NO_ROWS : listing.rows;
    // The loading row comes once there are rows: before that, the list shows a loader in its middle.
    const isLoading = listing.status === 'loading' && rows.length > 0;

    const rowsByUid = useMemo(() => new Map(rows.map((row) => [row.uid, row])), [rows]);

    // The explorer, and its IntersectionObserver in particular, must get callbacks that stay the same between
    // renders: they read the latest rows and actions from this ref instead of closing over them.
    const latest = useRef({ rowsByUid, openFolder, toggleItem, selectItem, selectRange, loadRowThumbnail });
    const latestSelection = useRef({ selectAllInFolder, clearFolderSelection });
    useLayoutEffect(() => {
        latest.current = { rowsByUid, openFolder, toggleItem, selectItem, selectRange, loadRowThumbnail };
        latestSelection.current = { selectAllInFolder, clearFolderSelection };
    });
    // Runs the action on the row, if the explorer's uid is still listed.
    const onRow = useCallback(
        (action: (current: typeof latest.current, row: FilePickerRow, event?: { type: string }) => void) => {
            return (uid: string, event?: { type: string }) => {
                const row = latest.current.rowsByUid.get(uid);
                if (row) {
                    action(latest.current, row, event);
                }
            };
        },
        []
    );
    const handlers = useMemo(
        () => ({
            select: onRow((current, row) => current.selectItem(row)),
            toggle: onRow((current, row) => current.toggleItem(row)),
            range: onRow((current, row) => current.selectRange(row)),
            // Double click and Enter: a folder opens, a file is picked alone. The double click of a folder that opens
            // on click is skipped: its first click opened it, so it lands on a row of the opened folder.
            open: onRow((current, row, event) => {
                if (row.type !== NodeType.Folder) {
                    current.selectItem(row);
                } else if (!(opensOnClick(row) && event?.type === 'dblclick')) {
                    current.openFolder(row);
                }
            }),
            // Only rendered rows load their thumbnail: the visible ones and a few around.
            render: onRow((current, row) => current.loadRowThumbnail(row)),
            openFolder: (row: FilePickerRow) => latest.current.openFolder(row),
            toggleAll: () => latestSelection.current.selectAllInFolder(),
            clear: () => latestSelection.current.clearFolderSelection(),
        }),
        [onRow]
    );

    const getRow = (uid: string) => rowsByUid.get(uid);
    const cells = useMemo(
        () => getCells((uid) => rowsByUid.get(uid), handlers.openFolder, isFolderMode),
        [rowsByUid, handlers, isFolderMode]
    );
    const selectedItems = useMemo(() => new Set(rows.filter((row) => row.isSelected).map((row) => row.uid)), [rows]);
    const selectableCount = rows.filter((row) => row.isSelectable).length;
    let selectionState = SelectionState.NONE;
    if (selectedItems.size > 0) {
        selectionState = selectedItems.size === selectableCount ? SelectionState.ALL : SelectionState.SOME;
    }

    const hasMoreBelow = useHasMoreBelow(scrollRef, rows.length + (isLoading ? 1 : 0));

    return (
        <div className="relative flex-1 flex flex-column flex-nowrap border-top border-weak">
            <DriveExplorer
                itemIds={rows.map((row) => row.uid)}
                layout={LayoutSetting.List}
                cells={cells}
                config={{
                    itemHeightRem: ROW_HEIGHT_REM,
                    // The footer's top line already closes the list: no line under the last row.
                    tableClassName: 'simple-table--last-row-no-border',
                }}
                selection={{
                    selectedItems,
                    selectionMethods: {
                        selectionState,
                        selectItem: handlers.select,
                        toggleSelectItem: handlers.toggle,
                        toggleRange: handlers.range,
                        toggleAllSelected: handlers.toggleAll,
                        clearSelections: handlers.clear,
                        isSelected: (uid) => selectedItems.has(uid),
                    },
                }}
                events={{
                    onItemClick: (uid, event) => {
                        const row = getRow(uid);
                        // A folder isn't picked, so a click must not focus it either: the table's :focus-within
                        // background would stay on it as if it were picked. Shift + click must not select the text
                        // between two rows.
                        if (event.type === 'mousedown' && (row?.type === NodeType.Folder || event.shiftKey)) {
                            event.preventDefault();
                        }
                        // The second click of a double click lands on the opened folder: only the first one opens.
                        if (event.type === 'click' && row && opensOnClick(row) && event.detail <= 1) {
                            handlers.openFolder(row);
                        }
                    },
                    onItemDoubleClick: handlers.open,
                    onItemRender: handlers.render,
                }}
                conditions={{
                    // At the limit, the other files lose their checkbox until one is removed, but a click still
                    // picks them (the selection decides what the limit allows) and the header counts them.
                    isSelectable: (uid) => Boolean(getRow(uid)?.isSelectable),
                    hasCheckbox: (uid) => Boolean(getRow(uid)?.isSelectable && !getRow(uid)?.isLimitReached),
                    hasPointerCursor: (uid) => opensOnClick(getRow(uid)),
                    isDraggable: () => false,
                    hasContextMenu: () => false,
                }}
                sort={{
                    sortBy: SORT_FIELDS[sort.field],
                    sortDirection: sort.direction === 'asc' ? SORT_DIRECTION.ASC : SORT_DIRECTION.DESC,
                    onSort: ({ sortField }) => {
                        const field = FILE_PICKER_SORT_FIELDS.find((key) => SORT_FIELDS[key] === sortField);
                        if (field) {
                            changeSort(field);
                        }
                    },
                }}
                a11y={{
                    getItemAriaLabel: ({ uid }) => {
                        const row = getRow(uid);
                        if (!row) {
                            return '';
                        }
                        if (row.type === NodeType.Folder) {
                            return c('Label').t`Folder ${row.name}`;
                        }
                        return isUnsupported(row) ? `${row.name}, ${getNotSupportedLabel()}` : row.name;
                    },
                }}
                loading={isLoading}
                isMultiSelectionDisabled={!multiple}
                showCheckboxColumn={multiple}
                showSelectedCountInHeader={false}
                scrollContainerRef={scrollRef}
                footer={
                    <FilePickerListState
                        listing={listing}
                        retry={retry}
                        emptyLabel={isFolderMode ? getNoFoldersLabel(hasHiddenItems) : undefined}
                    />
                }
            />
            {/* Like the header shadow of the Drive explorer, but at the bottom: more rows are below. */}
            {hasMoreBelow && (
                <div className="file-picker-more-below" aria-hidden="true" data-testid="file-picker-more-below" />
            )}
        </div>
    );
};

const NavBar = ({ path, locations, canGoBack, canGoForward, goBack, goForward, goToCrumb }: FilePickerViewProps) => (
    <div
        // Fixed height: the breadcrumb (44px) must not make the bar taller than without it.
        className="flex flex-nowrap items-center gap-0.5 h-custom pl-1"
        style={{ '--h-custom': '3rem' }}
    >
        {/* Disabled: only a grey icon, no background. */}
        <Button
            icon
            shape="ghost"
            disabled={!canGoBack}
            className={clsx(!canGoBack && 'bg-transparent')}
            onClick={goBack}
            title={c('Action').t`Back`}
        >
            <IcArrowLeft alt={c('Action').t`Back`} />
        </Button>
        <Button
            icon
            shape="ghost"
            disabled={!canGoForward}
            className={clsx(!canGoForward && 'bg-transparent')}
            onClick={goForward}
            title={c('Action').t`Forward`}
        >
            <IcArrowRight alt={c('Action').t`Forward`} />
        </Button>
        {/* At a location root, its tab names it; with no tabs (a single location), the breadcrumb does. */}
        {(path.crumbs.length > 0 || locations.length <= 1) && (
            <nav aria-label={c('Label').t`Breadcrumb`} className="min-w-0 pl-2">
                <CollapsingBreadcrumbs
                    breadcrumbs={[{ uid: path.location, name: getLocationLabel(path.location) }, ...path.crumbs].map(
                        (crumb, index, all) => ({
                            key: crumb.uid,
                            text: crumb.name,
                            // The current folder is plain text, the others go back to that folder.
                            onClick: index === all.length - 1 ? undefined : () => goToCrumb(index - 1),
                        })
                    )}
                />
            </nav>
        )}
    </div>
);

/** Folder mode: New folder and why the open folder can't be picked on the left, Cancel and "Move here" on the right. */
const FolderFooter = ({
    folderSubmitLabel,
    blockedLabel,
    allowCreateFolder,
    canSubmit,
    canCreateFolder,
    startNewFolder,
    isPicking,
    submit,
    onClose,
}: FilePickerViewProps) => {
    return (
        <>
            <div className="flex flex-nowrap items-center gap-2 min-w-0">
                {allowCreateFolder && (
                    <Button shape="solid" color="weak" disabled={!canCreateFolder} onClick={startNewFolder}>
                        <span className="flex flex-nowrap items-center gap-2">
                            <IcFolderPlus className="shrink-0" />
                            {c('Action').t`New folder`}
                        </span>
                    </Button>
                )}
                {blockedLabel && <span className="color-danger px-2 text-ellipsis">{blockedLabel}</span>}
            </div>
            <div className="flex flex-nowrap items-center gap-2 shrink-0">
                <Button shape="solid" color="weak" onClick={onClose}>
                    {c('Action').t`Cancel`}
                </Button>
                <Button color="norm" disabled={!canSubmit} loading={isPicking} onClick={submit}>
                    {folderSubmitLabel}
                </Button>
            </div>
        </>
    );
};

export const FilePickerDesktopView = (props: FilePickerViewProps) => {
    const {
        title,
        path,
        changeLocation,
        selectedFiles,
        maxItems,
        removeSelected,
        clearSelection,
        submit,
        onClose,
        open,
        onExit,
        accept,
        uploadBlockedReason,
        uploadingCount,
        uploadProgress,
        isUploadDone,
        upload,
    } = props;
    const toggleRef = useRef<HTMLButtonElement>(null);
    const [isSelectedListOpen, setSelectedListOpen] = useState(false);
    const count = selectedFiles.length;
    const isListOpen = isSelectedListOpen && count > 0;
    const { locations } = props;
    const locationIndex = locations.indexOf(path.location);

    return (
        <ModalTwo open={open} onExit={onExit} onClose={onClose} size="xlarge">
            {/* Fixed 640px modal: only the list scrolls. */}
            <div className="flex flex-column flex-nowrap h-custom" style={{ '--h-custom': '40rem' }}>
                {/* Designer's request (Figma comment, Dec 2026): the close button sits a bit further left than in other
                    Proton modals, so its hover background has room above and on the right. ModalTwoHeader pulls it to
                    the corner for every modal; this override is for the picker only, until the design system decides. */}
                <ModalTwoHeader title={title} closeButtonProps={{ className: 'mr-2' }} />
                {/* The modal's own side margin, like its header and footer, so the tabs and list line up with
                    the title. */}
                <div className="flex-1 flex flex-column flex-nowrap" style={{ paddingInline: 'var(--margin)' }}>
                    {/* No tabs for a single location, like a move, which stays in the items' location. */}
                    {locations.length > 1 && (
                        <Tabs
                            variant="underline"
                            value={locationIndex}
                            onChange={(index) => changeLocation(locations[index])}
                            tabs={locations.map((location) => ({ title: getLocationLabel(location) }))}
                        />
                    )}
                    <NavBar {...props} />
                    {/* Above the list, not in it: the explorer's rows are virtual and take only items. */}
                    {props.isNamingFolder && (
                        <NewFolderRow
                            isCreating={props.isCreatingFolder}
                            getNameError={props.getFolderNameError}
                            onCreate={props.createFolder}
                            onCancel={props.cancelNewFolder}
                        />
                    )}
                    <FileList {...props} />
                </div>
                <ModalTwoFooter className="border-top border-weak pt-4">
                    {props.mode === 'folder' ? (
                        <FolderFooter {...props} />
                    ) : (
                        <>
                            <div className="flex flex-nowrap items-center gap-2">
                                {/* Like the Figma: Upload comes first, in the same style as "N selected". */}
                                <UploadButton
                                    accept={accept}
                                    multiple={props.multiple}
                                    blockedReason={uploadBlockedReason}
                                    uploadingCount={uploadingCount}
                                    progress={uploadProgress}
                                    isDone={isUploadDone}
                                    onUpload={upload}
                                />
                                {count > 0 && (
                                    <Button
                                        ref={toggleRef}
                                        color="weak"
                                        shape="solid"
                                        aria-expanded={isListOpen}
                                        onClick={() => setSelectedListOpen((value) => !value)}
                                    >
                                        {/* Gap and centring sit on this block `flex` span, the Button's own classes don't space its children. Not `inline-flex`: it would sit on the text baseline and make the button taller. */}
                                        <span className="flex flex-nowrap items-center gap-2">
                                            {getSelectedCountLabel(count)}
                                            {isListOpen ? (
                                                <IcChevronDown className="shrink-0" />
                                            ) : (
                                                <IcChevronUp className="shrink-0" />
                                            )}
                                        </span>
                                    </Button>
                                )}
                                {maxItems !== undefined && (
                                    <span className="color-weak px-2">
                                        {count > 0 ? getShortLimitLabel(maxItems) : getLimitLabel(maxItems)}
                                    </span>
                                )}
                            </div>
                            <div className="flex flex-nowrap items-center gap-2">
                                <Button shape="solid" color="weak" onClick={onClose}>
                                    {c('Action').t`Cancel`}
                                </Button>
                                <Button color="norm" disabled={count === 0} loading={props.isPicking} onClick={submit}>
                                    {getAddButtonLabel(count)}
                                </Button>
                            </div>
                        </>
                    )}
                </ModalTwoFooter>
            </div>
            <Dropdown
                isOpen={isListOpen}
                anchorRef={toggleRef}
                onClose={() => setSelectedListOpen(false)}
                originalPlacement="top-start"
                availablePlacements={['top-start']}
                // Dynamic height: the default keeps the height measured at opening, so removing files left an empty
                // area where the content's bottom scroll shadow showed.
                size={{ width: '21.25rem', maxWidth: '21.25rem', height: DropdownSizeUnit.Dynamic }}
                // Removing a file keeps the list open to remove more. A click outside still closes it, and
                // "Clear all" closes it by emptying it.
                autoClose={false}
                noCaret
            >
                <div className="flex flex-nowrap items-center pl-4 pr-2 py-1">
                    <span className="flex-1 text-semibold">{getSelectedCountLabel(count)}</span>
                    <Button shape="ghost" size="small" onClick={clearSelection}>
                        {c('Action').t`Clear all`}
                    </Button>
                </div>
                <SelectedFilesList files={selectedFiles} onRemove={removeSelected} />
            </Dropdown>
        </ModalTwo>
    );
};
