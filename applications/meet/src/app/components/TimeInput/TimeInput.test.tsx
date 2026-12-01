import { useState } from 'react';

import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { enUS, fi } from 'date-fns/locale';

import { setDateLocales } from '@proton/shared/lib/i18n';
import { SETTINGS_TIME_FORMAT } from '@proton/shared/lib/interfaces/UserSettings';

import { TimeInput } from './TimeInput';

const OPTIONS = [
    { value: '10:00', label: '10:00' },
    { value: '11:45', label: '11:45' },
];

const renderTimeInput = (value: string, options: { value: string; label: string }[] = []) => {
    const onChange = vi.fn();
    render(
        <TimeInput
            aria-label="Start time"
            value={value}
            onChange={onChange}
            options={options}
            timeFormat={SETTINGS_TIME_FORMAT.H24}
        />
    );
    return { onChange, input: screen.getByRole('textbox', { name: 'Start time' }) };
};

describe('TimeInput', () => {
    afterEach(() => {
        setDateLocales({ dateLocale: enUS });
    });

    it.each([
        { typed: 'abc', reported: 'abc' },
        { typed: '25:99', reported: '25:99' },
        { typed: '14:30', reported: '14:30' },
        { typed: '2:30 PM', reported: '14:30' },
    ])('reports "$reported" when "$typed" is typed and the field is left', async ({ typed, reported }) => {
        const user = userEvent.setup();
        const { onChange, input } = renderTimeInput('10:00');

        await user.tab();
        await user.clear(input);
        await user.keyboard(typed);
        await user.tab();

        expect(onChange).toHaveBeenCalledTimes(1);
        expect(onChange).toHaveBeenCalledWith(reported);
    });

    it('reports a time typed the way a Finnish field shows it', async () => {
        setDateLocales({ dateLocale: fi });
        const user = userEvent.setup();
        const { onChange, input } = renderTimeInput('10:00');

        await user.tab();
        await user.clear(input);
        await user.keyboard('14.45');
        await user.tab();

        expect(onChange).toHaveBeenCalledWith('14:45');
    });

    it('reports an empty time when the field is cleared and left', async () => {
        const user = userEvent.setup();
        const { onChange, input } = renderTimeInput('10:00');

        await user.tab();
        await user.clear(input);
        await user.tab();

        expect(onChange).toHaveBeenCalledTimes(1);
        expect(onChange).toHaveBeenCalledWith('');
    });

    it('reports nothing when the field is left without an edit', async () => {
        const user = userEvent.setup();
        const { onChange } = renderTimeInput('10:00');

        await user.tab();
        await user.tab();

        expect(onChange).not.toHaveBeenCalled();
    });

    it('closes the time list and reports the typed time when the field is left with Tab', async () => {
        const user = userEvent.setup();
        const { onChange, input } = renderTimeInput('10:00', OPTIONS);

        await user.click(input);
        expect(screen.getByRole('button', { name: '11:45' })).toBeVisible();
        await user.clear(input);
        await user.keyboard('16:45');
        await user.tab();
        fireEvent.animationEnd(screen.getByRole('dialog'), { animationName: 'anime-dropdown-out-mouse' });

        expect(screen.queryByRole('button', { name: '11:45' })).not.toBeInTheDocument();
        expect(onChange).toHaveBeenCalledTimes(1);
        expect(onChange).toHaveBeenCalledWith('16:45');
    });

    it('shows the picked option and reports it once when the field is then left', async () => {
        const user = userEvent.setup();
        const onChange = vi.fn();
        const StatefulTimeInput = () => {
            const [value, setValue] = useState('10:00');
            return (
                <TimeInput
                    aria-label="Start time"
                    value={value}
                    onChange={(next) => {
                        onChange(next);
                        setValue(next);
                    }}
                    options={OPTIONS}
                    timeFormat={SETTINGS_TIME_FORMAT.H24}
                />
            );
        };
        render(<StatefulTimeInput />);
        const input = screen.getByRole('textbox', { name: 'Start time' });

        await user.click(input);
        await user.clear(input);
        await user.keyboard('16:45');
        await user.click(screen.getByRole('button', { name: '11:45' }));

        expect(input).toHaveFocus();
        expect(input).toHaveValue('11:45');

        await user.tab();

        expect(input).toHaveValue('11:45');
        expect(onChange).toHaveBeenCalledTimes(1);
        expect(onChange).toHaveBeenCalledWith('11:45');
    });

    it('keeps the field focused and the time list open when the list is pressed outside an option', async () => {
        const user = userEvent.setup();
        const { onChange, input } = renderTimeInput('10:00', OPTIONS);

        await user.click(input);
        const list = screen.getByRole('button', { name: '11:45' }).parentElement as HTMLElement;
        await user.pointer({ keys: '[MouseLeft]', target: list });

        expect(input).toHaveFocus();
        expect(screen.getByRole('button', { name: '11:45' })).toBeVisible();
        expect(onChange).not.toHaveBeenCalled();
    });

    it('shows a value that is not a time as it was typed', () => {
        const { input } = renderTimeInput('25:99');

        expect(input).toHaveValue('25:99');
    });
});
