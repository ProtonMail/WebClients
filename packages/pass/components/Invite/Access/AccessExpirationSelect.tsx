import { type FC, useEffect, useMemo, useState } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { usePopperAnchor } from '@proton/atoms/Popper/usePopperAnchor';
import Dropdown from '@proton/components/components/dropdown/Dropdown';
import DropdownButton from '@proton/components/components/dropdown/DropdownButton';
import DropdownMenu from '@proton/components/components/dropdown/DropdownMenu';
import { DropdownSizeUnit } from '@proton/components/components/dropdown/utils';
import TimeInput from '@proton/components/components/input/TimeInput';
import { InputField as InputFieldTwo } from '@proton/components/components/v2/field/InputField';
import DateInputTwo from '@proton/components/components/v2/input/DateInputTwo';
import { IcCheckmark } from '@proton/icons/icons/IcCheckmark';

import type { MaybeNull } from '../../../types/utils';
import { UNIX_DAY, UNIX_HOUR, UNIX_WEEK } from '../../../utils/time/constants';
import { getEpoch } from '../../../utils/time/epoch';
import { epochToDate } from '../../../utils/time/format';
import { InlineFieldBox } from '../../Form/Field/Layout/InlineFieldBox';
import { DropdownMenuButton } from '../../Layout/Dropdown/DropdownMenuButton';

type ExpirationPreset = 'day' | 'week' | 'month';

const PRESET_DURATIONS: Record<ExpirationPreset, number> = {
    day: UNIX_DAY,
    week: UNIX_WEEK,
    month: UNIX_DAY * 30,
};

const getPresetLabel = (preset: ExpirationPreset) => {
    switch (preset) {
        case 'day':
            return c('Label').t`In 1 day`;
        case 'week':
            return c('Label').t`In 1 week`;
        case 'month':
            return c('Label').t`In 1 month`;
    }
};

type Props = {
    disabled?: boolean;
    mixed?: boolean;
    value: MaybeNull<number>;
    onChange: (value: MaybeNull<number>) => void;
};

const getDefaultTime = () => {
    const date = new Date();
    date.setHours(9, 0, 0, 0);
    return date;
};

const isSameCalendarDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

const combineDateAndTime = (date: Date, time: Date) =>
    new Date(date.getFullYear(), date.getMonth(), date.getDate(), time.getHours(), time.getMinutes());

/** Rounds up to the next `TimeInput` slot (its own default interval), so the
 * result lands comfortably in the future and matches a real selectable option. */
const roundUpToNextSlot = (date: Date, intervalMinutes = 30) => {
    const result = new Date(date);
    result.setSeconds(0, 0);
    result.setMinutes(result.getMinutes() + (intervalMinutes - (result.getMinutes() % intervalMinutes)));
    return result;
};

/** The API rejects an expiration less than an hour away. Rounding up to the
 * next slot leaves a margin for the time it takes to submit. */
export const getEarliestExpiration = () => roundUpToNextSlot(new Date((getEpoch() + UNIX_HOUR) * 1_000));

export const AccessExpirationSelect: FC<Props> = ({ disabled, mixed = false, value, onChange }) => {
    const { anchorRef, isOpen, close, toggle } = usePopperAnchor<HTMLButtonElement>();
    const [view, setView] = useState<'menu' | 'custom'>('menu');
    const [draftDate, setDraftDate] = useState<Date | undefined>();
    const [draftTime, setDraftTime] = useState<Date>(getDefaultTime);

    const earliest = getEarliestExpiration();
    const earliestDay = new Date(earliest.getFullYear(), earliest.getMonth(), earliest.getDate()).getTime();
    const minDate = useMemo(() => new Date(earliestDay), [earliestDay]);

    const isDraftOnEarliestDay = draftDate ? isSameCalendarDay(draftDate, earliest) : false;
    const isDraftValid = Boolean(draftDate && combineDateAndTime(draftDate, draftTime) >= earliest);

    const handleDraftDateChange = (date?: Date) => {
        setDraftDate(date);
        if (date && combineDateAndTime(date, draftTime) < earliest) setDraftTime(earliest);
    };

    const getLabel = () => {
        if (mixed) return c('Label').t`Mixed`;
        if (value) return epochToDate(value);
        return c('Label').t`Never`;
    };
    const label = getLabel();

    const handleClose = () => {
        setView('menu');
        close();
    };

    useEffect(() => {
        if (!isOpen) return;

        const handleClickOutside = (event: MouseEvent) => {
            const target = event.target as HTMLElement;
            if (anchorRef.current?.contains(target)) return;
            if (target.closest('.dropdown-content')) return;
            handleClose();
        };

        document.addEventListener('click', handleClickOutside, { capture: true });
        return () => document.removeEventListener('click', handleClickOutside, { capture: true });
    }, [isOpen]);

    const handlePresetClick = (preset: ExpirationPreset) => {
        onChange(getEpoch() + PRESET_DURATIONS[preset]);
        handleClose();
    };

    const handleClear = () => {
        onChange(null);
        handleClose();
    };

    const handleCustomClick = () => {
        const current = value ? new Date(value * 1_000) : undefined;
        setDraftDate(current);
        setDraftTime(current ?? getDefaultTime());
        setView('custom');
    };

    const handleConfirm = () => {
        if (!draftDate) return;
        onChange(Math.floor(combineDateAndTime(draftDate, draftTime).getTime() / 1_000));
        handleClose();
    };

    return (
        <InlineFieldBox label={c('Label').t`Access expires`} childrenClassName="justify-end min-w-0">
            <DropdownButton
                ref={anchorRef}
                onClick={toggle}
                isOpen={isOpen}
                hasCaret
                color="weak"
                shape="solid"
                size="small"
                className="min-w-0 max-w-full"
                disabled={disabled}
            >
                <span className="text-ellipsis">{label}</span>
            </DropdownButton>

            <Dropdown
                anchorRef={anchorRef}
                isOpen={isOpen}
                onClose={handleClose}
                autoClose={false}
                autoCloseOutside={false}
                size={{ width: '18rem', height: DropdownSizeUnit.Dynamic }}
            >
                {view === 'menu' ? (
                    <DropdownMenu>
                        <DropdownMenuButton
                            label={c('Label').t`Never`}
                            icon={!mixed && !value ? IcCheckmark : undefined}
                            onClick={handleClear}
                        />
                        <DropdownMenuButton label={getPresetLabel('day')} onClick={() => handlePresetClick('day')} />
                        <DropdownMenuButton label={getPresetLabel('week')} onClick={() => handlePresetClick('week')} />
                        <DropdownMenuButton
                            label={getPresetLabel('month')}
                            onClick={() => handlePresetClick('month')}
                        />
                        <DropdownMenuButton
                            label={c('Label').t`Custom date…`}
                            icon={!mixed && value ? IcCheckmark : undefined}
                            onClick={handleCustomClick}
                        />
                    </DropdownMenu>
                ) : (
                    <div className="p-4 flex flex-column gap-3">
                        <div>
                            <p className="text-bold m-0">{c('Title').t`Set expiration time`}</p>
                            <p className="color-weak text-sm m-0">{c('Info').t`When should members lose access?`}</p>
                        </div>

                        <div className="flex flex-nowrap gap-2">
                            <InputFieldTwo
                                as={DateInputTwo}
                                label={c('Label').t`Date`}
                                rootClassName="flex-1"
                                value={draftDate}
                                onChange={handleDraftDateChange}
                                min={minDate}
                                placeholder={c('Label').t`Select a date`}
                            />
                            <InputFieldTwo
                                as={TimeInput}
                                label={c('Label').t`Time`}
                                rootClassName="flex-1"
                                value={draftTime}
                                onChange={setDraftTime}
                                min={isDraftOnEarliestDay ? earliest : undefined}
                            />
                        </div>

                        <Button color="norm" shape="solid" onClick={handleConfirm} disabled={!isDraftValid}>
                            {value || mixed ? c('Action').t`Update` : c('Action').t`Set expiration time`}
                        </Button>

                        {(mixed || value !== null) && (
                            <Button color="danger" shape="solid" onClick={handleClear}>
                                {c('Action').t`Remove expiration date`}
                            </Button>
                        )}

                        <Button color="weak" shape="solid" onClick={handleClose}>
                            {c('Action').t`Cancel`}
                        </Button>
                    </div>
                )}
            </Dropdown>
        </InlineFieldBox>
    );
};
