import { fireEvent, render, screen } from '@testing-library/react';
import { vi } from 'vitest';

import { MAIL_APP_NAME } from '@proton/shared/lib/constants';
import noop from '@proton/utils/noop';

import FreeTrialBYOEModal from './FreeTrialBYOEModal';

describe('FreeTrialBYOEModal', () => {
    it('should select "Connect and import" by default', () => {
        render(<FreeTrialBYOEModal onSubmit={noop} isLoading={false} open />);

        screen.getByText(`Bring your Gmail into ${MAIL_APP_NAME}`);
        screen.getByText('Limited-time offer');
        screen.getByText('Free trial');
        expect((screen.getByLabelText(/Connect and import/) as HTMLInputElement).checked).toBe(true);
        expect((screen.getByLabelText(/Connect only/) as HTMLInputElement).checked).toBe(false);
    });

    it('should submit with the emails import when "Connect and import" is selected', () => {
        const onSubmit = vi.fn();
        render(<FreeTrialBYOEModal onSubmit={onSubmit} isLoading={false} open />);

        fireEvent.click(screen.getByText('Continue with Google'));
        expect(onSubmit).toHaveBeenCalledWith(true);
    });

    it('should submit without the emails import when "Connect only" is selected', () => {
        const onSubmit = vi.fn();
        render(<FreeTrialBYOEModal onSubmit={onSubmit} isLoading={false} open />);

        fireEvent.click(screen.getByLabelText(/Connect only/));
        fireEvent.click(screen.getByText('Continue with Google'));
        expect(onSubmit).toHaveBeenCalledWith(false);
    });
});
