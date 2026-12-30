import { createRef } from 'react';

import { fireEvent, render, screen } from '@testing-library/react';

import { TextAreaWithCounter } from './TextAreaWithCounter';

describe('TextAreaWithCounter', () => {
    it('hides the counter by default and forwards the textarea ref and error', () => {
        const ref = createRef<HTMLTextAreaElement>();
        render(<TextAreaWithCounter ref={ref} value="abc" maxCharacterCount={3} error />);

        expect(ref.current).toBe(screen.getByRole('textbox'));
        expect(ref.current).toHaveAttribute('aria-invalid', 'true');
        expect(screen.queryByText('3/3')).not.toBeInTheDocument();
    });

    it('shows a controlled value that exceeds the limit and marks it invalid', () => {
        render(
            <TextAreaWithCounter
                value="abcd"
                maxCharacterCount={3}
                showCharacterCount
                counterPosition="bottom-left"
                characterCountClassName="custom-counter"
            />
        );

        expect(screen.getByRole('textbox')).toHaveAttribute('aria-invalid', 'true');
        expect(screen.getByText('4/3')).toHaveClass('text-left', 'color-danger', 'custom-counter');
    });

    it('forwards accepted changes to both handlers and rejects changes above the limit', () => {
        const onValue = vi.fn();
        const onChange = vi.fn();
        render(<TextAreaWithCounter maxCharacterCount={3} onValue={onValue} onChange={onChange} />);
        const textarea = screen.getByRole('textbox');

        expect(textarea).toHaveAttribute('maxlength', '3');
        fireEvent.change(textarea, { target: { value: 'abc' } });
        fireEvent.change(textarea, { target: { value: 'abcd' } });

        expect(onValue).toHaveBeenCalledExactlyOnceWith('abc');
        expect(onChange).toHaveBeenCalledTimes(1);
    });
});
