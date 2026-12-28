import { createRef } from 'react';

import { fireEvent, render } from '@testing-library/react';
import { vi } from 'vitest';

import { TextArea } from './TextArea';

describe('TextArea', () => {
    it('forwards the ref and renders a fixed number of rows by default', () => {
        const ref = createRef<HTMLTextAreaElement>();
        const { getByRole } = render(<TextArea ref={ref} rows={3} error />);
        const textarea = getByRole('textbox');

        expect(ref.current).toBe(textarea);
        expect(textarea).toHaveAttribute('rows', '3');
        expect(textarea).toHaveAttribute('aria-invalid', 'true');
    });

    it('notifies callers of changes unless disableChange is set', () => {
        const onChange = vi.fn();
        const onValue = vi.fn();
        const { getByRole, rerender } = render(<TextArea onChange={onChange} onValue={onValue} />);
        const textarea = getByRole('textbox');

        fireEvent.change(textarea, { target: { value: 'Message' } });
        expect(onChange).toHaveBeenCalledTimes(1);
        expect(onValue).toHaveBeenCalledWith('Message');

        rerender(<TextArea disableChange onChange={onChange} onValue={onValue} />);
        fireEvent.change(textarea, { target: { value: 'Edited message' } });
        expect(onChange).toHaveBeenCalledTimes(1);
        expect(onValue).toHaveBeenCalledTimes(1);
    });

    it('keeps auto-grown rows within the configured bounds as the value changes', () => {
        const style = { lineHeight: '20px' };
        const { getByRole, rerender } = render(<TextArea autoGrow minRows={2} rows={5} style={style} value="Short" />);
        const textarea = getByRole('textbox');
        const scrollHeight = vi.spyOn(textarea, 'scrollHeight', 'get');
        // happy-dom returns the rows attribute as a string, but browsers return a number.
        const rows = vi.spyOn(textarea as HTMLTextAreaElement, 'rows', 'get');
        rows.mockImplementation(() => Number(textarea.getAttribute('rows')));

        try {
            expect(textarea).toHaveAttribute('rows', '2');

            scrollHeight.mockReturnValue(80);
            rerender(<TextArea autoGrow minRows={2} rows={5} style={style} value="Longer" />);
            expect(textarea).toHaveAttribute('rows', '4');

            rerender(<TextArea autoGrow minRows={2} rows={5} style={style} value="Still four rows" />);
            expect(textarea).toHaveAttribute('rows', '4');

            scrollHeight.mockReturnValue(200);
            rerender(<TextArea autoGrow minRows={2} rows={5} style={style} value="Longest" />);
            expect(textarea).toHaveAttribute('rows', '5');

            scrollHeight.mockReturnValue(20);
            rerender(<TextArea autoGrow minRows={2} rows={5} style={style} value="Short again" />);
            expect(textarea).toHaveAttribute('rows', '2');
        } finally {
            rows.mockRestore();
            scrollHeight.mockRestore();
        }
    });
});
