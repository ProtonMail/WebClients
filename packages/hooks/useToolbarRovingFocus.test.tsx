import { useState } from 'react';

import { act, fireEvent, render, screen } from '@testing-library/react';

import { useToolbarRovingFocus } from './useToolbarRovingFocus';

const Toolbar = ({ orientation }: { orientation?: 'horizontal' | 'vertical' | 'both' }) => {
    const { toolbarProps } = useToolbarRovingFocus({ orientation });
    return (
        <div role="toolbar" {...toolbarProps}>
            <button type="button">First</button>
            <button type="button" disabled>
                Disabled
            </button>
            <button type="button">Second</button>
            <button type="button" data-hidden>
                Hidden
            </button>
            <button type="button">Third</button>
        </div>
    );
};

const ToolbarWithDialog = () => {
    const { toolbarProps } = useToolbarRovingFocus();
    return (
        <div role="toolbar" {...toolbarProps}>
            <button type="button">First</button>
            {/* eslint-disable-next-line jsx-a11y/prefer-tag-over-role */}
            <div role="dialog" aria-label="Sheet">
                <button type="button">Sheet first</button>
                <button type="button">Sheet second</button>
            </div>
            <button type="button">Second</button>
        </div>
    );
};

const ToolbarWithoutRole = () => {
    const { toolbarProps } = useToolbarRovingFocus();
    return (
        <div {...toolbarProps}>
            <button type="button">First</button>
            <button type="button">Second</button>
        </div>
    );
};

const TileGrid = () => {
    const { toolbarProps } = useToolbarRovingFocus({
        orientation: 'both',
        itemSelector: '[data-tile], [data-tile] button:not([disabled])',
    });
    return (
        <div {...toolbarProps}>
            {/* eslint-disable-next-line jsx-a11y/prefer-tag-over-role */}
            <div data-tile aria-label="Tile A" role="group" />
            {/* eslint-disable-next-line jsx-a11y/prefer-tag-over-role */}
            <div data-tile aria-label="Tile B" role="group">
                <button type="button">Reload B</button>
            </div>
            <button type="button">Outside</button>
        </div>
    );
};

let setReloadState: (state: 'enabled' | 'disabled' | 'unmounted') => void = () => {};

const ReloadTile = () => {
    const [state, setState] = useState<'enabled' | 'disabled' | 'unmounted'>('unmounted');
    setReloadState = setState;
    return (
        // eslint-disable-next-line jsx-a11y/prefer-tag-over-role
        <div data-tile aria-label="Tile B" role="group">
            {state !== 'unmounted' && (
                <button type="button" disabled={state === 'disabled'}>
                    Reload B
                </button>
            )}
        </div>
    );
};

const GridWithReload = () => {
    const { toolbarProps } = useToolbarRovingFocus({
        itemSelector: '[data-tile], [data-tile] button:not([disabled])',
    });
    return (
        <div {...toolbarProps}>
            {/* eslint-disable-next-line jsx-a11y/prefer-tag-over-role */}
            <div data-tile aria-label="Tile A" role="group" />
            <ReloadTile />
        </div>
    );
};

const button = (name: string) => screen.getByRole('button', { name });

describe('useToolbarRovingFocus', () => {
    beforeAll(() => {
        // jsdom does no layout, so offsetParent is always null: treat every element without data-hidden as visible.
        Object.defineProperty(HTMLElement.prototype, 'offsetParent', {
            configurable: true,
            get(this: HTMLElement) {
                return this.hasAttribute('data-hidden') ? null : this.parentElement;
            },
        });
    });

    afterAll(() => {
        delete (HTMLElement.prototype as { offsetParent?: unknown }).offsetParent;
    });

    it('keeps only the first visible enabled button in the tab order', () => {
        render(<Toolbar />);

        expect(button('First').tabIndex).toBe(0);
        expect(button('Second').tabIndex).toBe(-1);
        expect(button('Third').tabIndex).toBe(-1);
    });

    it('moves focus with the arrow keys, skipping disabled and hidden buttons and wrapping around', () => {
        render(<Toolbar />);
        button('First').focus();

        fireEvent.keyDown(button('First'), { key: 'ArrowRight' });
        expect(document.activeElement).toBe(button('Second'));

        fireEvent.keyDown(button('Second'), { key: 'ArrowRight' });
        expect(document.activeElement).toBe(button('Third'));

        fireEvent.keyDown(button('Third'), { key: 'ArrowRight' });
        expect(document.activeElement).toBe(button('First'));

        fireEvent.keyDown(button('First'), { key: 'ArrowLeft' });
        expect(document.activeElement).toBe(button('Third'));
        expect(button('Third').tabIndex).toBe(0);
        expect(button('First').tabIndex).toBe(-1);
    });

    it('moves focus to the ends with Home and End', () => {
        render(<Toolbar />);
        button('Second').focus();

        fireEvent.keyDown(button('Second'), { key: 'End' });
        expect(document.activeElement).toBe(button('Third'));

        fireEvent.keyDown(button('Third'), { key: 'Home' });
        expect(document.activeElement).toBe(button('First'));
    });

    it('makes the focused button the tab stop', () => {
        render(<Toolbar />);

        fireEvent.focus(button('Third'));

        expect(button('Third').tabIndex).toBe(0);
        expect(button('First').tabIndex).toBe(-1);
    });

    it('leaves the buttons of a dialog inside the toolbar out of its roving focus', () => {
        render(<ToolbarWithDialog />);

        expect(button('Sheet first').tabIndex).toBe(0);
        expect(button('Sheet second').tabIndex).toBe(0);

        button('First').focus();
        fireEvent.keyDown(button('First'), { key: 'ArrowRight' });
        expect(document.activeElement).toBe(button('Second'));
        fireEvent.keyDown(button('Second'), { key: 'ArrowRight' });
        expect(document.activeElement).toBe(button('First'));

        button('Sheet second').focus();
        fireEvent.keyDown(button('Sheet second'), { key: 'ArrowRight' });
        expect(document.activeElement).toBe(button('Sheet second'));
        expect(button('First').tabIndex).toBe(0);
        expect(button('Sheet second').tabIndex).toBe(0);
    });

    it('keeps the roving focus when the toolbar element has no toolbar role', () => {
        render(<ToolbarWithoutRole />);

        expect(button('First').tabIndex).toBe(0);
        expect(button('Second').tabIndex).toBe(-1);

        button('First').focus();
        fireEvent.keyDown(button('First'), { key: 'ArrowRight' });
        expect(document.activeElement).toBe(button('Second'));
    });

    it('uses the up and down arrows only for a vertical toolbar', () => {
        const { unmount } = render(<Toolbar />);
        button('First').focus();
        fireEvent.keyDown(button('First'), { key: 'ArrowDown' });
        expect(document.activeElement).toBe(button('First'));
        unmount();

        render(<Toolbar orientation="vertical" />);
        button('First').focus();
        fireEvent.keyDown(button('First'), { key: 'ArrowRight' });
        expect(document.activeElement).toBe(button('First'));
        fireEvent.keyDown(button('First'), { key: 'ArrowDown' });
        expect(document.activeElement).toBe(button('Second'));
    });

    it('roves over the items an item selector names, nested buttons included', () => {
        render(<TileGrid />);
        const tile = (name: string) => screen.getByRole('group', { name });

        expect(tile('Tile A').tabIndex).toBe(0);
        expect(tile('Tile B').tabIndex).toBe(-1);
        expect(button('Reload B').tabIndex).toBe(-1);
        expect(button('Outside').tabIndex).toBe(0);

        tile('Tile A').focus();
        fireEvent.keyDown(tile('Tile A'), { key: 'ArrowDown' });
        expect(document.activeElement).toBe(tile('Tile B'));

        fireEvent.keyDown(tile('Tile B'), { key: 'ArrowRight' });
        expect(document.activeElement).toBe(button('Reload B'));
        expect(button('Reload B').tabIndex).toBe(0);
        expect(tile('Tile A').tabIndex).toBe(-1);

        fireEvent.keyDown(button('Reload B'), { key: 'ArrowRight' });
        expect(document.activeElement).toBe(tile('Tile A'));

        fireEvent.focus(tile('Tile B'));
        expect(tile('Tile B').tabIndex).toBe(0);
        expect(tile('Tile A').tabIndex).toBe(-1);
    });

    it('keeps one tab stop when an item mounts, is disabled, re-enabled or unmounted by its own component', async () => {
        render(<GridWithReload />);
        const tabStops = () =>
            Array.from(document.querySelectorAll<HTMLElement>('[data-tile], button')).filter(
                (element) => element.tabIndex === 0
            );

        await act(async () => setReloadState('enabled'));
        expect(button('Reload B').tabIndex).toBe(-1);
        expect(tabStops()).toHaveLength(1);

        screen.getByRole('group', { name: 'Tile A' }).focus();
        fireEvent.keyDown(screen.getByRole('group', { name: 'Tile A' }), { key: 'End' });
        expect(document.activeElement).toBe(button('Reload B'));

        await act(async () => setReloadState('disabled'));
        await act(async () => setReloadState('enabled'));
        expect(tabStops()).toHaveLength(1);

        screen.getByRole('button', { name: 'Reload B' }).focus();
        await act(async () => setReloadState('unmounted'));
        expect(tabStops()).toHaveLength(1);
    });

    it('moves focus to the next item when the focused item is removed', async () => {
        render(<GridWithReload />);
        await act(async () => setReloadState('enabled'));

        screen.getByRole('button', { name: 'Reload B' }).focus();
        await act(async () => setReloadState('unmounted'));

        expect(document.activeElement).toBe(screen.getByRole('group', { name: 'Tile B' }));
    });

    it('leaves focus alone when an item is removed after focus left the toolbar', async () => {
        render(
            <>
                <GridWithReload />
                <button type="button">Elsewhere</button>
            </>
        );
        await act(async () => setReloadState('enabled'));

        screen.getByRole('button', { name: 'Reload B' }).focus();
        button('Elsewhere').focus();
        (document.activeElement as HTMLElement).blur();
        await act(async () => setReloadState('unmounted'));

        expect(document.activeElement).toBe(document.body);
    });

    it('watches a toolbar element that mounts after the hook', async () => {
        let showToolbar: (show: boolean) => void = () => {};
        const LateToolbar = () => {
            const [show, setShow] = useState(false);
            showToolbar = setShow;
            const { toolbarProps } = useToolbarRovingFocus({
                itemSelector: '[data-tile], [data-tile] button:not([disabled])',
            });
            if (!show) {
                return null;
            }
            return (
                <div {...toolbarProps}>
                    {/* eslint-disable-next-line jsx-a11y/prefer-tag-over-role */}
                    <div data-tile aria-label="Tile A" role="group" />
                    <ReloadTile />
                </div>
            );
        };
        render(<LateToolbar />);

        await act(async () => showToolbar(true));
        await act(async () => setReloadState('enabled'));

        expect(button('Reload B').tabIndex).toBe(-1);
    });

    it('moves focus to the item that took the place of a removed item after earlier items changed', async () => {
        let setTiles: (names: string[]) => void = () => {};
        const Tiles = () => {
            const [names, setNames] = useState(['A', 'B', 'C', 'D']);
            setTiles = setNames;
            const { toolbarProps } = useToolbarRovingFocus({ itemSelector: '[data-tile]' });
            return (
                <div {...toolbarProps}>
                    {names.map((name) => (
                        // eslint-disable-next-line jsx-a11y/prefer-tag-over-role
                        <div key={name} data-tile aria-label={name} role="group" />
                    ))}
                </div>
            );
        };
        render(<Tiles />);
        const tile = (name: string) => screen.getByRole('group', { name });

        tile('B').focus();
        await act(async () => setTiles(['B', 'C', 'D']));
        await act(async () => setTiles(['C', 'D']));

        expect(document.activeElement).toBe(tile('C'));
    });

    it('does not pull focus back once the removed item could not be replaced', async () => {
        let setTiles: (names: string[]) => void = () => {};
        const Tiles = () => {
            const [names, setNames] = useState(['A']);
            setTiles = setNames;
            const { toolbarProps } = useToolbarRovingFocus({ itemSelector: '[data-tile]' });
            return (
                <div {...toolbarProps}>
                    {names.map((name) => (
                        // eslint-disable-next-line jsx-a11y/prefer-tag-over-role
                        <div key={name} data-tile aria-label={name} role="group" />
                    ))}
                </div>
            );
        };
        render(<Tiles />);

        screen.getByRole('group', { name: 'A' }).focus();
        await act(async () => setTiles([]));
        await act(async () => setTiles(['B']));

        expect(document.activeElement).toBe(document.body);
    });

    it('forgets the focused item when the toolbar unmounts with it', async () => {
        let setTiles: (names: string[]) => void = () => {};
        const Sidebar = () => {
            const [names, setNames] = useState(['A']);
            setTiles = setNames;
            const { toolbarProps } = useToolbarRovingFocus({ itemSelector: '[data-tile]' });
            if (!names.length) {
                return null;
            }
            return (
                <div {...toolbarProps}>
                    {names.map((name) => (
                        // eslint-disable-next-line jsx-a11y/prefer-tag-over-role
                        <div key={name} data-tile aria-label={name} role="group" />
                    ))}
                </div>
            );
        };
        render(<Sidebar />);

        screen.getByRole('group', { name: 'A' }).focus();
        await act(async () => setTiles([]));
        await act(async () => setTiles(['B']));
        await act(async () => setTiles(['B', 'C']));

        expect(document.activeElement).toBe(document.body);
    });
});
