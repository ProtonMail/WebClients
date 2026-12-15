import { render, screen } from '@testing-library/react';

import { Portal } from './Portal';

describe('Portal', () => {
    it('renders into the document body by default', () => {
        render(
            <div data-testid="parent">
                <Portal>
                    <p>Portaled</p>
                </Portal>
            </div>
        );

        const content = screen.getByText('Portaled');

        expect(content.parentElement).toBe(document.body);
        expect(screen.getByTestId('parent')).not.toContainElement(content);
    });

    it('renders into the body of the document it is given', () => {
        const otherDocument = document.implementation.createHTMLDocument('Other window');

        render(
            <Portal ownerDocument={otherDocument}>
                <p>Portaled</p>
            </Portal>
        );

        expect(screen.queryByText('Portaled')).not.toBeInTheDocument();
        expect(otherDocument.body.textContent).toBe('Portaled');
    });
});
