import { useEffect, useRef, useState } from 'react';

import { useVirtualizer } from '@tanstack/react-virtual';
import { c, msgid } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { CircleLoader } from '@proton/atoms/CircleLoader/CircleLoader';
import { MiddleEllipsis } from '@proton/atoms/MiddleEllipsis/MiddleEllipsis';
import Dropdown from '@proton/components/components/dropdown/Dropdown';
import DropdownButton from '@proton/components/components/dropdown/DropdownButton';
import DropdownCaret from '@proton/components/components/dropdown/DropdownCaret';
import DropdownMenu from '@proton/components/components/dropdown/DropdownMenu';
import DropdownMenuButton from '@proton/components/components/dropdown/DropdownMenuButton';
import ModalTwo from '@proton/components/components/modalTwo/Modal';
import TimeIntl from '@proton/components/components/time/TimeIntl';
import { IcArrowDown } from '@proton/icons/icons/IcArrowDown';
import { IcArrowLeft } from '@proton/icons/icons/IcArrowLeft';
import { IcArrowRight } from '@proton/icons/icons/IcArrowRight';
import { IcArrowUp } from '@proton/icons/icons/IcArrowUp';
import { IcCheckmarkCircleFilled } from '@proton/icons/icons/IcCheckmarkCircleFilled';
import { IcChevronDown } from '@proton/icons/icons/IcChevronDown';
import { IcChevronRight } from '@proton/icons/icons/IcChevronRight';
import { IcChevronUp } from '@proton/icons/icons/IcChevronUp';
import { IcFolderPlus } from '@proton/icons/icons/IcFolderPlus';
import { rootFontSize } from '@proton/shared/lib/helpers/dom';
import clsx from '@proton/utils/clsx';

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
    FOLDER_PICKER_SORT_FIELDS,
    formatSize,
    getAddButtonLabel,
    getFolderCountLabel,
    getLocationLabel,
    getNoFoldersLabel,
    getNotSupportedLabel,
    getViewOnlyLabel,
    getPhoneLimitLabel,
    getSelectedCountLabel,
    getShortLimitLabel,
    getSortLabel,
} from './labels';
import type { FilePickerRow } from './useFilePickerModalState';
import { useHasMoreBelow } from './useHasMoreBelow';

// 44px touch targets, as in the Figma.
const TOUCH_TARGET = { '--w-custom': '2.75rem', '--h-custom': '2.75rem' };

// "Nov 22", through TimeIntl like the Drive explorer's dates.
const SHORT_DATE: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' };

const getRowDetails = (row: FilePickerRow, isFolderMode: boolean) => {
    if (row.type !== NodeType.Folder && !row.isSelectable) {
        return getNotSupportedLabel();
    }
    if (isFolderMode && row.isViewOnly) {
        return getViewOnlyLabel();
    }
    const size = row.type === NodeType.Folder ? '' : formatSize(row.size);
    return (
        <>
            {size && `${size} · `}
            <TimeIntl options={SHORT_DATE}>{row.modificationTime}</TimeIntl>
        </>
    );
};

const ROW_HEIGHT_REM = 3.75;

const PhoneRow = ({
    row,
    multiple,
    onOpen,
    onToggle,
    onLoadThumbnail,
    isFolderMode,
}: {
    row: FilePickerRow;
    multiple: boolean;
    onOpen: (row: FilePickerRow) => void;
    onToggle: (row: FilePickerRow) => void;
    onLoadThumbnail: (row: FilePickerRow) => void;
    isFolderMode: boolean;
}) => {
    const isFolder = row.type === NodeType.Folder;
    const isUnsupported = (!isFolder && !row.isSelectable) || (isFolderMode && row.isViewOnly);

    // Only rendered rows load their thumbnail: the virtual list renders the visible ones and a few around.
    // Loading again for the same file is free: the thumbnails store skips what it already has.
    useEffect(() => onLoadThumbnail(row), [row, onLoadThumbnail]);

    // The divider sits under the text only, inset past the icon like the Figma.
    const content = (
        <>
            <span className="flex items-center justify-center shrink-0">
                <FilePickerItemIcon type={row.type} mediaType={row.mediaType} revisionUid={row.revisionUid} size={5} />
            </span>
            <span className="flex-1 self-stretch flex flex-nowrap items-center gap-3 border-bottom border-weak pr-3">
                <span className="flex-1 flex flex-column flex-nowrap text-left">
                    {/* Shortened in the middle like on desktop, so the extension stays visible. */}
                    <MiddleEllipsis
                        text={row.name}
                        charsToDisplayEnd={isFolder ? 0 : getExtensionLength(row.name)}
                        displayTitle={false}
                        splitOnlyTooLong
                        className={clsx('text-lg', isUnsupported && 'opacity-50')}
                    />
                    <span className="color-weak flex flex-nowrap items-center gap-1">
                        {/* Like the Drive explorer's lock icon: the signature didn't verify. */}
                        {row.hasSignatureIssues && (
                            <SignatureIssueIcon type={row.type} className="shrink-0 color-danger" />
                        )}
                        <span className="text-ellipsis">{getRowDetails(row, isFolderMode)}</span>
                    </span>
                </span>
                {/* Fixed width, empty or not: the name is measured once per text, so selecting a row must not narrow it. */}
                <span
                    className="flex items-center justify-center shrink-0 w-custom"
                    style={{ '--w-custom': '1.25rem' }}
                >
                    {isFolder && <IcChevronRight size={5} />}
                    {row.isSelected && <IcCheckmarkCircleFilled size={5} className="color-primary" />}
                </span>
            </span>
        </>
    );

    const className = clsx(
        'flex flex-nowrap items-center gap-3 w-full min-h-custom pl-4',
        row.isSelected && 'bg-strong'
    );
    const style = { '--min-h-custom': `${ROW_HEIGHT_REM}rem` };

    if (isFolder) {
        return (
            <button type="button" className={className} style={style} onClick={() => onOpen(row)}>
                {content}
            </button>
        );
    }
    if (!row.isSelectable) {
        return (
            <div className={className} style={style} aria-disabled="true">
                {content}
            </div>
        );
    }
    return (
        <button
            type="button"
            role={multiple ? 'checkbox' : 'radio'}
            aria-checked={row.isSelected}
            disabled={row.isLimitReached}
            className={className}
            style={style}
            onClick={() => onToggle(row)}
        >
            {content}
        </button>
    );
};

export const FilePickerPhoneView = (props: FilePickerViewProps) => {
    const {
        path,
        listing,
        sort,
        multiple,
        maxItems,
        selectedFiles,
        canGoBack,
        canGoForward,
        goBack,
        goForward,
        changeLocation,
        changeSort,
        openFolder,
        toggleItem,
        loadRowThumbnail,
        accept,
        uploadBlockedReason,
        uploadingCount,
        uploadProgress,
        isUploadDone,
        upload,
        removeSelected,
        clearSelection,
        retry,
        submit,
        onClose,
        open,
        onExit,
        mode,
    } = props;
    const isFolderMode = mode === 'folder';
    const sortFields = isFolderMode ? FOLDER_PICKER_SORT_FIELDS : FILE_PICKER_SORT_FIELDS;
    const blockedLabel = props.blockedLabel;

    const locationRef = useRef<HTMLButtonElement>(null);
    const sortRef = useRef<HTMLButtonElement>(null);
    const [openMenu, setOpenMenu] = useState<'location' | 'sort' | null>(null);
    const [isSelectedListOpen, setSelectedListOpen] = useState(false);
    const count = selectedFiles.length;
    const isListOpen = isSelectedListOpen && count > 0;
    const SortArrow = sort.direction === 'asc' ? IcArrowUp : IcArrowDown;
    const sortLabel = getSortLabel(sort.field);
    const folderName = path.crumbs.at(-1)?.name;
    const rows = listing.status === 'error' ? [] : listing.rows;
    const isLoading = listing.status === 'loading';
    // Like the Drive explorer: while loading, a last row shows a loader under what is already listed.
    const hasLoadingRow = isLoading && rows.length > 0;
    const itemCount = listing.status === 'loaded' ? rows.length : undefined;
    const toggleMenu = (menu: 'location' | 'sort') => setOpenMenu(openMenu === menu ? null : menu);
    const scrollRef = useRef<HTMLDivElement>(null);
    const virtualizer = useVirtualizer({
        count: rows.length + (hasLoadingRow ? 1 : 0),
        getScrollElement: () => scrollRef.current,
        estimateSize: () => ROW_HEIGHT_REM * rootFontSize(),
        overscan: 10,
    });
    const hasMoreBelow = useHasMoreBelow(scrollRef, virtualizer.getTotalSize());

    return (
        <ModalTwo open={open} onExit={onExit} onClose={onClose} fullscreen>
            <div className="flex flex-column flex-nowrap h-full">
                <header
                    className="flex flex-nowrap items-center min-h-custom pl-1.5 pr-4"
                    style={{ '--min-h-custom': '3.25rem' }}
                >
                    <div className="flex flex-nowrap shrink-0 w-custom" style={{ '--w-custom': '6.25rem' }}>
                        <Button
                            icon
                            shape="ghost"
                            disabled={!canGoBack}
                            onClick={goBack}
                            className="w-custom h-custom"
                            style={TOUCH_TARGET}
                        >
                            <IcArrowLeft size={5} alt={c('Action').t`Back`} />
                        </Button>
                        <Button
                            icon
                            shape="ghost"
                            disabled={!canGoForward}
                            onClick={goForward}
                            className="w-custom h-custom"
                            style={TOUCH_TARGET}
                        >
                            <IcArrowRight size={5} alt={c('Action').t`Forward`} />
                        </Button>
                    </div>
                    <div className="flex-1 flex justify-center">
                        {props.locations.length > 1 ? (
                            <DropdownButton
                                ref={locationRef}
                                shape="ghost"
                                isOpen={openMenu === 'location'}
                                aria-haspopup="menu"
                                className="text-lg text-semibold max-w-full"
                                onClick={() => toggleMenu('location')}
                            >
                                {/* The caret sits in this block `flex` span with the label: `hasCaret` puts the flex on the
                                button, which doesn't lay out its children, so the ellipsis label pushed the caret below. */}
                                <span className="flex flex-nowrap items-center gap-1">
                                    <span className="text-ellipsis">{getLocationLabel(path.location)}</span>
                                    <DropdownCaret className="shrink-0" isOpen={openMenu === 'location'} />
                                </span>
                            </DropdownButton>
                        ) : (
                            // A single location, like a move, which stays in the items' location: no menu.
                            <span className="text-lg text-semibold text-ellipsis">
                                {getLocationLabel(path.location)}
                            </span>
                        )}
                    </div>
                    <div className="flex justify-end shrink-0 w-custom" style={{ '--w-custom': '5.625rem' }}>
                        <Button shape="ghost" color="norm" onClick={onClose} className="text-lg px-0">
                            {c('Action').t`Cancel`}
                        </Button>
                    </div>
                </header>

                <div
                    className="flex flex-nowrap items-center gap-2 min-h-custom px-4 border-bottom border-weak"
                    style={{ '--min-h-custom': '2.75rem' }}
                >
                    <span className="flex-1 text-ellipsis color-weak">
                        {folderName && <span className="text-semibold color-norm">{folderName}</span>}
                        {folderName && itemCount !== undefined && ' · '}
                        {itemCount !== undefined &&
                            (isFolderMode
                                ? getFolderCountLabel(itemCount)
                                : c('Drive picker').ngettext(
                                      msgid`${itemCount} item`,
                                      `${itemCount} items`,
                                      itemCount
                                  ))}
                    </span>
                    {/* Like the Drive explorer header: still loading, while the first items already show. */}
                    {hasLoadingRow && <CircleLoader className="shrink-0" />}
                    {/* Not in the Figma for phone: next to sort, as an icon, to keep the bottom bar for the selection. */}
                    {!isFolderMode && (
                        <UploadButton
                            isPhone
                            accept={accept}
                            multiple={props.multiple}
                            blockedReason={uploadBlockedReason}
                            uploadingCount={uploadingCount}
                            progress={uploadProgress}
                            isDone={isUploadDone}
                            onUpload={upload}
                        />
                    )}
                    <DropdownButton
                        ref={sortRef}
                        shape="solid"
                        color="weak"
                        size="small"
                        isOpen={openMenu === 'sort'}
                        aria-haspopup="menu"
                        aria-label={c('Action').t`Sort by ${sortLabel}`}
                        className="inline-flex flex-nowrap items-center gap-1"
                        onClick={() => toggleMenu('sort')}
                    >
                        {sortLabel}
                        <SortArrow className="shrink-0" />
                    </DropdownButton>
                </div>

                {/* Like the Figma, New folder is the first row; outside the virtual list, which takes only items. */}
                {props.allowCreateFolder &&
                    (props.isNamingFolder ? (
                        <NewFolderRow
                            isPhone
                            isCreating={props.isCreatingFolder}
                            getNameError={props.getFolderNameError}
                            onCreate={props.createFolder}
                            onCancel={props.cancelNewFolder}
                        />
                    ) : (
                        <button
                            type="button"
                            className={clsx(
                                'flex flex-nowrap items-center gap-3 w-full min-h-custom pl-4 color-primary',
                                !props.canCreateFolder && 'opacity-50'
                            )}
                            style={{ '--min-h-custom': `${ROW_HEIGHT_REM}rem` }}
                            disabled={!props.canCreateFolder}
                            onClick={props.startNewFolder}
                        >
                            <span className="flex items-center justify-center shrink-0">
                                <IcFolderPlus size={5} />
                            </span>
                            <span className="flex-1 self-stretch flex items-center border-bottom border-weak text-lg text-left">
                                {c('Action').t`New folder`}
                            </span>
                        </button>
                    ))}

                <div className="relative flex-1 flex flex-column flex-nowrap">
                    <div ref={scrollRef} className="relative flex-1 overflow-y-auto">
                        <FilePickerListState
                            listing={listing}
                            retry={retry}
                            emptyLabel={isFolderMode ? getNoFoldersLabel(props.hasHiddenItems) : undefined}
                        />
                        {rows.length > 0 && (
                            // Like the Drive explorer: only the visible rows, and a few around, are rendered.
                            <ul
                                className="unstyled m-0 relative h-custom"
                                style={{ '--h-custom': `${virtualizer.getTotalSize()}px` }}
                            >
                                {virtualizer.getVirtualItems().map((item) => {
                                    const row = rows[item.index];
                                    if (!row) {
                                        return (
                                            <li
                                                key="loading"
                                                ref={virtualizer.measureElement}
                                                data-index={item.index}
                                                className="absolute top-0 left-0 w-full flex justify-center py-4"
                                                style={{ transform: `translateY(${item.start}px)` }}
                                                aria-busy="true"
                                            >
                                                <CircleLoader />
                                            </li>
                                        );
                                    }
                                    return (
                                        <li
                                            key={row.uid}
                                            data-testid="file-picker-phone-row"
                                            ref={virtualizer.measureElement}
                                            data-index={item.index}
                                            className="absolute top-0 left-0 w-full"
                                            style={{ transform: `translateY(${item.start}px)` }}
                                        >
                                            <PhoneRow
                                                row={row}
                                                multiple={multiple}
                                                onOpen={openFolder}
                                                onToggle={toggleItem}
                                                onLoadThumbnail={loadRowThumbnail}
                                                isFolderMode={isFolderMode}
                                            />
                                        </li>
                                    );
                                })}
                            </ul>
                        )}
                    </div>
                    {/* Like the header shadow of the Drive explorer, but at the bottom: more rows are below. */}
                    {hasMoreBelow && <div className="file-picker-more-below" aria-hidden="true" />}
                </div>

                {isFolderMode ? (
                    <footer className="flex flex-column flex-nowrap gap-3 px-4 py-3 border-top border-weak bg-norm">
                        {blockedLabel && <span className="color-danger text-center">{blockedLabel}</span>}
                        <Button
                            color="norm"
                            size="large"
                            fullWidth
                            disabled={!props.canSubmit}
                            loading={props.isPicking}
                            onClick={submit}
                        >
                            {props.folderSubmitLabel}
                        </Button>
                    </footer>
                ) : (
                    <footer className="relative flex flex-column flex-nowrap gap-3 px-4 py-3 border-top border-weak bg-norm">
                        {isListOpen && (
                            // Dims everything above the bottom bar while the selected files are open.
                            <button
                                type="button"
                                className="file-picker-phone-scrim"
                                aria-label={c('Action').t`Hide selected files`}
                                onClick={() => setSelectedListOpen(false)}
                            />
                        )}
                        <div
                            className="flex flex-nowrap items-center gap-2 min-h-custom"
                            style={{ '--min-h-custom': '2.25rem' }}
                        >
                            {count > 0 && (
                                <Button
                                    pill
                                    shape="solid"
                                    color="weak"
                                    aria-expanded={isListOpen}
                                    onClick={() => setSelectedListOpen((value) => !value)}
                                >
                                    {/* Gap and centring sit on this block `flex` span, the Button's own classes don't space its children. Not `inline-flex`: it would sit on the text baseline and make the button taller. */}
                                    <span className="flex flex-nowrap items-center gap-1.5">
                                        {isListOpen ? c('Action').t`Hide` : getSelectedCountLabel(count)}
                                        {isListOpen ? (
                                            <IcChevronDown className="shrink-0" />
                                        ) : (
                                            <IcChevronUp className="shrink-0" />
                                        )}
                                    </span>
                                </Button>
                            )}
                            {maxItems !== undefined && (
                                <span className={clsx('color-weak', count > 0 && 'px-2')}>
                                    {count > 0 ? getShortLimitLabel(maxItems) : getPhoneLimitLabel(maxItems)}
                                </span>
                            )}
                            <span className="flex-1" />
                            {/* Clear sits next to the selection from the first pick, not only once the list is open. */}
                            {count > 0 && (
                                <Button shape="ghost" onClick={clearSelection}>
                                    {isListOpen ? c('Action').t`Clear all` : c('Action').t`Clear`}
                                </Button>
                            )}
                        </div>
                        {isListOpen && <SelectedFilesList files={selectedFiles} onRemove={removeSelected} isPhone />}
                        <Button
                            color="norm"
                            size="large"
                            fullWidth
                            disabled={count === 0}
                            loading={props.isPicking}
                            onClick={submit}
                        >
                            {getAddButtonLabel(count)}
                        </Button>
                    </footer>
                )}
            </div>

            <Dropdown
                isOpen={openMenu === 'location'}
                anchorRef={locationRef}
                onClose={() => setOpenMenu(null)}
                originalPlacement="bottom"
            >
                <DropdownMenu>
                    {props.locations.map((location) => (
                        <DropdownMenuButton
                            key={location}
                            className={clsx('text-left', location === path.location && 'text-semibold')}
                            aria-current={location === path.location}
                            onClick={() => {
                                changeLocation(location);
                                setOpenMenu(null);
                            }}
                        >
                            {getLocationLabel(location)}
                        </DropdownMenuButton>
                    ))}
                </DropdownMenu>
            </Dropdown>
            <Dropdown
                isOpen={openMenu === 'sort'}
                anchorRef={sortRef}
                onClose={() => setOpenMenu(null)}
                originalPlacement="bottom-end"
            >
                <DropdownMenu>
                    {sortFields.map((field) => (
                        <DropdownMenuButton
                            key={field}
                            className={clsx(
                                'text-left flex flex-nowrap items-center justify-space-between gap-2',
                                field === sort.field && 'text-semibold'
                            )}
                            onClick={() => {
                                changeSort(field);
                                setOpenMenu(null);
                            }}
                        >
                            {getSortLabel(field)}
                            {field === sort.field && <SortArrow />}
                        </DropdownMenuButton>
                    ))}
                </DropdownMenu>
            </Dropdown>
        </ModalTwo>
    );
};
