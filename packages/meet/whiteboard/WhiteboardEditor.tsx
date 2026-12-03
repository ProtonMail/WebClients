import { useEffect, useRef } from 'react';

import { Excalidraw, MainMenu, languages } from '@excalidraw/excalidraw';
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types';
import type { AppState, ExcalidrawImperativeAPI, ExcalidrawProps } from '@excalidraw/excalidraw/types';

import { removeItem } from '@proton/shared/lib/helpers/storage';

import type { WhiteboardSync } from './types';

import './WhiteboardEditor.scss';

// Excalidraw's Mermaid dialog and library publish form save their text here unencrypted.
const EDITOR_STORAGE_KEYS = ['mermaid-to-excalidraw', 'publish-library-data'];

const removeEditorDrafts = () => EDITOR_STORAGE_KEYS.forEach((key) => removeItem(key));

const uiOptions: ExcalidrawProps['UIOptions'] = {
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
}

export const WhiteboardEditor = ({ sync, theme, langCode }: WhiteboardEditorProps) => {
    const editorRef = useRef<ExcalidrawImperativeAPI | null>(null);

    useEffect(() => {
        // A crash or reload skips the unmount cleanup and leaves the drafts behind.
        removeEditorDrafts();
        return () => {
            sync.detachEditor();
            removeEditorDrafts();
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
    };

    return (
        <div className="meet-whiteboard h-full w-full">
            <Excalidraw
                excalidrawAPI={handleEditorAPI}
                initialData={{ elements: sync.getElements() }}
                onChange={handleChange}
                onPointerUpdate={sync.handlePointerUpdate}
                isCollaborating
                theme={theme}
                langCode={toExcalidrawLanguage(langCode)}
                UIOptions={uiOptions}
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
