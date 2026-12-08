import type { RefObject } from 'react';
import { memo, useRef } from 'react';

import { act, render, screen } from '@testing-library/react';

import { HotkeyCommanderModal } from './HotkeyCommanderModal';
import { HotkeyDeleteAllModal } from './HotkeyDeleteAllModal';
import { HotkeyDeleteSelectionModal } from './HotkeyDeleteSelectionModal';
import { HotkeyMarkAllModal } from './HotkeyMarkAllModal';
import { HotkeySelectAllMoveModal } from './HotkeySelectAllMoveModal';

// The action hooks keep the real modal state hooks (useModalTwoStatic / useModalState) and only swap the modal content
vi.mock('../../hooks/actions/markAs/useMarkAs', async () => {
    const { useModalTwoStatic } = await import('@proton/components/components/modalTwo/useModalTwo');
    const { StubModal } = await import('./stubModal.testutil');
    return {
        useMarkAs: () => {
            const [selectAllMarkModal, markAs] = useModalTwoStatic(StubModal);
            return { markAs: () => markAs({ name: 'mark' }), selectAllMarkModal };
        },
    };
});
vi.mock('../../hooks/actions/move/useMoveAllToFolder', async () => {
    const { useModalTwoStatic } = await import('@proton/components/components/modalTwo/useModalTwo');
    const { StubModal } = await import('./stubModal.testutil');
    return {
        useMoveAllToFolder: () => {
            const [selectAllMoveModal, moveAllToFolder] = useModalTwoStatic(StubModal);
            return { moveAllToFolder: () => moveAllToFolder({ name: 'move' }), selectAllMoveModal };
        },
    };
});
vi.mock('../../hooks/actions/delete/usePermanentDeleteAll', async () => {
    const { useModalTwoStatic } = await import('@proton/components/components/modalTwo/useModalTwo');
    const { StubModal } = await import('./stubModal.testutil');
    return {
        usePermanentDeleteAll: () => {
            const [deleteAllModal, handleDeleteAll] = useModalTwoStatic(StubModal);
            return { handleDeleteAll: () => handleDeleteAll({ name: 'deleteAll' }), deleteAllModal };
        },
    };
});
vi.mock('../../hooks/actions/delete/usePermanentDeleteSelection', async () => {
    const { useModalTwoStatic } = await import('@proton/components/components/modalTwo/useModalTwo');
    const { StubModal } = await import('./stubModal.testutil');
    return {
        usePermanentDeleteSelection: () => {
            const [deleteSelectionModal, handleDeleteSelection] = useModalTwoStatic(StubModal);
            return {
                handleDeleteSelection: () => handleDeleteSelection({ name: 'deleteSelection' }),
                deleteSelectionModal,
            };
        },
    };
});
vi.mock('../../store/hooks', () => ({ useMailSelector: () => '1' }));
vi.mock('../../hooks/commander/useMailCommander', () => ({ useMailCommander: () => ({ commanderList: [] }) }));
vi.mock('@proton/components/components/commander/Commander', async () => {
    const { StubModal } = await import('./stubModal.testutil');
    return { default: (props: any) => <StubModal {...props} name="commander" /> };
});

const renders = { parent: 0, list: 0, toolbar: 0 };

const MailboxListStubComponent = () => {
    renders.list++;
    return null;
};
const MailToolbarStubComponent = () => {
    renders.toolbar++;
    return null;
};
const MailboxListStub = memo(MailboxListStubComponent);
const MailToolbarStub = memo(MailToolbarStubComponent);

type Trigger = RefObject<((...args: any[]) => any) | null>;
type Refs = Record<'mark' | 'move' | 'deleteAll' | 'deleteSelection' | 'commander', Trigger>;

let refs: Refs;

const Container = () => {
    renders.parent++;
    refs = {
        mark: useRef(null),
        move: useRef(null),
        deleteAll: useRef(null),
        deleteSelection: useRef(null),
        commander: useRef(null),
    };
    return (
        <div>
            <MailToolbarStub />
            <MailboxListStub />
            <HotkeyMarkAllModal markAsRef={refs.mark as any} />
            <HotkeySelectAllMoveModal moveAllRef={refs.move as any} />
            <HotkeyDeleteAllModal deleteAllRef={refs.deleteAll as any} />
            <HotkeyDeleteSelectionModal deleteSelectionRef={refs.deleteSelection as any} />
            <HotkeyCommanderModal commanderRef={refs.commander as any} />
        </div>
    );
};

describe('hotkey modal hosts', () => {
    beforeEach(() => {
        renders.parent = 0;
        renders.list = 0;
        renders.toolbar = 0;
    });

    it('populates every ref on mount so no hotkey is a silent no-op', () => {
        render(<Container />);
        Object.values(refs).forEach((ref) => expect(ref.current).toBeInstanceOf(Function));
    });

    it.each([
        ['mark', 'mark'],
        ['move', 'move'],
        ['deleteAll', 'deleteAll'],
        ['deleteSelection', 'deleteSelection'],
        ['commander', 'commander'],
    ] as const)('opening the %s ref shows only its modal and does not re-render the container', (key, name) => {
        render(<Container />);
        expect(renders).toEqual({ parent: 1, list: 1, toolbar: 1 });
        expect(screen.queryByTestId(`modal-${name}`)).toBeNull();

        act(() => {
            refs[key].current?.(true);
        });
        expect(screen.getAllByTestId(/^modal-/)).toHaveLength(1);
        expect(screen.getByTestId(`modal-${name}`)).toBeInTheDocument();

        act(() => {
            screen.getByText('close').click();
        });
        expect(screen.queryByTestId(`modal-${name}`)).toBeNull();
        expect(renders).toEqual({ parent: 1, list: 1, toolbar: 1 });
    });
});
