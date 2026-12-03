import type { AppState, ExcalidrawImperativeAPI, ExcalidrawProps } from '@excalidraw/excalidraw/types';
import { render } from '@testing-library/react';

import { WhiteboardEditor } from './WhiteboardEditor';
import type { WhiteboardSync } from './types';

const excalidraw = vi.hoisted(() => ({ props: null as ExcalidrawProps | null }));

vi.mock('@excalidraw/excalidraw', () => {
    const MainMenu = () => null;
    MainMenu.DefaultItems = {
        SaveAsImage: () => null,
        ClearCanvas: () => null,
        ChangeCanvasBackground: () => null,
        Help: () => null,
    };
    const Excalidraw = (props: ExcalidrawProps) => {
        excalidraw.props = props;
        return null;
    };
    return { Excalidraw, MainMenu, languages: [{ code: 'en' }] };
});

const EDITOR_STORAGE_KEYS = ['mermaid-to-excalidraw', 'publish-library-data'];

const createSync = () =>
    ({
        getElements: () => [],
        attachEditor: vi.fn(),
        detachEditor: vi.fn(),
        handleEditorChange: vi.fn(),
        handlePointerUpdate: vi.fn(),
    }) as unknown as WhiteboardSync;

const createEditorAPI = () => ({ updateScene: vi.fn() }) as unknown as ExcalidrawImperativeAPI;

const changeAppState = (appState: Partial<AppState>) => {
    excalidraw.props?.onChange?.([], appState as AppState, {});
};

describe('WhiteboardEditor', () => {
    afterEach(() => {
        window.localStorage.clear();
        excalidraw.props = null;
    });

    it('removes Mermaid and library publish drafts left over from a previous session when the board opens', () => {
        EDITOR_STORAGE_KEYS.forEach((key) => window.localStorage.setItem(key, 'draft'));

        render(<WhiteboardEditor sync={createSync()} theme="light" langCode="en_US" />);

        EDITOR_STORAGE_KEYS.forEach((key) => expect(window.localStorage.getItem(key)).toBeNull());
    });

    it('removes the drafts and detaches the editor when the board closes', () => {
        const sync = createSync();
        const { unmount } = render(<WhiteboardEditor sync={sync} theme="light" langCode="en_US" />);
        EDITOR_STORAGE_KEYS.forEach((key) => window.localStorage.setItem(key, 'draft'));

        unmount();

        EDITOR_STORAGE_KEYS.forEach((key) => expect(window.localStorage.getItem(key)).toBeNull());
        expect(sync.detachEditor).toHaveBeenCalledTimes(1);
    });

    it('closes the sidebar as soon as it switches to the shape library', () => {
        const sync = createSync();
        const api = createEditorAPI();
        render(<WhiteboardEditor sync={sync} theme="light" langCode="en_US" />);
        excalidraw.props?.excalidrawAPI?.(api);

        changeAppState({ openSidebar: { name: 'default', tab: 'search' } });
        expect(api.updateScene).not.toHaveBeenCalled();

        changeAppState({ openSidebar: { name: 'default', tab: 'library' } });
        expect(api.updateScene).toHaveBeenCalledWith({ appState: { openSidebar: null } });
        expect(sync.attachEditor).toHaveBeenCalledWith(api);
        expect(sync.handleEditorChange).toHaveBeenCalledTimes(2);
    });
});
