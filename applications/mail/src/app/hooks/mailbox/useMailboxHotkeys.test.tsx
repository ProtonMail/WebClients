import { renderHook } from '@testing-library/react';

import type { HotkeyTuple } from '@proton/hooks/useHotkeys';
import { MAILBOX_LABEL_IDS } from '@proton/shared/lib/constants';
import { MARK_AS_STATUS } from '@proton/shared/lib/mail/constants';

import { MoveAllType } from '../actions/move/useMoveAllToFolder';
import type { MailboxHotkeysContext, MailboxHotkeysHandlers } from './useMailboxHotkeys';
import { useMailboxHotkeys } from './useMailboxHotkeys';

let mockHandlers: HotkeyTuple[] = [];
let mockSelectAll = false;
let mockElementID: string | undefined;
const mockApplyLocation = vi.fn();
const mockGetElementsFromIDs = vi.fn((ids: string[]) => ids.map((ID) => ({ ID })));

vi.mock('@proton/hooks/useHotkeys', () => ({
    useHotkeys: (_ref: unknown, handlers: HotkeyTuple[]) => {
        mockHandlers = handlers;
    },
}));
vi.mock('react-router-dom', () => ({ useHistory: () => ({ push: vi.fn(), location: {} }) }));
vi.mock('@proton/mail/store/mailSettings/hooks', () => ({
    useMailSettings: () => [{ Shortcuts: 1, ViewLayout: 0 }],
}));
vi.mock('../useSelectAll', () => ({ useSelectAll: () => ({ selectAll: mockSelectAll }) }));
vi.mock('./useElements', () => ({ useGetElementsFromIDs: () => mockGetElementsFromIDs }));
vi.mock('./useFolderNavigationHotkeys', () => ({ useFolderNavigationHotkeys: () => [] }));
vi.mock('../actions/applyLocation/useApplyLocation', () => ({
    useApplyLocation: () => ({ applyLocation: mockApplyLocation }),
}));
vi.mock('../../store/hooks', () => ({ useMailSelector: () => mockElementID }));

const getHandler = (...key: string[]) => {
    const tuple = mockHandlers.find((h) => {
        const k = h[0];
        return Array.isArray(k) ? k.join('+') === key.join('+') : key.length === 1 && k === key[0];
    });
    return tuple![1] as (e: KeyboardEvent) => Promise<void>;
};

const event = { stopPropagation: vi.fn(), preventDefault: vi.fn() } as unknown as KeyboardEvent;

const setup = (labelID: string, checkedIDs: string[] = []) => {
    const refs = {
        markAsRef: { current: vi.fn() },
        moveAllRef: { current: vi.fn() },
        deleteAllRef: { current: vi.fn() },
        deleteSelectionRef: { current: vi.fn() },
        commanderRef: { current: vi.fn() },
    };
    const context = {
        labelID,
        elementIDs: [],
        checkedIDs,
        selectedIDs: [],
        columnLayout: true,
        isMessageOpening: false,
        location: {},
        labelDropdownToggleRefProps: { current: null },
        moveDropdownToggleRefProps: { current: null },
        ...refs,
    } as unknown as MailboxHotkeysContext;
    const handlers = { handleCheckAll: vi.fn(), handleBack: vi.fn() } as unknown as MailboxHotkeysHandlers;
    renderHook(() => useMailboxHotkeys(context, handlers));
    return refs;
};

describe('useMailboxHotkeys', () => {
    beforeEach(() => {
        mockSelectAll = false;
        mockElementID = 'focused';
        vi.clearAllMocks();
    });

    it.each([
        ['U', MARK_AS_STATUS.UNREAD],
        ['R', MARK_AS_STATUS.READ],
    ])('%s calls markAs with the select all flag', async (key, status) => {
        mockSelectAll = true;
        const refs = setup(MAILBOX_LABEL_IDS.INBOX);
        await getHandler(key)(event);
        expect(refs.markAsRef.current).toHaveBeenCalledWith(expect.objectContaining({ status, selectAll: true }));
    });

    it.each(['U', 'R'])('%s passes selectAll false when select all is off', async (key) => {
        const refs = setup(MAILBOX_LABEL_IDS.INBOX);
        await getHandler(key)(event);
        expect(refs.markAsRef.current).toHaveBeenCalledWith(expect.objectContaining({ selectAll: false }));
    });

    it.each(['U', 'R'])('%s marks the checked elements rather than the focused one', async (key) => {
        const refs = setup(MAILBOX_LABEL_IDS.INBOX, ['c1', 'c2']);
        await getHandler(key)(event);
        expect(refs.markAsRef.current).toHaveBeenCalledWith(
            expect.objectContaining({ elements: [{ ID: 'c1' }, { ID: 'c2' }] })
        );
    });

    it.each(['U', 'R'])('%s does nothing without elements', async (key) => {
        mockElementID = undefined;
        const refs = setup(MAILBOX_LABEL_IDS.INBOX);
        await getHandler(key)(event);
        expect(refs.markAsRef.current).not.toHaveBeenCalled();
    });

    it.each(['A', 'I', 'S', 'T'])('%s moves all only when select all is on', async (key) => {
        const refs = setup(MAILBOX_LABEL_IDS.INBOX);
        await getHandler(key)(event);
        expect(refs.moveAllRef.current).not.toHaveBeenCalled();
        expect(mockApplyLocation).toHaveBeenCalledTimes(1);

        mockSelectAll = true;
        const refs2 = setup(MAILBOX_LABEL_IDS.INBOX);
        await getHandler(key)(event);
        expect(refs2.moveAllRef.current).toHaveBeenCalledWith(expect.objectContaining({ type: MoveAllType.selectAll }));
    });

    it.each([
        MAILBOX_LABEL_IDS.TRASH,
        MAILBOX_LABEL_IDS.SPAM,
        MAILBOX_LABEL_IDS.DRAFTS,
        MAILBOX_LABEL_IDS.ALL_DRAFTS,
        MAILBOX_LABEL_IDS.SENT,
        MAILBOX_LABEL_IDS.ALL_SENT,
    ])('Meta+Backspace in %s deletes selection or all', async (labelID) => {
        const refs = setup(labelID);
        await getHandler('Meta', 'Backspace')(event);
        expect(refs.deleteSelectionRef.current).toHaveBeenCalledWith(['focused'], expect.anything());
        expect(refs.deleteAllRef.current).not.toHaveBeenCalled();

        mockSelectAll = true;
        const refs2 = setup(labelID);
        await getHandler('Meta', 'Backspace')(event);
        expect(refs2.deleteAllRef.current).toHaveBeenCalledTimes(1);
        expect(refs2.deleteSelectionRef.current).not.toHaveBeenCalled();
    });

    it('Meta+Backspace does nothing in inbox', async () => {
        const refs = setup(MAILBOX_LABEL_IDS.INBOX);
        await getHandler('Meta', 'Backspace')(event);
        expect(refs.deleteSelectionRef.current).not.toHaveBeenCalled();
        expect(refs.deleteAllRef.current).not.toHaveBeenCalled();
    });

    it('checked IDs take precedence over the focused element', async () => {
        const refs = setup(MAILBOX_LABEL_IDS.TRASH, ['c1', 'c2']);
        await getHandler('Meta', 'Backspace')(event);
        expect(refs.deleteSelectionRef.current).toHaveBeenCalledWith(['c1', 'c2'], expect.anything());
    });

    it('Meta+K opens the commander', () => {
        const refs = setup(MAILBOX_LABEL_IDS.INBOX);
        void getHandler('Meta', 'K')(event);
        expect(refs.commanderRef.current).toHaveBeenCalledWith(true);
    });
});
