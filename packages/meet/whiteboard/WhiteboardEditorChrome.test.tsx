import './excalidrawTestEnvironment';
import { exportToSvg, newElementWith } from '@excalidraw/excalidraw';
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types';
import { act, fireEvent, render, screen, within } from '@testing-library/react';

import { WhiteboardEditor } from './WhiteboardEditor';
import { createWhiteboardSync } from './WhiteboardSync';

const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 100)));

const openBoard = async ({ canResetCanvas = true } = {}) => {
    const sync = createWhiteboardSync({
        transport: { send: async () => {}, onReceive: () => () => {} },
        getRemoteHolders: () => ['bob'],
        getCollaboratorInfo: (identity) => ({
            username: identity,
            color: { background: '#ffffff', stroke: '#000000' },
        }),
        onBoardFull: vi.fn(),
        onContentTooLarge: vi.fn(),
        onEditingPaused: vi.fn(),
    });
    let editor: ExcalidrawImperativeAPI | undefined;
    const attachEditor = (api: ExcalidrawImperativeAPI) => {
        editor = api;
        sync.attachEditor(api);
    };
    const onRequestClear = vi.fn<(clear: () => void) => void>();
    const onOpenHelp = vi.fn();
    const renderEditor = (isHelpOpen: boolean) => (
        <WhiteboardEditor
            sync={{ ...sync, attachEditor }}
            theme="dark"
            langCode="en_US"
            canResetCanvas={canResetCanvas}
            onRequestClear={onRequestClear}
            onOpenHelp={onOpenHelp}
            isHelpOpen={isHelpOpen}
        />
    );
    const { container, unmount, rerender } = render(renderEditor(false));
    await settle();
    const canvas = container.querySelector<HTMLCanvasElement>('canvas.interactive')!;
    const pointer = (type: 'pointerDown' | 'pointerMove' | 'pointerUp', clientX: number, clientY: number) =>
        fireEvent[type](canvas, { clientX, clientY, pointerId: 1, button: 0, buttons: 1, pointerType: 'mouse' });
    return {
        onRequestClear,
        onOpenHelp,
        liveIds: () => sync.getElements().flatMap(({ id, isDeleted }) => (isDeleted ? [] : [id])),
        getEditor: () => editor!,
        setHelpOpen: async (isHelpOpen: boolean) => {
            rerender(renderEditor(isHelpOpen));
            await settle();
        },
        drag: (from: [number, number], to: [number, number]) => {
            pointer('pointerDown', ...from);
            pointer('pointerMove', ...to);
            pointer('pointerUp', ...to);
        },
        doubleClick: (clientX: number, clientY: number) => fireEvent.doubleClick(canvas, { clientX, clientY }),
        dispose: () => {
            unmount();
            sync.dispose();
        },
    };
};

describe('WhiteboardEditor chrome', () => {
    it('offers the laser pointer only under More tools, next to the frame tool', async () => {
        const board = await openBoard();

        expect(screen.queryByRole('checkbox', { name: 'Laser pointer' })).toBeNull();
        expect(screen.queryByRole('button', { name: 'Laser pointer' })).toBeNull();

        fireEvent.click(screen.getByRole('button', { name: 'More tools' }));

        expect(screen.getByRole('button', { name: /^Laser pointer/ })).toBeVisible();
        expect(screen.getByRole('button', { name: /^Frame tool/ })).toBeVisible();
        board.dispose();
    });

    it('names the background color of a selected shape "Fill"', async () => {
        const board = await openBoard();

        act(() => board.getEditor().setActiveTool({ type: 'rectangle' }));
        board.drag([300, 300], [360, 350]);
        await settle();

        expect(screen.getByRole('button', { name: 'Fill' })).toBeVisible();
        expect(screen.queryByRole('button', { name: 'Background' })).toBeNull();
        expect(screen.getByRole('button', { name: 'Stroke' })).toBeVisible();
        board.dispose();
    });

    it("wraps each radio option of a selected shape's style in a label titled with Excalidraw's own text", async () => {
        const board = await openBoard();

        act(() => board.getEditor().setActiveTool({ type: 'rectangle' }));
        board.drag([300, 300], [360, 350]);
        await settle();

        const optionTitles = (group: string) =>
            within(screen.getByRole('group', { name: group }))
                .getAllByRole('radio')
                .map((radio) => radio.closest('label')?.title);
        expect({
            'Stroke width': optionTitles('Stroke width'),
            'Stroke style': optionTitles('Stroke style'),
            Sloppiness: optionTitles('Sloppiness'),
            Edges: optionTitles('Edges'),
        }).toEqual({
            'Stroke width': ['Thin', 'Bold', 'Extra bold'],
            'Stroke style': ['Solid', 'Dashed', 'Dotted'],
            Sloppiness: ['Architect', 'Artist', 'Cartoonist'],
            Edges: ['Sharp', 'Round'],
        });
        board.dispose();
    });

    it('writes new text in Inter', async () => {
        const board = await openBoard();

        board.doubleClick(300, 300);
        await settle();

        const textEditor = document.querySelector<HTMLTextAreaElement>('.excalidraw-wysiwyg');
        expect(textEditor?.style.fontFamily).toMatch(/^Inter\b/);
        // The text editor submits on a timer, which would run on a board already gone.
        fireEvent.keyDown(textEditor!, { key: 'Escape' });
        await settle();
        board.dispose();
    });

    describe('main menu', () => {
        const openMainMenu = () => {
            const trigger = screen.getByRole('button', { name: 'Whiteboard menu' });
            expect(trigger).toHaveAttribute('aria-expanded', 'false');
            fireEvent.click(trigger);
            expect(trigger).toHaveAttribute('aria-expanded', 'true');
            return trigger;
        };

        it('offers Export image and, to a host, Clear whiteboard, and nothing else', async () => {
            const board = await openBoard();

            openMainMenu();

            const items = within(screen.getByTestId('dropdown-menu')).getAllByRole('button');
            expect(items.map((item) => item.textContent)).toEqual(['Export image', 'Clear whiteboard']);
            board.dispose();
        });

        it('offers no Clear whiteboard to a participant who is not host', async () => {
            const board = await openBoard({ canResetCanvas: false });

            openMainMenu();

            const items = within(screen.getByTestId('dropdown-menu')).getAllByRole('button');
            expect(items.map((item) => item.textContent)).toEqual(['Export image']);
            board.dispose();
        });

        it('opens the image export from Export image', async () => {
            const board = await openBoard();

            openMainMenu();
            fireEvent.click(screen.getByRole('button', { name: 'Export image' }));
            await settle();

            expect(board.getEditor().getAppState().openDialog).toEqual({ name: 'imageExport' });
            board.dispose();
        });

        it('clears the whole board only once the clear it hands over runs, and back to the menu button', async () => {
            const board = await openBoard();
            act(() => board.getEditor().setActiveTool({ type: 'rectangle' }));
            board.drag([300, 300], [360, 350]);
            await settle();
            expect(board.liveIds()).toHaveLength(1);

            const trigger = openMainMenu();
            fireEvent.click(screen.getByRole('button', { name: 'Clear whiteboard' }));
            await settle();

            expect(screen.queryByRole('button', { name: 'Confirm' })).toBeNull();
            expect(board.liveIds()).toHaveLength(1);
            expect(trigger).toHaveFocus();

            const [clear] = board.onRequestClear.mock.calls[0];
            act(clear);
            await settle();
            expect(board.liveIds()).toEqual([]);
            board.dispose();
        });
    });

    it('exports the board with an opaque background, which the dark theme shows as the stage color', async () => {
        const board = await openBoard();
        act(() => board.getEditor().setActiveTool({ type: 'rectangle' }));
        board.drag([100, 100], [200, 160]);
        await settle();
        const editor = board.getEditor();

        const exportedBackground = async (overrides: { exportWithDarkMode?: boolean } = {}) => {
            const svg = await exportToSvg({
                elements: editor.getSceneElements(),
                appState: { ...editor.getAppState(), exportBackground: true, ...overrides },
                files: null,
            });
            return {
                fill: svg.querySelector(':scope > rect')?.getAttribute('fill'),
                filter: svg.getAttribute('filter'),
            };
        };

        // By default an export looks like the stage: the stage color through the dark filter.
        expect(await exportedBackground()).toEqual({ fill: '#d9daf0', filter: 'invert(93%) hue-rotate(180deg)' });
        expect(await exportedBackground({ exportWithDarkMode: false })).toEqual({ fill: '#d9daf0', filter: null });
        board.dispose();
    });

    it("shows Meet's panning hint in place of Excalidraw's, and Excalidraw's other hints as they are", async () => {
        const meetHint = 'To move around, drag with the hand tool, or hold Space while dragging';
        const board = await openBoard();

        expect(screen.getByText(meetHint)).toBeVisible();
        expect(screen.queryByText(/^To move canvas/)).toBeNull();

        act(() => board.getEditor().setActiveTool({ type: 'freedraw' }));
        await settle();
        expect(screen.queryByText(meetHint)).toBeNull();
        expect(screen.getByText("Click and drag, release when you're finished")).toBeVisible();

        act(() => board.getEditor().setActiveTool({ type: 'selection' }));
        await settle();
        expect(screen.getByText(meetHint)).toBeVisible();
        board.dispose();
    });

    it("shows Meet's panning hint when the selected shape is deleted by someone else", async () => {
        const board = await openBoard();
        act(() => board.getEditor().setActiveTool({ type: 'rectangle' }));
        board.drag([100, 100], [200, 160]);
        await settle();
        const editor = board.getEditor();
        const [shape] = editor.getSceneElements();
        act(() => editor.updateScene({ appState: { selectedElementIds: { [shape.id]: true } } }));
        await settle();
        expect(screen.queryByText(/^To move around/)).toBeNull();

        act(() =>
            editor.updateScene({
                elements: editor
                    .getSceneElementsIncludingDeleted()
                    .map((element) => newElementWith(element, { isDeleted: true })),
            })
        );
        await settle();
        expect(editor.getAppState().selectedElementIds[shape.id]).toBe(true);
        expect(screen.getByText('To move around, drag with the hand tool, or hold Space while dragging')).toBeVisible();
        board.dispose();
    });

    it('shows Help as expanded while the keyboard shortcuts panel is open', async () => {
        const board = await openBoard();
        const help = screen.getByRole('button', { name: 'Help' });
        expect(help).toHaveAttribute('aria-expanded', 'false');

        await board.setHelpOpen(true);
        expect(screen.getByRole('button', { name: 'Help', expanded: true })).toBeVisible();

        await board.setHelpOpen(false);
        expect(screen.getByRole('button', { name: 'Help', expanded: false })).toBeVisible();
        board.dispose();
    });

    it("opens Meet's keyboard shortcuts from Help and from ?, never Excalidraw's Help dialog", async () => {
        const board = await openBoard();

        fireEvent.click(screen.getByRole('button', { name: 'Help' }));
        await settle();
        expect(board.onOpenHelp).toHaveBeenCalledTimes(1);
        expect(screen.queryByRole('dialog')).toBeNull();

        fireEvent.keyDown(document.querySelector('.excalidraw-container')!, { key: '?' });
        await settle();
        expect(board.onOpenHelp).toHaveBeenCalledTimes(2);
        expect(screen.queryByRole('dialog')).toBeNull();
        board.dispose();
    });
});
