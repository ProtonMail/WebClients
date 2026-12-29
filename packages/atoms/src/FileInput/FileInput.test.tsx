// @vitest-environment jsdom
import { createRef } from 'react';

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { FileInput } from './FileInput';

const file = new File(['sample'], 'sample.txt', { type: 'text/plain' });

describe('FileInput', () => {
    it('provides the selected files before clearing the input so they can be selected again', async () => {
        const user = userEvent.setup();
        const ref = createRef<HTMLInputElement>();
        const onFiles = vi.fn();
        render(
            <FileInput
                ref={ref}
                multiple
                accept=".txt"
                onChange={({ currentTarget }) => onFiles(Array.from(currentTarget.files ?? []))}
            >
                Choose files
            </FileInput>
        );

        const input = screen.getByLabelText('Choose files');
        expect(ref.current).toBe(input);
        expect(input).toHaveAttribute('multiple');
        expect(input).toHaveAttribute('accept', '.txt');

        await user.upload(input, file);
        expect(input).toHaveValue('');
        await user.upload(input, file);
        expect(onFiles.mock.calls).toEqual([[[file]], [[file]]]);
    });

    it.each([{ disabled: true }, { loading: true }])('disables the native file input when %o', async (props) => {
        const user = userEvent.setup();
        const onChange = vi.fn();
        render(
            <FileInput {...props} onChange={onChange}>
                Choose files
            </FileInput>
        );

        const input = screen.getByLabelText(/^Choose files/);
        expect(input).toBeDisabled();
        await user.upload(input, file);
        expect(onChange).not.toHaveBeenCalled();
    });
});
