import { fireEvent, render, screen } from '@testing-library/react';

import { Breadcrumb } from './Breadcrumb';

describe('Breadcrumb component', () => {
    const steps = ['todo', 'doing', 'done'];
    const currentStep = 1;
    it('should render all steps', () => {
        render(<Breadcrumb list={steps} current={currentStep} onClick={vi.fn()} />);

        expect(screen.getAllByRole('button')).toHaveLength(steps.length);
    });

    it('should mark the second step as active', () => {
        render(<Breadcrumb list={steps} current={currentStep} onClick={vi.fn()} />);

        const activeStep = screen.getByRole('button', { name: steps[currentStep] });
        expect(activeStep).toHaveAttribute('aria-current', 'step');
        expect(activeStep).toBeDisabled();
    });

    it('should select the first step', () => {
        const mockOnClick = vi.fn();
        render(<Breadcrumb list={steps} current={currentStep} onClick={mockOnClick} />);

        expect(mockOnClick).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole('button', { name: steps[0] }));
        expect(mockOnClick).toHaveBeenCalledExactlyOnceWith(0);
    });
});
