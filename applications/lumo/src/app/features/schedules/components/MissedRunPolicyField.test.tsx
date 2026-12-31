import { fireEvent, render, screen } from '@testing-library/react';

import { MissedRunPolicyField } from './MissedRunPolicyField';

test('defaults to Skip and lets the user select either missed-run policy', () => {
    const onChange = vi.fn();
    const { rerender } = render(<MissedRunPolicyField onChange={onChange} />);
    expect(screen.getByRole('group', { name: 'Missed runs' })).toBeInTheDocument();
    const skip = screen.getByRole('radio', { name: 'Skip' });
    const runOnce = screen.getByRole('radio', { name: 'Run once' });
    expect(skip).toBeChecked();
    expect(skip).toHaveAccessibleDescription('Skip missed runs and wait for the next scheduled time.');
    fireEvent.click(runOnce);
    expect(onChange).toHaveBeenLastCalledWith('run_once');
    rerender(<MissedRunPolicyField value="run_once" onChange={onChange} />);
    expect(runOnce).toBeChecked();
    expect(runOnce).toHaveAccessibleDescription('Run the task once when Lumo is available again');
    fireEvent.click(skip);
    expect(onChange).toHaveBeenLastCalledWith('skip');
});
