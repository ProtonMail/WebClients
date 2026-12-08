import { useEffect, useId } from 'react';

import { clsx } from 'clsx';
import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { usePopperAnchor } from '@proton/atoms/Popper/usePopperAnchor';
import Dropdown from '@proton/components/components/dropdown/Dropdown';
import DropdownButton from '@proton/components/components/dropdown/DropdownButton';
import DropdownMenu from '@proton/components/components/dropdown/DropdownMenu';
import DropdownMenuButton from '@proton/components/components/dropdown/DropdownMenuButton';

import { LumoIcon } from '../../../components/LumoIcon/LumoIcon';
import type { AllChatsFilterValue } from '../filterAllChatsConversations';
import { getAllChatsFilterOptions } from './allChatsHeaderOptions';

import '../AllChatsButtons.scss';

interface Props {
    filter: AllChatsFilterValue;
    onFilterChange: (value: AllChatsFilterValue) => void;
    excludedFilters?: AllChatsFilterValue[];
    className?: string;
}

/**
 * Filters use chips when there is room and a dropdown in narrow headers. Long translations wrap
 * the chips rather than scrolling them sideways, because Chrome can drop the first mouse click
 * after a wheel scroll inside a horizontal scroller.
 */
export const AllChatsFilterChips = ({ filter, onFilterChange, excludedFilters = [], className }: Props) => {
    const { anchorRef, isOpen, toggle, close } = usePopperAnchor<HTMLButtonElement>();
    const options = getAllChatsFilterOptions().filter((option) => {
        return !excludedFilters.includes(option.value);
    });

    const filterLabel = c('collider_2025:Label').t`Filter chats`;
    const selectedLabel = options.find(({ value }) => value === filter)?.label ?? filterLabel;
    const selectedLabelId = useId();

    useEffect(() => {
        const anchor = anchorRef.current;
        if (!isOpen || !anchor) {
            return;
        }

        // Close the portaled menu when the container query switches back to chips.
        const observer = new ResizeObserver(() => {
            if (!anchor.getClientRects().length) {
                close();
            }
        });
        observer.observe(anchor);
        return () => observer.disconnect();
    }, [anchorRef, isOpen, close]);

    return (
        <div className={clsx('min-w-0', className)}>
            <fieldset className="lumo-all-chats-header__filter-chips flex-wrap gap-2 min-w-0 m-0 p-0 border-none">
                <legend className="sr-only">{filterLabel}</legend>
                {options.map((option) => {
                    const isActive = option.value === filter;

                    return (
                        <Button
                            key={option.value}
                            shape="outline"
                            color="weak"
                            size="small"
                            pill
                            className={clsx(
                                'lumo-all-chats-header__filter-chip shrink-0 flex flex-nowrap items-center gap-1',
                                isActive && 'lumo-all-chats-header__filter-chip--active'
                            )}
                            aria-pressed={isActive}
                            onClick={() => {
                                onFilterChange(option.value);
                            }}
                        >
                            {isActive ? <LumoIcon name="Check" size={16} className="shrink-0" /> : null}
                            {option.label}
                        </Button>
                    );
                })}
            </fieldset>
            <div className="lumo-all-chats-header__filter-select">
                <DropdownButton
                    ref={anchorRef}
                    shape="outline"
                    color="weak"
                    size="small"
                    pill
                    hasCaret
                    isOpen={isOpen}
                    className="lumo-all-chats-header__filter-trigger max-w-full"
                    aria-label={filterLabel}
                    aria-describedby={selectedLabelId}
                    aria-haspopup="menu"
                    onClick={toggle}
                >
                    <span id={selectedLabelId} className="min-w-0 text-ellipsis">
                        {selectedLabel}
                    </span>
                </DropdownButton>
                <Dropdown
                    isOpen={isOpen}
                    anchorRef={anchorRef}
                    onClose={close}
                    originalPlacement="bottom-start"
                    noCaret
                >
                    <DropdownMenu role="menu" aria-label={filterLabel}>
                        {options.map(({ value, label }) => (
                            <DropdownMenuButton
                                key={value}
                                role="menuitemradio"
                                aria-checked={value === filter}
                                className="flex flex-nowrap items-center justify-space-between gap-2 text-left"
                                onClick={() => {
                                    onFilterChange(value);
                                    close();
                                }}
                            >
                                <span className="text-break">{label}</span>
                                {value === filter && (
                                    <LumoIcon name="Check" size={16} className="shrink-0" aria-hidden />
                                )}
                            </DropdownMenuButton>
                        ))}
                    </DropdownMenu>
                </Dropdown>
            </div>
        </div>
    );
};
