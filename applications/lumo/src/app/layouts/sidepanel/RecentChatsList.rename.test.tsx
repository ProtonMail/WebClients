import { MemoryRouter } from 'react-router-dom';

import { fireEvent, render, screen } from '@testing-library/react';

import type { Conversation } from '../../types';
import { ConversationListItem } from './RecentChatsList';

vi.mock('../../redux/hooks', () => ({ useLumoDispatch: () => vi.fn() }));
vi.mock('../../hooks/useLumoFlags', () => ({ useLumoFlags: () => ({ moveToProject: false }) }));
vi.mock('../../hooks/useIsLumoSmallScreen', () => ({ useIsLumoSmallScreen: () => ({ isSmallScreen: true }) }));
vi.mock('../../hooks/useIsTouchDevice', () => ({ useIsTouchDevice: () => true }));
vi.mock('../../hooks/useIsConversationGenerating', () => ({ useIsConversationGenerating: () => false }));
vi.mock('../../hooks/useConversationStar', () => ({
    useConversationStar: () => ({ handleStarToggle: vi.fn(), showFavoritesUpsellModal: false, isStarred: false }),
}));
vi.mock('../../providers/ConversationAttentionProvider', () => ({ useConversationAttention: () => undefined }));
vi.mock('../../providers/IsGuestProvider', () => ({ useIsGuest: () => false }));
vi.mock('../../util/telemetry', () => ({ sendConversationEditTitleEvent: vi.fn() }));
// Follow-up flows of the other menu options; they need the full app context and are never opened here.
vi.mock('./ConversationExpirationIndicator', () => ({ ConversationExpirationIndicator: () => null }));
vi.mock('./ConversationDeleteFlow', () => ({ ConversationDeleteFlow: () => null }));
vi.mock('../../components/Guest/FavoritesUpsellPrompt', () => ({ default: () => null }));
vi.mock('../../components/Modals/ConversationExportModal/ConversationExportModal', () => ({
    ConversationExportModal: () => null,
}));
vi.mock('../../features/projects/modals/MoveToProjectModal', () => ({ MoveToProjectModal: () => null }));

const conversation = { id: 'conversation-1', spaceId: 'space-1', title: 'Trip to Lisbon' } as Conversation;

describe('renaming a recent chat from its menu', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    // iOS only raises the keyboard for a focus made while the tap is still being handled.
    it('has the title field focused, with the whole title selected, by the time the tap on Rename is handled', () => {
        render(
            <MemoryRouter>
                <ul>
                    <ConversationListItem conversation={conversation} isSelected={false} showDropdown />
                </ul>
            </MemoryRouter>
        );
        fireEvent.click(screen.getByRole('button', { name: 'More options' }));
        const renameOption = screen.getByRole('button', { name: 'Rename' });

        fireEvent.mouseDown(renameOption);
        fireEvent.mouseUp(renameOption);
        fireEvent.click(renameOption);

        const titleField = screen.getByRole<HTMLInputElement>('textbox', { name: 'Rename chat' });
        expect(document.activeElement).toBe(titleField);
        expect([titleField.selectionStart, titleField.selectionEnd]).toEqual([0, 'Trip to Lisbon'.length]);
    });

    // Closed from the keyboard, the menu hands focus back to the button that opened it; a tap skips that.
    it.each(['Enter', ' '])('keeps the title field focused when Rename is chosen with the %j key', (key) => {
        render(
            <MemoryRouter>
                <ul>
                    <ConversationListItem conversation={conversation} isSelected={false} showDropdown />
                </ul>
            </MemoryRouter>
        );
        const moreOptions = screen.getByRole('button', { name: 'More options' });
        moreOptions.focus();
        fireEvent.keyDown(moreOptions, { key });
        fireEvent.click(moreOptions);
        const renameOption = screen.getByRole('button', { name: 'Rename' });

        fireEvent.keyDown(renameOption, { key });
        fireEvent.click(renameOption);

        expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Rename chat' }));
    });

    it('scrolls the title field back into view when the keyboard shrinks the list it is in', () => {
        const scrollIntoView = vi.spyOn(Element.prototype, 'scrollIntoView');
        const observed = new Map<Element, ResizeObserverCallback>();
        vi.stubGlobal(
            'ResizeObserver',
            class {
                constructor(private callback: ResizeObserverCallback) {}
                observe = (target: Element) => observed.set(target, this.callback);
                disconnect = vi.fn();
            }
        );
        render(
            <MemoryRouter>
                <div data-testid="scrolling-list" style={{ overflowY: 'auto' }}>
                    <ul>
                        <ConversationListItem conversation={conversation} isSelected={false} showDropdown />
                    </ul>
                </div>
            </MemoryRouter>
        );
        fireEvent.click(screen.getByRole('button', { name: 'More options' }));
        fireEvent.click(screen.getByRole('button', { name: 'Rename' }));
        const notifyListResized = observed.get(screen.getByTestId('scrolling-list'));
        expect(notifyListResized).toBeDefined();

        notifyListResized!([], {} as ResizeObserver);

        const titleField = screen.getByRole('textbox', { name: 'Rename chat' });
        expect(scrollIntoView.mock.contexts).toEqual([titleField]);
    });
});
