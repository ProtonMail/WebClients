import type { ReactNode } from 'react';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';

import { configureStore } from '@reduxjs/toolkit';
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';

import { ProtonStoreContext } from '@proton/react-redux-store/ProtonStoreContext';

import { ConversationHeader } from '../../components/Conversation/messageChain/ConversationHeader';
import { useProjectActions } from '../../features/projects/hooks/useProjectActions';
import { useConversationRename } from '../../hooks/useConversationRename';
import { GhostChatProvider } from '../../providers/GhostChatProvider';
import { IsGuestProvider } from '../../providers/IsGuestProvider';
import { SidebarProvider } from '../../providers/SidebarProvider';
import { rootReducer } from '../../redux/rootReducer';
import { addConversation } from '../../redux/slices/core/conversations';

const conversation = {
    id: 'chat',
    spaceId: 'space',
    title: '',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
};

function setup() {
    const store = configureStore({ reducer: rootReducer });
    const wrapper = ({ children }: { children: ReactNode }) => (
        <Provider store={store} context={ProtonStoreContext}>
            <MemoryRouter>
                <IsGuestProvider isGuest>
                    <GhostChatProvider>
                        <SidebarProvider>{children}</SidebarProvider>
                    </GhostChatProvider>
                </IsGuestProvider>
            </MemoryRouter>
        </Provider>
    );
    return { store, wrapper };
}

it('starts a project conversation without storing the translated label', () => {
    const { store, wrapper } = setup();
    const { result } = renderHook(useProjectActions, { wrapper });
    const id = result.current.createConversationInProject('project');
    expect(store.getState().conversations[id].title).toBe('');
});

it.each(['', 'Winter trip'])('keeps the original title "%s" when the sidebar rename is blank', (title) => {
    const { store, wrapper } = setup();
    const chat = { ...conversation, title };
    store.dispatch(addConversation(chat));
    const { result } = renderHook(() => useConversationRename(chat), { wrapper });
    act(() => result.current.setDraftTitle('   '));
    act(() => result.current.commitRename());
    expect(store.getState().conversations[chat.id].title).toBe(title);
});

it('leaves a padded title untouched when the header editor loses focus without edits', () => {
    const { store, wrapper } = setup();
    const chat = { ...conversation, title: '  Winter trip  ' };
    store.dispatch(addConversation(chat));
    render(<ConversationHeader conversation={chat} messageChain={[]} />, { wrapper });
    fireEvent.click(screen.getByRole('button', { name: 'Winter trip' }));
    fireEvent.blur(screen.getByRole('textbox', { name: 'Edit conversation title' }));
    expect(store.getState().conversations[chat.id].title).toBe(chat.title);
});

it('shows the fallback only in the header, leaving the editor empty until a title is supplied', () => {
    const { store, wrapper } = setup();
    store.dispatch(addConversation(conversation));
    render(<ConversationHeader conversation={conversation} messageChain={[]} />, { wrapper });
    fireEvent.click(screen.getByRole('button', { name: 'New chat' }));
    const input = screen.getByRole('textbox', { name: 'Edit conversation title' });
    expect(input).toHaveValue('');
    fireEvent.change(input, { target: { value: '   ' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(store.getState().conversations[conversation.id].title).toBe('');

    fireEvent.click(screen.getByRole('button', { name: 'New chat' }));
    const editor = screen.getByRole('textbox', { name: 'Edit conversation title' });
    fireEvent.change(editor, { target: { value: 'Winter trip' } });
    fireEvent.keyDown(editor, { key: 'Enter' });
    expect(store.getState().conversations[conversation.id].title).toBe('Winter trip');
});
