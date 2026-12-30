import { render, screen } from '@testing-library/react';

import { FileNameDisplay } from './FileNameDisplay';

describe('FileNameDisplay', () => {
    it('keeps the extension in the end part', () => {
        render(<FileNameDisplay text="quarterly-report.pdf" testId="filename" />);

        expect(screen.getByTestId('filename')).toHaveTextContent('quarterly-report.pdf');
        expect(screen.getByText('rt.pdf')).toBeInTheDocument();
    });

    it('strips bidirectional override characters', () => {
        const { container } = render(<FileNameDisplay text={'invoice\u202Efdp.exe'} />);

        expect(container.textContent).not.toContain('\u202E');
    });
});
