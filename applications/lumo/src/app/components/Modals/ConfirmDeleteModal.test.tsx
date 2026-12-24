import { render, screen } from '@testing-library/react';

import ConfirmDeleteModal from './ConfirmDeleteModal';

const props = { open: true, onClose: vi.fn(), onExit: vi.fn(), handleDelete: vi.fn() };

it('shows the full title and permanent deletion warning for one chat', () => {
    const conversationTitle = 'Planning ' + 'a'.repeat(200) + ' final draft';
    render(<ConfirmDeleteModal {...props} conversationTitle={conversationTitle} />);
    expect(document.body.textContent).toContain(conversationTitle);
    expect(screen.getByText(/This can't be undone/)).toBeTruthy();
});

it('uses the sidebar label for an untitled chat', () => {
    render(<ConfirmDeleteModal {...props} conversationTitle="   " />);
    expect(screen.getByText('Untitled chat')).toBeTruthy();
});

it('uses the selection count for multiple chats', () => {
    render(<ConfirmDeleteModal {...props} count={2} />);
    expect(screen.getByText('Are you sure you want to delete these 2 conversations?')).toBeTruthy();
});

it('keeps the delete-all confirmation', () => {
    render(<ConfirmDeleteModal {...props} deleteAll />);
    expect(screen.getByText('Are you sure you want to delete all conversations?')).toBeTruthy();
});
