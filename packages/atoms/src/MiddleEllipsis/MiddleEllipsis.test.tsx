import { render, screen } from '@testing-library/react';

import { MiddleEllipsis } from './MiddleEllipsis';

describe('MiddleEllipsis', () => {
    it('exposes the full text as one string without an aria-label', () => {
        const { container } = render(<MiddleEllipsis text="Attachment-0.png" />);

        expect(container.textContent).toBe('Attachment-0.png');
        expect(container.querySelector('[aria-label]')).toBeNull();
        expect(container.querySelector('[aria-hidden]')).toBeNull();
    });

    it('splits the text in a start and an end part', () => {
        render(<MiddleEllipsis text="Attachment-0.png" charsToDisplayEnd={6} />);

        expect(screen.getByText('Attachment')).toBeInTheDocument();
        expect(screen.getByText('-0.png')).toBeInTheDocument();
    });

    it('sets the title unless displayTitle is false', () => {
        const { rerender } = render(<MiddleEllipsis text="file.txt" />);
        expect(screen.getByTitle('file.txt')).toBeInTheDocument();

        rerender(<MiddleEllipsis text="file.txt" displayTitle={false} />);
        expect(screen.queryByTitle('file.txt')).toBeNull();
    });
});
