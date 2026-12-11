import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types';
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types';
import { act, fireEvent, render, waitFor } from '@testing-library/react';

import { WhiteboardEditor } from './WhiteboardEditor';
import { createWhiteboardSync } from './WhiteboardSync';
import type { WhiteboardEvent } from './types';

// The real Excalidraw needs a canvas 2D context, Path2D and fonts, which happy-dom lacks.
vi.hoisted(() => {
    const canvasContext = new Proxy(
        {},
        {
            get: (_target, property) => {
                switch (property) {
                    case 'measureText':
                        return (text: string) => ({
                            width: text.length * 8,
                            actualBoundingBoxAscent: 8,
                            actualBoundingBoxDescent: 2,
                        });
                    case 'getImageData':
                    case 'createImageData':
                        return () => ({ data: new Uint8ClampedArray(4) });
                    case 'getTransform':
                        return () => ({ a: 1, d: 1 });
                    case 'createLinearGradient':
                    case 'createPattern':
                        return () => ({ addColorStop: () => {} });
                    default:
                        return () => {};
                }
            },
            set: () => true,
        }
    );
    HTMLCanvasElement.prototype.getContext = (() => canvasContext) as unknown as HTMLCanvasElement['getContext'];
    Object.assign(globalThis, {
        Path2D: class {
            addPath() {}
            moveTo() {}
            lineTo() {}
            closePath() {}
            rect() {}
            arc() {}
            bezierCurveTo() {}
            quadraticCurveTo() {}
        },
        FontFace: class {
            status = 'loaded';
            constructor(public family: string) {}
            load() {
                return Promise.resolve(this);
            }
        },
    });
    Object.defineProperty(document, 'fonts', {
        value: {
            add: () => {},
            check: () => true,
            load: () => Promise.resolve([]),
            has: () => true,
            ready: Promise.resolve(),
            addEventListener: () => {},
            removeEventListener: () => {},
            *[Symbol.iterator]() {},
        },
    });
});

type Point = [number, number];

const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 100)));

const remoteRectangle = (id: string) => ({
    id,
    type: 'rectangle',
    x: 400,
    y: 400,
    width: 20,
    height: 20,
    version: 1,
    versionNonce: 1,
});

const openBoard = async () => {
    const sent: WhiteboardEvent[] = [];
    let receive: (payload: string, sender: string) => void = () => {};
    const sync = createWhiteboardSync({
        transport: {
            send: async (event) => {
                sent.push(event);
            },
            onReceive: (handler) => {
                receive = handler;
                return () => {};
            },
        },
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
    const { container, unmount } = render(
        <WhiteboardEditor
            sync={{ ...sync, attachEditor }}
            theme="light"
            langCode="en_US"
            canResetCanvas
            onRequestClear={(clear) => clear()}
            onOpenHelp={() => {}}
            isHelpOpen={false}
        />
    );
    // Excalidraw hands over its API asynchronously, later than a fixed wait on a loaded CI runner
    await waitFor(() => expect(editor).toBeDefined());
    await settle();
    const canvas = container.querySelector<HTMLCanvasElement>('canvas.interactive')!;
    const pointer = (type: 'pointerDown' | 'pointerMove' | 'pointerUp', [clientX, clientY]: Point, buttons: number) =>
        fireEvent[type](canvas, { clientX, clientY, pointerId: 1, button: 0, buttons, pointerType: 'mouse' });
    const getEditor = () => editor!;
    const findTextEditor = () => document.querySelector<HTMLTextAreaElement>('.excalidraw-wysiwyg');
    const press = (point: Point) => pointer('pointerDown', point, 1);
    const release = (point: Point) => pointer('pointerUp', point, 0);
    return {
        sync,
        sent,
        getEditor,
        findTextEditor,
        receiveFromBob: (event: object) => act(() => receive(JSON.stringify(event), 'bob')),
        setConnectionLost: (isLost: boolean) => act(() => sync.setConnectionLost(isLost)),
        selectTool: (type: 'rectangle' | 'freedraw' | 'line') => act(() => getEditor().setActiveTool({ type })),
        press,
        drag: (point: Point) => pointer('pointerMove', point, 1),
        hover: (point: Point) => pointer('pointerMove', point, 0),
        release,
        click: (point: Point) => {
            press(point);
            release(point);
        },
        doubleClick: ([clientX, clientY]: Point) => fireEvent.doubleClick(canvas, { clientX, clientY }),
        type: (text: string) => {
            const textEditor = findTextEditor();
            if (textEditor) {
                textEditor.value += text;
                fireEvent.input(textEditor);
            }
            fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Enter' });
        },
        liveIds: () => sync.getElements().flatMap(({ id, isDeleted }) => (isDeleted ? [] : [id])),
        pressShortcut: (key: string) => fireEvent.keyDown(canvas, { key, ctrlKey: true, metaKey: true }),
        dispose: () => {
            unmount();
            sync.dispose();
        },
    };
};

type Board = Awaited<ReturnType<typeof openBoard>>;

interface InteractionState {
    name: string;
    start: (board: Board) => void;
    /** What the element in progress at the drop becomes in the sync scene. */
    endedAs?: Partial<ExcalidrawElement> & { text?: string };
    /** Draws a new element with the tool the state used. */
    draw: (board: Board) => void;
}

const dragFrom = (board: Board, from: Point, to: Point) => {
    board.press(from);
    board.drag([(from[0] + to[0]) / 2, (from[1] + to[1]) / 2]);
    board.drag(to);
};

const interactionStates: InteractionState[] = [
    {
        name: 'idle',
        start: (board) => board.selectTool('rectangle'),
        draw: (board) => {
            dragFrom(board, [300, 300], [360, 350]);
            board.release([360, 350]);
        },
    },
    {
        name: 'drawing freehand',
        start: (board) => {
            board.selectTool('freedraw');
            dragFrom(board, [10, 10], [50, 40]);
        },
        endedAs: { isDeleted: true },
        draw: (board) => {
            dragFrom(board, [300, 300], [340, 330]);
            board.release([340, 330]);
        },
    },
    {
        name: 'dragging a new shape',
        start: (board) => {
            board.selectTool('rectangle');
            dragFrom(board, [10, 10], [60, 50]);
        },
        endedAs: { isDeleted: true },
        draw: (board) => {
            // Excalidraw goes back to the selection tool when the shape's pointer is released.
            board.selectTool('rectangle');
            dragFrom(board, [300, 300], [360, 350]);
            board.release([360, 350]);
        },
    },
    {
        name: 'placing a multi-point line',
        start: (board) => {
            board.selectTool('line');
            board.click([100, 100]);
            board.hover([150, 120]);
            board.click([150, 120]);
            board.hover([200, 150]);
        },
        endedAs: { isDeleted: true },
        draw: (board) => {
            board.click([300, 300]);
            board.hover([350, 320]);
            board.click([350, 320]);
        },
    },
    {
        name: 'editing a text',
        start: (board) => {
            board.doubleClick([100, 100]);
            board.type('Hello');
        },
        endedAs: { isDeleted: false, text: 'Hello' },
        draw: (board) => {
            board.doubleClick([300, 300]);
            board.type('World');
        },
    },
];

describe.each(interactionStates)('a whiteboard $name when the connection is lost', ({ start, endedAs, draw }) => {
    let board: Board;
    let inProgressId: string | undefined;

    beforeEach(async () => {
        board = await openBoard();
        start(board);
        await settle();
        const { newElement, multiElement, editingTextElement } = board.getEditor().getAppState();
        inProgressId = (editingTextElement ?? newElement ?? multiElement)?.id;
        board.setConnectionLost(true);
        await settle();
    });

    afterEach(() => {
        board.dispose();
    });

    const expectNothingReachesTheBoard = async (event: () => void) => {
        const scene = board.sync.getDebugState().elements;
        board.sent.length = 0;
        event();
        await settle();
        expect(board.sync.getDebugState().elements).toEqual(scene);
        expect(board.sent.filter(({ kind }) => kind === 'update' || kind === 'stroke')).toEqual([]);
    };

    it('connection lost: becomes read-only and ends the interaction in progress', () => {
        const editor = board.getEditor();
        const appState = editor.getAppState();
        expect(board.sync.isReadOnly()).toBe(true);
        expect(appState.viewModeEnabled).toBe(true);
        expect(appState.newElement).toBeNull();
        expect(appState.multiElement).toBeNull();
        expect(appState.editingTextElement).toBeNull();
        expect(board.findTextEditor()).toBeNull();
        expect(inProgressId === undefined).toBe(endedAs === undefined);
        if (inProgressId && endedAs) {
            const inScene = board.sync.getElements().find(({ id }) => id === inProgressId);
            const inEditor = editor.getSceneElementsIncludingDeleted().find(({ id }) => id === inProgressId);
            expect(inScene).toMatchObject(endedAs);
            expect(inEditor).toBe(inScene);
        }
    });

    it('keystroke: changes nothing', async () => {
        await expectNothingReachesTheBoard(() => board.type(' typed offline'));
    });

    it('pointer move: changes nothing', async () => {
        await expectNothingReachesTheBoard(() => {
            board.drag([220, 180]);
            board.hover([240, 200]);
        });
    });

    it('pointer up: changes nothing', async () => {
        await expectNothingReachesTheBoard(() => board.release([240, 200]));
    });

    it('click: changes nothing', async () => {
        await expectNothingReachesTheBoard(() => {
            board.click([250, 250]);
            board.doubleClick([250, 250]);
        });
    });

    it('remote update: shows it', async () => {
        board.receiveFromBob({ kind: 'update', elements: [remoteRectangle('remote')] });
        await settle();

        expect(board.liveIds()).toContain('remote');
        expect(
            board
                .getEditor()
                .getSceneElements()
                .map(({ id }) => id)
        ).toContain('remote');
    });

    it('connection back and resync answered: unlocks, and the same tool draws a new element', async () => {
        board.release([240, 200]);
        board.setConnectionLost(false);
        await settle();
        expect(board.sync.isReadOnly()).toBe(true);
        expect(board.sent.filter(({ kind }) => kind === 'syncRequest')).toHaveLength(1);

        board.receiveFromBob({ kind: 'snapshot', elements: [remoteRectangle('remote')], wanted: [] });
        await settle();
        expect(board.sync.isReadOnly()).toBe(false);
        expect(board.getEditor().getAppState().viewModeEnabled).toBe(false);

        const liveBefore = board.liveIds();
        draw(board);
        await settle();
        expect(board.liveIds().filter((id) => !liveBefore.includes(id))).toHaveLength(1);
    });
});

describe('a reset of the canvas undone', () => {
    let board: Board;

    beforeEach(async () => {
        board = await openBoard();
    });

    afterEach(() => {
        board.dispose();
    });

    it('brings back a stroke bob drew live with every point', async () => {
        const points = Array.from({ length: 32 }, (_, index): Point => [index * 5, (index % 4) * 10]);
        const stroke = {
            id: 'bobs-stroke',
            type: 'freedraw',
            x: 400,
            y: 400,
            pressures: [],
            simulatePressure: true,
        };
        board.receiveFromBob({
            kind: 'update',
            elements: [{ ...stroke, points: points.slice(0, 2), version: 2, versionNonce: 20 }],
        });
        board.receiveFromBob({ kind: 'stroke', id: stroke.id, version: 9, fromIndex: 2, points: points.slice(2, 16) });
        board.receiveFromBob({ kind: 'stroke', id: stroke.id, version: 17, fromIndex: 16, points: points.slice(16) });
        board.receiveFromBob({ kind: 'update', elements: [{ ...stroke, points, version: 18, versionNonce: 180 }] });
        await settle();

        board.pressShortcut('Delete');
        await settle();
        expect(board.liveIds()).toEqual([]);

        board.pressShortcut('z');
        await settle();

        const restoredInEditor = board
            .getEditor()
            .getSceneElements()
            .find(({ id }) => id === stroke.id);
        const restoredInScene = board.sync.getElements().find(({ id }) => id === stroke.id);
        expect(restoredInEditor).toMatchObject({ isDeleted: false, points });
        expect(restoredInScene).toMatchObject({ isDeleted: false, points });
    });
});
