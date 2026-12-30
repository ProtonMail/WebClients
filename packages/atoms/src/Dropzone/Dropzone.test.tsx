import { fireEvent, render, screen } from '@testing-library/react';

import { Dropzone } from './Dropzone';

const file = new File(['content'], 'file.txt');
const dataTransfer = { types: ['Files'], files: [file], effectAllowed: 'all' };

const renderDropzone = (onDrop: (files: File[]) => void, disabled = false) => {
    render(
        <Dropzone onDrop={onDrop} disabled={disabled}>
            <div data-testid="target">Content</div>
        </Dropzone>
    );

    return screen.getByTestId('target');
};

describe('Dropzone', () => {
    it('shows the overlay while files are dragged over and passes the dropped files', () => {
        const onDrop = vi.fn();
        const target = renderDropzone(onDrop);

        fireEvent.dragEnter(target, { dataTransfer });
        expect(screen.getByText('Drop file here to upload')).toBeInTheDocument();

        fireEvent.drop(target, { dataTransfer });
        expect(onDrop).toHaveBeenCalledWith([file]);
        expect(screen.queryByText('Drop file here to upload')).toBeNull();
    });

    it('ignores drags without files', () => {
        const target = renderDropzone(vi.fn());

        fireEvent.dragEnter(target, { dataTransfer: { types: ['text/plain'] } });

        expect(screen.queryByText('Drop file here to upload')).toBeNull();
    });

    it('does nothing when disabled', () => {
        const onDrop = vi.fn();
        const target = renderDropzone(onDrop, true);

        fireEvent.dragEnter(target, { dataTransfer });
        fireEvent.drop(target, { dataTransfer });

        expect(screen.queryByText('Drop file here to upload')).toBeNull();
        expect(onDrop).not.toHaveBeenCalled();
    });
});
