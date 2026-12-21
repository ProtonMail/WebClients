import { fireEvent, render, screen } from '@testing-library/react';
import { vi } from 'vitest';

import { MAIL_APP_NAME } from '@proton/shared/lib/constants';
import noop from '@proton/utils/noop';

import { FreeTrialImportStep } from './FreeTrialImportStep';

describe('FreeTrialImportStep', () => {
    it('should select "Connect and import" by default', () => {
        render(<FreeTrialImportStep onSubmit={noop} isLoading={false} />);

        screen.getByText(`Bring your Gmail into ${MAIL_APP_NAME}`);
        screen.getByText('Limited-time offer');
        screen.getByText('Unlocks free trial');
        expect((screen.getByLabelText(/Connect and import/) as HTMLInputElement).checked).toBe(true);
        expect((screen.getByLabelText(/Connect only/) as HTMLInputElement).checked).toBe(false);
    });

    it('should submit with the emails import when "Connect and import" is selected', () => {
        const onSubmit = vi.fn();
        render(<FreeTrialImportStep onSubmit={onSubmit} isLoading={false} />);

        fireEvent.click(screen.getByText('Continue with Google'));
        expect(onSubmit).toHaveBeenCalledWith(true);
    });

    it('should submit without the emails import when "Connect only" is selected', () => {
        const onSubmit = vi.fn();
        render(<FreeTrialImportStep onSubmit={onSubmit} isLoading={false} />);

        fireEvent.click(screen.getByLabelText(/Connect only/));
        fireEvent.click(screen.getByText('Continue with Google'));
        expect(onSubmit).toHaveBeenCalledWith(false);
    });

    it('should unlock the trial copy in days', () => {
        render(<FreeTrialImportStep onSubmit={noop} isLoading={false} />);

        expect(screen.getByText(/Unlocks 30 days of/)).toBeTruthy();
    });
});
