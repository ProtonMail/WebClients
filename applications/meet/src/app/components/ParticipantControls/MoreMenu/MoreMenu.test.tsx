import { useState } from 'react';

import { act, fireEvent, render, screen, within } from '@testing-library/react';

import { IcBug } from '@proton/icons/icons/IcBug';

import { SideBar } from '../../../atoms/SideBar/SideBar';
import { SideBarTitle } from '../../../atoms/SideBar/SideBarTitle';
import { MoreMenu } from './MoreMenu';

vi.mock('@proton/meet/store/hooks', () => ({
    useMeetDispatch: () => vi.fn(),
    useMeetSelector: () => undefined,
}));

const flags = vi.hoisted(() => ({ enabled: new Set<string>() }));

vi.mock('@proton/unleash/useFlag', () => ({
    useFlag: (name: string) => flags.enabled.has(name),
}));

vi.mock('@proton/components/hooks/useActiveBreakpoint', () => ({
    default: () => ({ viewportWidth: {} }),
}));

vi.mock('../../RecordingControls/useRecordingToggle', () => ({
    useRecordingToggle: () => ({ isVisible: false }),
}));

vi.mock('../../Settings/useLiveCaptionsToggle', () => ({
    useLiveCaptionsToggle: () => ({}),
}));

vi.mock('../../../hooks/useHelpAndFeedback', () => ({
    useHelpAndFeedback: () => ({}),
}));

vi.mock('../../ParticipantsLayout/LayoutSelector/useLayoutOptions', () => ({
    useLayoutOptions: () => ({ options: [] }),
}));

vi.mock('../../MeetingReadyPopup/MeetingReadyPopup', () => ({
    MeetingReadyPopup: () => null,
}));

vi.mock('./MoreMenuPopup', () => ({
    MoreMenuPopup: ({ isOpen }: { isOpen: boolean }) => isOpen && <button type="button">Popup item</button>,
}));

vi.mock('../../../hooks/whiteboard/useWhiteboardControl', () => ({
    useWhiteboardControl: () => ({ isAvailable: false }),
}));

vi.mock('./useMeetingActions', () => ({
    useMeetingActions: () => ({}),
}));

vi.mock('../../../hooks/bridges/useEmojiReaction', () => ({
    useEmojiReaction: () => vi.fn(),
    useAvailableEmojiReactions: () => [],
}));

const moreOptionsButton = () => screen.getByRole('button', { name: 'More options' });
const openMenu = () => {
    act(() => moreOptionsButton().focus());
    fireEvent.click(moreOptionsButton());
};
const sheet = () => screen.getByRole('dialog', { name: 'More options' });
const panelTitle = () => screen.getByRole('heading', { name: 'Participants' });

const MeetingWithPanel = () => {
    const [isPanelOpen, setIsPanelOpen] = useState(false);
    const openPanel = { id: 'participants', Icon: IcBug, label: 'Participants', onClick: () => setIsPanelOpen(true) };
    return (
        <>
            <MoreMenu variant="sheet" debugActions={[openPanel]} />
            {isPanelOpen && (
                <SideBar
                    aria-label="Participants"
                    header={<SideBarTitle>Participants</SideBarTitle>}
                    onClose={() => setIsPanelOpen(false)}
                >
                    {null}
                </SideBar>
            )}
        </>
    );
};

describe('More options button', () => {
    it.each(['sheet', 'popup'] as const)('announces a dialog when it opens the %s', (variant) => {
        render(<MoreMenu variant={variant} />);

        expect(moreOptionsButton()).toHaveAttribute('aria-haspopup', 'dialog');
    });
});

describe('MoreMenu sheet', () => {
    it('gives focus back to More options when Escape closes it', () => {
        render(<MoreMenu variant="sheet" />);

        openMenu();
        expect(sheet()).toHaveFocus();

        fireEvent.keyDown(sheet(), { key: 'Escape' });

        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        expect(moreOptionsButton()).toHaveFocus();
    });

    it('gives focus back to More options when the Close button closes it', () => {
        render(<MoreMenu variant="sheet" />);

        openMenu();
        fireEvent.click(screen.getByRole('button', { name: 'Close' }));

        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        expect(moreOptionsButton()).toHaveFocus();
    });

    it('gives focus back to More options when the window narrows to the sheet while the popup is open', () => {
        const { rerender } = render(<MoreMenu variant="popup" />);
        openMenu();
        act(() => screen.getByRole('button', { name: 'Popup item' }).focus());

        rerender(<MoreMenu variant="sheet" />);
        fireEvent.keyDown(sheet(), { key: 'Escape' });

        expect(moreOptionsButton()).toHaveFocus();
    });

    it('leaves focus in the side panel an item opens', () => {
        render(<MeetingWithPanel />);

        openMenu();
        fireEvent.click(within(sheet()).getByRole('button', { name: 'Participants' }));

        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        expect(panelTitle()).toHaveFocus();
    });

    it('gives focus back to More options when the side panel an item opened closes', () => {
        render(<MeetingWithPanel />);
        openMenu();
        fireEvent.click(within(sheet()).getByRole('button', { name: 'Participants' }));

        fireEvent.keyDown(panelTitle(), { key: 'Escape' });

        expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
        expect(moreOptionsButton()).toHaveFocus();
    });

    it('shows no debug rows by default', () => {
        render(<MoreMenu variant="sheet" />);

        openMenu();

        expect(screen.queryByRole('button', { name: 'Debug overlay' })).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Meeting debug' })).not.toBeInTheDocument();
    });

    it('shows the debug rows it is given as its last rows', () => {
        const debugActions = [
            { id: 'debug-overlay', Icon: IcBug, label: 'Debug overlay', onClick: vi.fn() },
            { id: 'meeting-debug', Icon: IcBug, label: 'Meeting debug', onClick: vi.fn() },
        ];
        render(<MoreMenu variant="sheet" debugActions={debugActions} />);

        openMenu();

        const rowNames = within(sheet())
            .getAllByRole('button')
            .map((button) => button.textContent);
        expect(rowNames.slice(-2)).toEqual(['Debug overlay', 'Meeting debug']);
    });
});

describe('MoreMenu picture-in-picture entry in a browser with Document Picture-in-Picture', () => {
    const pictureInPictureEntry = () => within(sheet()).queryByRole('button', { name: 'Open picture-in-picture' });

    beforeEach(() => {
        window.documentPictureInPicture = new EventTarget() as DocumentPictureInPicture;
    });

    afterEach(() => {
        delete window.documentPictureInPicture;
        flags.enabled.clear();
    });

    it('is hidden when the MeetDocumentPictureInPicture flag is off', () => {
        render(<MoreMenu variant="sheet" />);

        openMenu();

        expect(pictureInPictureEntry()).not.toBeInTheDocument();
    });

    it('is shown when the MeetDocumentPictureInPicture flag is on', () => {
        flags.enabled.add('MeetDocumentPictureInPicture');
        render(<MoreMenu variant="sheet" />);

        openMenu();

        expect(pictureInPictureEntry()).toBeInTheDocument();
    });
});
