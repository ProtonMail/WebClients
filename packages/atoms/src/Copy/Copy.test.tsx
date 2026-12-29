import { createRef } from 'react';

import { fireEvent, render, screen } from '@testing-library/react';

import { copyDomToClipboard, textToClipboard } from '@proton/shared/lib/helpers/browser';

import { Copy } from './Copy';

vi.mock('@proton/shared/lib/helpers/browser', () => ({
    copyDomToClipboard: vi.fn(),
    textToClipboard: vi.fn(),
}));

it('copies text, forwards the button ref and calls onCopy', () => {
    const ref = createRef<HTMLButtonElement>();
    const onCopy = vi.fn();
    render(<Copy ref={ref} value="Example text" tooltipText="Copy snippet" onCopy={onCopy} />);

    const button = screen.getByRole('button', { name: 'Copy snippet' });
    expect(ref.current).toBe(button);
    fireEvent.click(button);

    expect(textToClipboard).toHaveBeenCalledWith('Example text', button);
    expect(onCopy).toHaveBeenCalledOnce();
});

it('passes an element to the HTML clipboard helper', () => {
    const paragraph = document.createElement('p');
    paragraph.textContent = 'Formatted text';
    render(<Copy value={paragraph}>Copy HTML</Copy>);

    fireEvent.click(screen.getByRole('button', { name: 'Copy HTML' }));

    expect(copyDomToClipboard).toHaveBeenCalledWith(paragraph);
});
