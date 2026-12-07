import type { ComponentProps, ReactNode } from 'react';

import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types';
import type { AppState, ExcalidrawImperativeAPI, ExcalidrawProps } from '@excalidraw/excalidraw/types';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

import { WhiteboardEditor } from './WhiteboardEditor';
import type { WhiteboardSync } from './types';

const excalidraw = vi.hoisted(() => {
    Object.defineProperty(document, 'fonts', { value: new EventTarget() });
    const receivedKeys: string[] = [];
    return {
        props: null as ExcalidrawProps | null,
        receivedKeys,
        receiveKey: (event: KeyboardEvent) => receivedKeys.push(event.key),
    };
});

vi.mock('@excalidraw/excalidraw', () => {
    const MainMenu = ({ children }: { children: ReactNode }) => <div>{children}</div>;
    MainMenu.Group = ({ children }: { children: ReactNode }) => <div>{children}</div>;
    MainMenu.Item = ({ children, onSelect }: { children: ReactNode; onSelect: () => void }) => (
        <button type="button" onClick={onSelect}>
            {children}
        </button>
    );
    const Excalidraw = (props: ExcalidrawProps) => {
        excalidraw.props = props;
        return (
            <div data-testid="excalidraw" ref={(node) => node?.addEventListener('keydown', excalidraw.receiveKey)}>
                {props.children}
            </div>
        );
    };
    return {
        Excalidraw,
        MainMenu,
        FONT_FAMILY: {},
        languages: [{ code: 'en' }],
        CaptureUpdateAction: { NEVER: 'NEVER' },
        restoreElements: (elements: ExcalidrawElement[]) => elements.map((element) => ({ ...element, width: 110 })),
        newElementWith: (element: ExcalidrawElement, updates: Partial<ExcalidrawElement>) => ({
            ...element,
            ...updates,
            version: element.version + 1,
        }),
    };
});

const EDITOR_STORAGE_KEYS = ['mermaid-to-excalidraw', 'publish-library-data'];

const createSync = ({ isReadOnly = false } = {}) =>
    ({
        getElements: () => [],
        attachEditor: vi.fn(),
        detachEditor: vi.fn(),
        handleEditorChange: vi.fn(),
        handlePointerUpdate: vi.fn(),
        isReadOnly: () => isReadOnly,
        subscribeReadOnly: () => () => {},
    }) as unknown as WhiteboardSync;

const createEditorAPI = () => ({ updateScene: vi.fn() }) as unknown as ExcalidrawImperativeAPI;

const changeAppState = (appState: Partial<AppState>) => {
    excalidraw.props?.onChange?.([], appState as AppState, {});
};

type EditorProps = ComponentProps<typeof WhiteboardEditor>;

const renderEditor = (overrides: Partial<EditorProps> = {}) => {
    const props: EditorProps = {
        sync: createSync(),
        theme: 'light',
        langCode: 'en_US',
        canResetCanvas: true,
        onRequestClear: vi.fn(),
        onOpenHelp: vi.fn(),
        isHelpOpen: false,
        ...overrides,
    };
    const result = render(<WhiteboardEditor {...props} />);
    return {
        ...result,
        props,
        rerender: (changes: Partial<EditorProps>) => result.rerender(<WhiteboardEditor {...props} {...changes} />),
    };
};

describe('WhiteboardEditor', () => {
    afterEach(() => {
        window.localStorage.clear();
        excalidraw.props = null;
        excalidraw.receivedKeys.length = 0;
    });

    describe('clearing the whiteboard', () => {
        const pressClearShortcuts = (target: Element) => {
            fireEvent.keyDown(target, { key: 'Delete', ctrlKey: true });
            fireEvent.keyDown(target, { key: 'Backspace', ctrlKey: true });
            fireEvent.keyDown(target, { key: 'Delete', metaKey: true });
            fireEvent.keyDown(target, { key: 'Backspace', metaKey: true });
        };

        it('is in the main menu, under Export image, for hosts only, following a role change mid-meeting', () => {
            const { rerender } = renderEditor({ canResetCanvas: false });
            expect(screen.getByRole('button', { name: 'Export image' })).toBeVisible();
            expect(screen.queryByRole('button', { name: 'Clear whiteboard' })).toBeNull();

            rerender({ canResetCanvas: true });
            expect(screen.getByRole('button', { name: 'Export image' })).toBeVisible();
            expect(screen.getByRole('button', { name: 'Clear whiteboard' })).toBeVisible();
        });

        it('asks for confirmation from the menu, without clearing', () => {
            const api = createEditorAPI();
            const { props } = renderEditor();
            excalidraw.props?.excalidrawAPI?.(api);

            fireEvent.click(screen.getByRole('button', { name: 'Clear whiteboard' }));

            expect(props.onRequestClear).toHaveBeenCalledTimes(1);
            expect(props.onRequestClear).toHaveBeenCalledWith(expect.any(Function));
            expect(api.updateScene).not.toHaveBeenCalled();
        });

        it('asks for confirmation on Ctrl or Cmd with Delete or Backspace for a host, and keeps the keys from Excalidraw', () => {
            const { props } = renderEditor();

            pressClearShortcuts(screen.getByTestId('excalidraw'));

            expect(props.onRequestClear).toHaveBeenCalledTimes(4);
            expect(excalidraw.receivedKeys).toEqual([]);
        });

        it('does nothing on the shortcut for a participant who is not host, until they become host', () => {
            const { props, rerender } = renderEditor({ canResetCanvas: false });

            pressClearShortcuts(screen.getByTestId('excalidraw'));
            fireEvent.keyDown(screen.getByTestId('excalidraw'), { key: 'Delete' });
            expect(props.onRequestClear).not.toHaveBeenCalled();
            expect(excalidraw.receivedKeys).toEqual(['Delete']);

            rerender({ canResetCanvas: true });
            pressClearShortcuts(screen.getByTestId('excalidraw'));
            expect(props.onRequestClear).toHaveBeenCalledTimes(4);
        });

        it('is not offered while the whiteboard is read-only', () => {
            const { props } = renderEditor({ sync: createSync({ isReadOnly: true }) });

            pressClearShortcuts(screen.getByTestId('excalidraw'));

            expect(screen.queryByRole('button', { name: 'Clear whiteboard' })).toBeNull();
            expect(props.onRequestClear).not.toHaveBeenCalled();
        });

        it('leaves the keys to a text being typed, where they delete a word or a line', () => {
            const { props } = renderEditor();
            const textEditor = document.createElement('textarea');
            screen.getByTestId('excalidraw').appendChild(textEditor);

            fireEvent.keyDown(textEditor, { key: 'Backspace', ctrlKey: true });

            expect(props.onRequestClear).not.toHaveBeenCalled();
            expect(excalidraw.receivedKeys).toEqual(['Backspace']);
        });
    });

    it("opens Meet's shortcuts instead of Excalidraw's Help dialog", () => {
        const api = createEditorAPI();
        const { props } = renderEditor();
        excalidraw.props?.excalidrawAPI?.(api);

        changeAppState({ openDialog: { name: 'help' } });

        expect(props.onOpenHelp).toHaveBeenCalledTimes(1);
        expect(api.updateScene).toHaveBeenCalledWith({ appState: { openDialog: null } });

        changeAppState({ openDialog: null });
        expect(props.onOpenHelp).toHaveBeenCalledTimes(1);
    });

    it('removes Mermaid and library publish drafts left over from a previous session when the board opens', () => {
        EDITOR_STORAGE_KEYS.forEach((key) => window.localStorage.setItem(key, 'draft'));

        renderEditor();

        EDITOR_STORAGE_KEYS.forEach((key) => expect(window.localStorage.getItem(key)).toBeNull());
    });

    it('removes the drafts and detaches the editor when the board closes', () => {
        const sync = createSync();
        const { unmount } = renderEditor({ sync });
        EDITOR_STORAGE_KEYS.forEach((key) => window.localStorage.setItem(key, 'draft'));

        unmount();

        EDITOR_STORAGE_KEYS.forEach((key) => expect(window.localStorage.getItem(key)).toBeNull());
        expect(sync.detachEditor).toHaveBeenCalledTimes(1);
    });

    it('closes the sidebar as soon as it switches to the shape library', () => {
        const sync = createSync();
        const api = createEditorAPI();
        renderEditor({ sync });
        excalidraw.props?.excalidrawAPI?.(api);

        changeAppState({ openSidebar: { name: 'default', tab: 'search' } });
        expect(api.updateScene).not.toHaveBeenCalled();

        changeAppState({ openSidebar: { name: 'default', tab: 'library' } });
        expect(api.updateScene).toHaveBeenCalledWith({ appState: { openSidebar: null } });
        expect(sync.attachEditor).toHaveBeenCalledWith(api);
        expect(sync.handleEditorChange).toHaveBeenCalledTimes(2);
    });

    describe('a text committed before its font loaded', () => {
        const narrowText = { id: 'text', type: 'text', isDeleted: false, version: 1, width: 88, height: 25 };

        const createTextEditorAPI = () =>
            ({
                updateScene: vi.fn(),
                getSceneElementsIncludingDeleted: () => [narrowText],
                getAppState: () => ({ editingTextElement: null }),
            }) as unknown as ExcalidrawImperativeAPI;

        it('grows to the loaded font as soon as a font loads, kept out of the undo history', () => {
            const api = createTextEditorAPI();
            renderEditor();
            excalidraw.props?.excalidrawAPI?.(api);

            document.fonts.dispatchEvent(new Event('loadingdone'));

            expect(api.updateScene).toHaveBeenCalledWith({
                elements: [{ ...narrowText, width: 110, version: 2 }],
                captureUpdate: 'NEVER',
            });
        });

        it('is left alone once the whiteboard closes', () => {
            const api = createTextEditorAPI();
            renderEditor();
            excalidraw.props?.excalidrawAPI?.(api);

            cleanup();
            document.fonts.dispatchEvent(new Event('loadingdone'));

            expect(api.updateScene).not.toHaveBeenCalled();
        });
    });
});
