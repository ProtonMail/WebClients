import type { ReactNode } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import Checkbox from '@proton/components/components/input/Checkbox';

import { LumoIcon } from '../../../components/LumoIcon/LumoIcon';
import type { AllChatsFilterValue, AllChatsSortValue } from '../filterAllChatsConversations';
import { AllChatsBulkActionButtons } from './AllChatsBulkActionButtons';
import { AllChatsFilterChips } from './AllChatsFilterChips';
import { AllChatsSortMenu } from './AllChatsSortMenu';

import './AllChatsHeader.scss';

interface TitleProps {
    title: string;
    count: number;
    as?: 'h1' | 'h2';
}

/** Title with the chat count. Also used in the layout header on small screens. */
export const AllChatsTitle = ({ title, count, as: Heading = 'h1' }: TitleProps) => {
    return (
        <div className="flex flex-nowrap items-baseline gap-2 min-w-0">
            <Heading className="lumo-headline-small m-0 text-ellipsis">{title}</Heading>
            <span className="lumo-title-medium lumo-color-glyph-mid shrink-0">{count}</span>
        </div>
    );
};

interface Props {
    title: string;
    titleAs?: 'h1' | 'h2';
    /** False when the title is shown elsewhere, like the layout header on small screens. */
    showTitle: boolean;
    conversationCount: number;
    searchSlot?: ReactNode;
    isMobileLayout: boolean;

    filter: AllChatsFilterValue;
    onFilterChange: (value: AllChatsFilterValue) => void;
    excludedFilters?: AllChatsFilterValue[];
    sort: AllChatsSortValue;
    onSortChange: (value: AllChatsSortValue) => void;
    showSelectButton: boolean;
    onToggleSelectionMode: () => void;

    isSelectionMode: boolean;
    selectedCount: number;
    allSelected: boolean;
    someSelected: boolean;
    showSelectAll: boolean;
    onToggleSelectAll: () => void;
    onBulkDelete: () => void;
    onBulkFavorite: () => void;
    onBulkMove: (spaceId: string, projectName: string) => void;
    showBulkMove: boolean;
    canBulkMove: boolean;
    onCancelSelection: () => void;
}

export const AllChatsHeader = ({
    title,
    titleAs,
    showTitle,
    conversationCount,
    searchSlot,
    isMobileLayout,
    filter,
    onFilterChange,
    excludedFilters,
    sort,
    onSortChange,
    showSelectButton,
    onToggleSelectionMode,
    isSelectionMode,
    selectedCount,
    allSelected,
    someSelected,
    showSelectAll,
    onToggleSelectAll,
    onBulkDelete,
    onBulkFavorite,
    onBulkMove,
    showBulkMove,
    canBulkMove,
    onCancelSelection,
}: Props) => {
    const showTitleRow = showTitle || !!searchSlot;
    const selectLabel = c('collider_2025:Action').t`Select`;
    const doneLabel = c('collider_2025:Action').t`Done`;

    return (
        <div className="lumo-all-chats-header flex flex-column flex-nowrap shrink-0 gap-3 w-full mb-3">
            {showTitleRow ? (
                <div className="lumo-all-chats-header__title-row flex flex-nowrap gap-3">
                    {showTitle ? (
                        <div className="lumo-all-chats-header__title min-w-0 py-0.5">
                            <AllChatsTitle title={title} count={conversationCount} as={titleAs} />
                        </div>
                    ) : null}
                    {searchSlot && <div className="lumo-all-chats-header__search min-w-0">{searchSlot}</div>}
                </div>
            ) : null}

            <div
                className={`lumo-all-chats-header__toolbar flex items-center gap-2 ${isSelectionMode ? 'flex-wrap' : 'flex-nowrap'}`}
            >
                {isSelectionMode ? (
                    <>
                        <div className="flex flex-nowrap flex-auto items-center gap-3 min-w-0 pl-3">
                            {showSelectAll ? (
                                <Checkbox
                                    className="shrink-0"
                                    checked={allSelected}
                                    indeterminate={someSelected}
                                    onChange={onToggleSelectAll}
                                    aria-label={
                                        allSelected
                                            ? c('collider_2025:Action').t`Deselect all`
                                            : c('collider_2025:Action').t`Select all`
                                    }
                                />
                            ) : null}
                            <span className="min-w-0 text-ellipsis">
                                {c('collider_2025:Label').t`${selectedCount} selected`}
                            </span>
                        </div>
                        {/* Small screens put the actions in a bar at the bottom, in thumb reach. */}
                        {isMobileLayout ? null : (
                            <AllChatsBulkActionButtons
                                variant="toolbar"
                                disabled={selectedCount === 0}
                                showMove={showBulkMove}
                                canMove={canBulkMove}
                                onFavorite={onBulkFavorite}
                                onMove={onBulkMove}
                                onDelete={onBulkDelete}
                            />
                        )}
                        <Button
                            shape="outline"
                            color="weak"
                            size="small"
                            className="lumo-all-chats-header__action-button shrink-0"
                            aria-label={doneLabel}
                            title={doneLabel}
                            onClick={onCancelSelection}
                        >
                            <LumoIcon name="Check" size={16} className="lumo-all-chats-header__done-icon" aria-hidden />
                            <span className="lumo-all-chats-header__action-label">{doneLabel}</span>
                        </Button>
                    </>
                ) : (
                    <>
                        <AllChatsFilterChips
                            filter={filter}
                            onFilterChange={onFilterChange}
                            excludedFilters={excludedFilters}
                            className="flex-1"
                        />
                        <AllChatsSortMenu sort={sort} onSortChange={onSortChange} />
                        {showSelectButton ? (
                            <Button
                                shape="ghost"
                                size="small"
                                className="lumo-all-chats-header__action-button flex flex-nowrap shrink-0 items-center gap-2"
                                aria-label={selectLabel}
                                title={selectLabel}
                                onClick={onToggleSelectionMode}
                            >
                                <LumoIcon name="ListChecks" size={16} className="shrink-0" />
                                <span className="lumo-all-chats-header__action-label">{selectLabel}</span>
                            </Button>
                        ) : null}
                    </>
                )}
            </div>
        </div>
    );
};
