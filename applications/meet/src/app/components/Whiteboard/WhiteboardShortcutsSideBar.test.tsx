import { Provider } from 'react-redux';

import { configureStore } from '@reduxjs/toolkit';
import { fireEvent, render, screen, within } from '@testing-library/react';

import { MeetingSideBars, toggleSideBarState, uiStateReducer } from '@proton/meet/store/slices/uiStateSlice';
import { ProtonStoreContext } from '@proton/react-redux-store/ProtonStoreContext';

import { WhiteboardShortcutsSideBar } from './WhiteboardShortcutsSideBar';

const mocks = vi.hoisted(() => ({ isMac: vi.fn(() => false) }));

vi.mock('@proton/shared/lib/helpers/browser', async (importOriginal) => ({
    ...(await importOriginal<object>()),
    isMac: mocks.isMac,
}));

const renderPanel = () => {
    const store = configureStore({ reducer: uiStateReducer });
    store.dispatch(toggleSideBarState(MeetingSideBars.WhiteboardShortcuts));
    render(
        <Provider context={ProtonStoreContext} store={store}>
            <WhiteboardShortcutsSideBar />
        </Provider>
    );
    return store;
};

const getRows = (groupName: string) =>
    within(screen.getByRole('table', { name: groupName }))
        .getAllByRole('row')
        .map((row) => [within(row).getByRole('rowheader').textContent, within(row).getByRole('cell').textContent]);

describe('WhiteboardShortcutsSideBar', () => {
    afterEach(() => mocks.isMac.mockReturnValue(false));

    it('lists the tools with their keys', () => {
        renderPanel();

        expect(screen.getByRole('complementary', { name: 'Keyboard shortcuts' })).toBeVisible();
        expect(screen.getByRole('heading', { level: 3, name: 'Tools' })).toBeVisible();
        expect(getRows('Tools')).toEqual([
            ['Hand', 'H'],
            ['Selection', 'V or 1'],
            ['Rectangle', 'R or 2'],
            ['Diamond', 'D or 3'],
            ['Ellipse', 'O or 4'],
            ['Arrow', 'A or 5'],
            ['Line', 'L or 6'],
            ['Draw', 'P or 7'],
            ['Text', 'T or 8'],
            ['Eraser', 'E or 0'],
            ['Frame tool', 'F'],
            ['Laser pointer', 'K'],
        ]);
    });

    it('shows Ctrl in the actions on Windows and Linux', () => {
        renderPanel();

        expect(screen.getByRole('heading', { level: 3, name: 'Actions' })).toBeVisible();
        expect(getRows('Actions')).toEqual([
            ['Undo', 'Ctrl Z'],
            ['Redo', 'Ctrl Shift Z'],
            ['Select all', 'Ctrl A'],
            ['Delete', 'Delete'],
            ['Zoom in', 'Ctrl +'],
            ['Zoom out', 'Ctrl -'],
        ]);
    });

    it('shows Cmd in the actions on a Mac', () => {
        mocks.isMac.mockReturnValue(true);
        renderPanel();

        expect(getRows('Actions')).toEqual([
            ['Undo', 'Cmd Z'],
            ['Redo', 'Cmd Shift Z'],
            ['Select all', 'Cmd A'],
            ['Delete', 'Delete'],
            ['Zoom in', 'Cmd +'],
            ['Zoom out', 'Cmd -'],
        ]);
    });

    it('closes on Escape', () => {
        const store = renderPanel();

        fireEvent.keyDown(screen.getByRole('complementary', { name: 'Keyboard shortcuts' }), { key: 'Escape' });

        expect(store.getState().uiState.sideBarState[MeetingSideBars.WhiteboardShortcuts]).toBe(false);
        expect(screen.queryByRole('complementary', { name: 'Keyboard shortcuts' })).toBeNull();
    });
});
