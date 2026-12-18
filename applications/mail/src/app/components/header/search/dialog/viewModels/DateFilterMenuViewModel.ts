import { c } from 'ttag';

import { getWeekStartsOn } from '@proton/shared/lib/date/date';
import { dateLocale } from '@proton/shared/lib/i18n';

import type { PublicOf } from '../../../../../viewModel/PublicOf';
import { ViewModel } from '../../../../../viewModel/ViewModel';
import { DateRangePickerViewModel } from './DateRangePickerViewModel';
import type { MenuItem } from './MenuViewModel';
import { MenuViewModel } from './MenuViewModel';
import type { SearchDatePreset, SearchDayRange } from './searchDates';
import { SEARCH_DATE_PRESETS, getSearchDatePresetName } from './searchDates';
import type { SearchClock } from './searchDialogSources';
import type { SearchFilter } from './searchFilters';

interface DateFilterMenuState {
    /** The presets, then Custom range…. */
    menu: PublicOf<MenuViewModel>;
    /** Set while the custom range picker shows in place of the presets. */
    picker: PublicOf<DateRangePickerViewModel> | undefined;
}

interface Dependencies {
    clock: SearchClock;
    /** The days of the Date pill already there, if they were picked in the custom range picker. */
    getDayRange: () => SearchDayRange | undefined;
    onPick: (filter: SearchFilter) => void;
    /** Closes the menu without adding a filter. */
    onCancel: () => void;
}

/**
 * The menu of the Date filter: date ranges relative to when the search runs, and Custom range…, which shows a picker
 * of From and To in place of them.
 */
export class DateFilterMenuViewModel extends ViewModel<DateFilterMenuState> {
    private readonly dependencies: Dependencies;

    constructor(dependencies: Dependencies) {
        const items: MenuItem[] = [
            ...SEARCH_DATE_PRESETS.map((preset) => {
                return { id: preset, label: getSearchDatePresetName(preset) };
            }),
            {
                id: 'customRange',
                label: c('Search filter').t`Custom range…`,
                icon: 'calendarDay',
                opensMenu: true,
                startsGroup: {},
            },
        ];
        super({
            menu: new MenuViewModel({
                items,
                onPick: (index) => {
                    this.pick(SEARCH_DATE_PRESETS[index]);
                },
            }),
            picker: undefined,
        });
        this.dependencies = dependencies;
    }

    /** Back from the custom range picker to the presets. Returns false on the presets. */
    back(): boolean {
        if (!this.state.picker) {
            return false;
        }
        this.update({ picker: undefined });
        return true;
    }

    /** The picker handles its own keys. */
    highlightNext() {
        if (!this.state.picker) {
            this.state.menu.highlightNext();
        }
    }

    highlightPrevious() {
        if (!this.state.picker) {
            this.state.menu.highlightPrevious();
        }
    }

    pickHighlighted() {
        if (!this.state.picker) {
            this.state.menu.pickHighlighted();
        }
    }

    /** A preset adds its Date filter; past the presets is Custom range…, which opens the picker. */
    private pick(preset: SearchDatePreset | undefined) {
        const { clock, getDayRange, onPick, onCancel } = this.dependencies;
        if (preset) {
            onPick({ kind: 'date', range: { preset } });
            return;
        }
        const picker = new DateRangePickerViewModel({
            now: clock.now(),
            weekStartsOn: getWeekStartsOn(dateLocale),
            initialRange: getDayRange(),
            onApply: (range) => {
                onPick({ kind: 'date', range });
            },
            onCancel,
        });
        this.update({ picker });
    }
}
