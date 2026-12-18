import type { KeyboardEvent } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { ButtonGroup } from '@proton/components/components/button/ButtonGroup';
import clsx from '@proton/utils/clsx';

import type { PublicOf } from '../../../../viewModel/PublicOf';
import { useViewModel } from '../../../../viewModel/useViewModel';
import { SearchCalendar } from './SearchCalendar';
import { getPageStep } from './searchCalendarKeys';
import type { DateRangePickerViewModel } from './viewModels/DateRangePickerViewModel';

interface Props {
    id: string;
    picker: PublicOf<DateRangePickerViewModel>;
}

export const SearchDateRangePicker = ({ id, picker }: Props) => {
    useViewModel(picker);
    const { fields, canApply, calendar } = picker;

    // The calendar handles its own keys: these come from the rest of the picker
    const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
        const step = getPageStep(event);
        if (step) {
            event.preventDefault();
            event.stopPropagation();
            calendar.moveFocus(step);
            return;
        }
        // The arrow keys stay in the picker, rather than reaching the menu
        if (event.key.startsWith('Arrow')) {
            event.stopPropagation();
        }
    };

    return (
        // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- handles the keys of its calendar
        <div
            // eslint-disable-next-line jsx-a11y/prefer-tag-over-role -- a non-modal dialog inside the search popover
            role="dialog"
            aria-label={c('Label').t`Custom date range`}
            className="search-dialog-date-range"
            onKeyDown={handleKeyDown}
        >
            <div className="search-dialog-date-fields">
                <ButtonGroup shape="solid" color="weak" size="small" className="w-full">
                    {fields.map((field) => {
                        return (
                            <Button
                                key={field.field}
                                selected={field.isActive}
                                className="search-dialog-date-field"
                                aria-pressed={field.isActive}
                                aria-label={field.label}
                                onClick={() => {
                                    picker.selectField(field.field);
                                }}
                            >
                                {/* The placeholder is weak only off the highlighted toggle, whose background it lacks contrast on */}
                                <span
                                    className={clsx(
                                        'text-ellipsis',
                                        field.isPlaceholder && !field.isActive && 'color-weak'
                                    )}
                                >
                                    {field.text}
                                </span>
                            </Button>
                        );
                    })}
                </ButtonGroup>
            </div>
            <SearchCalendar id={id} calendar={calendar} />
            <hr className="search-dialog-menu-separator" />
            <div className="search-dialog-date-actions">
                <Button
                    shape="outline"
                    onClick={() => {
                        picker.cancel();
                    }}
                >{c('Action').t`Cancel`}</Button>
                <Button
                    color="norm"
                    disabled={!canApply}
                    onClick={() => {
                        picker.apply();
                    }}
                >{c('Action').t`Apply`}</Button>
            </div>
        </div>
    );
};
