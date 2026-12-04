import { type KeyboardEvent as ReactKeyboardEvent, useEffect, useRef, useSyncExternalStore } from 'react';

import { CaptureUpdateAction, Excalidraw, MainMenu, languages } from '@excalidraw/excalidraw';
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types';
import type { AppState, ExcalidrawImperativeAPI, ExcalidrawProps } from '@excalidraw/excalidraw/types';

import { removeItem } from '@proton/shared/lib/helpers/storage';

import { growTextToLoadedFonts } from './growTextToLoadedFonts';
import type { WhiteboardSync } from './types';

import './WhiteboardEditor.scss';

// Excalidraw's Mermaid dialog and library publish form save their text here unencrypted.
const EDITOR_STORAGE_KEYS = ['mermaid-to-excalidraw', 'publish-library-data'];

const removeEditorDrafts = () => EDITOR_STORAGE_KEYS.forEach((key) => removeItem(key));

const uiOptionsWithReset: ExcalidrawProps['UIOptions'] = {
    tools: { image: false },
    canvasActions: {
        loadScene: false,
        saveToActiveFile: false,
        export: false,
        toggleTheme: null,
        saveAsImage: true,
        clearCanvas: true,
        changeViewBackgroundColor: true,
    },
};

const uiOptionsWithoutReset: ExcalidrawProps['UIOptions'] = {
    ...uiOptionsWithReset,
    canvasActions: { ...uiOptionsWithReset.canvasActions, clearCanvas: false },
};

// Excalidraw opens its reset dialog on Ctrl or Cmd with Delete or Backspace whatever `canvasActions.clearCanvas` says.
const stopResetShortcut = (event: ReactKeyboardEvent) => {
    const isResetKey = event.key === 'Delete' || event.key === 'Backspace';
    if ((event.ctrlKey || event.metaKey) && isResetKey) {
        event.stopPropagation();
    }
};

// With its links hidden, the Help dialog's only Tab stop is its body, or its Close button, which Excalidraw
// renders only below its mobile breakpoint and adds or removes when the viewport crosses it.
const getHelpFocusStop = () => {
    const content = document.querySelector<HTMLElement>('.HelpDialog .Modal__content');
    return content?.querySelector<HTMLElement>('.Dialog__close') ?? content;
};

const isFocusInHelpOrLost = (target: EventTarget | null, stop: HTMLElement) =>
    target === document.body || !!stop.closest('.HelpDialog')?.contains(target as Node);

const keepTabInHelp = (event: KeyboardEvent) => {
    const stop = getHelpFocusStop();
    if (event.key === 'Tab' && stop && isFocusInHelpOrLost(event.target, stop)) {
        event.preventDefault();
        stop.focus();
    }
};

const focusHelpWithoutHiddenLinks = () => {
    setTimeout(() => {
        const content = document.querySelector<HTMLElement>('.HelpDialog .Modal__content');
        // Excalidraw labels its dialogs with `dialog-title`, but renders the title with a per-editor id prefix.
        const title = content?.querySelector('.Dialog__title');
        if (title?.id) {
            content?.closest('[role="dialog"]')?.setAttribute('aria-labelledby', title.id);
        }
        getHelpFocusStop()?.focus();
    });
};

const toExcalidrawLanguage = (locale: string) => {
    const normalized = locale.replace('_', '-').toLowerCase();
    const languageCodes = languages.map((language) => language.code);
    const prefix = normalized.split('-')[0];
    return (
        languageCodes.find((code) => code.toLowerCase() === normalized) ??
        languageCodes.find((code) => code.toLowerCase().split('-')[0] === prefix) ??
        'en'
    );
};

interface WhiteboardEditorProps {
    sync: WhiteboardSync;
    theme: 'light' | 'dark';
    langCode: string;
    canResetCanvas: boolean;
}

export const WhiteboardEditor = ({ sync, theme, langCode, canResetCanvas }: WhiteboardEditorProps) => {
    const editorRef = useRef<ExcalidrawImperativeAPI | null>(null);
    const isHelpOpenRef = useRef(false);
    const isReadOnly = useSyncExternalStore(sync.subscribeReadOnly, sync.isReadOnly);

    useEffect(() => {
        // A crash or reload skips the unmount cleanup and leaves the drafts behind.
        removeEditorDrafts();
        const growTextOnFontLoad = () => {
            const api = editorRef.current;
            const elements =
                api &&
                growTextToLoadedFonts(api.getSceneElementsIncludingDeleted(), api.getAppState().editingTextElement?.id);
            if (elements) {
                api.updateScene({ elements, captureUpdate: CaptureUpdateAction.NEVER });
            }
        };
        document.fonts.addEventListener('loadingdone', growTextOnFontLoad);
        return () => {
            sync.detachEditor();
            removeEditorDrafts();
            document.removeEventListener('keydown', keepTabInHelp, true);
            document.fonts.removeEventListener('loadingdone', growTextOnFontLoad);
        };
    }, [sync]);

    const handleEditorAPI = (api: ExcalidrawImperativeAPI) => {
        editorRef.current = api;
        sync.attachEditor(api);
    };

    const handleChange = (elements: readonly ExcalidrawElement[], appState: AppState) => {
        sync.handleEditorChange(elements, appState);
        // The search sidebar (Ctrl+F) has a library tab, and the library can publish drawings to Excalidraw's servers.
        if (appState.openSidebar?.tab === 'library') {
            editorRef.current?.updateScene({ appState: { openSidebar: null } });
        }
        const isHelpOpen = appState.openDialog?.name === 'help';
        if (isHelpOpen && !isHelpOpenRef.current) {
            document.addEventListener('keydown', keepTabInHelp, true);
            focusHelpWithoutHiddenLinks();
        } else if (!isHelpOpen && isHelpOpenRef.current) {
            document.removeEventListener('keydown', keepTabInHelp, true);
        }
        isHelpOpenRef.current = isHelpOpen;
    };

    return (
        <div
            className="meet-whiteboard h-full w-full"
            onKeyDownCapture={canResetCanvas ? undefined : stopResetShortcut}
        >
            <Excalidraw
                excalidrawAPI={handleEditorAPI}
                initialData={{ elements: sync.getElements() }}
                onChange={handleChange}
                onPointerUpdate={sync.handlePointerUpdate}
                isCollaborating
                viewModeEnabled={isReadOnly}
                theme={theme}
                langCode={toExcalidrawLanguage(langCode)}
                UIOptions={canResetCanvas ? uiOptionsWithReset : uiOptionsWithoutReset}
                validateEmbeddable={false}
                aiEnabled={false}
            >
                <MainMenu>
                    <MainMenu.DefaultItems.SaveAsImage />
                    <MainMenu.DefaultItems.ClearCanvas />
                    <MainMenu.DefaultItems.ChangeCanvasBackground />
                    <MainMenu.DefaultItems.Help />
                </MainMenu>
            </Excalidraw>
        </div>
    );
};
