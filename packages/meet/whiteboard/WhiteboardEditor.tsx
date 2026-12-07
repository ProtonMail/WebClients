import { type KeyboardEvent as ReactKeyboardEvent, useEffect, useRef, useSyncExternalStore } from 'react';

import {
    CaptureUpdateAction,
    Excalidraw,
    FONT_FAMILY,
    MainMenu,
    languages,
    newElementWith,
} from '@excalidraw/excalidraw';
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types';
import type { AppState, ExcalidrawImperativeAPI, ExcalidrawProps } from '@excalidraw/excalidraw/types';
import { c } from 'ttag';

import { IcArrowDownLine } from '@proton/icons/icons/IcArrowDownLine';
import { IcTrash } from '@proton/icons/icons/IcTrash';
import { removeItem } from '@proton/shared/lib/helpers/storage';

import { growTextToLoadedFonts } from './growTextToLoadedFonts';
import type { WhiteboardSync } from './types';

import './WhiteboardEditor.scss';

// Excalidraw's Mermaid dialog and library publish form save their text here unencrypted.
const EDITOR_STORAGE_KEYS = ['mermaid-to-excalidraw', 'publish-library-data'];

const removeEditorDrafts = () => EDITOR_STORAGE_KEYS.forEach((key) => removeItem(key));

// Excalidraw draws a text in the family its `fontFamily` id maps to in FONT_FAMILY, which has no Inter; it leaves
// id 4 free for a custom font. Meet's stylesheet declares Inter, so the browser loads it when a text uses it.
const INTER_FONT_FAMILY = 4;
Object.assign(FONT_FAMILY, { Inter: INTER_FONT_FAMILY });

// Excalidraw has no way to rename its "Background" color, which Meet calls "Fill". Its visible label is
// `aria-hidden` and replaced in the stylesheet, and its picker button is the only element it names with it.
const nameFillColorPicker = (fillLabel: string) =>
    document
        .querySelector('.meet-whiteboard .panelColumn > div:nth-child(2) .active-color')
        ?.setAttribute('aria-label', fillLabel);

// Excalidraw's dark theme draws the canvas through `invert(93%) hue-rotate(180deg)`, which turns this color into
// Meet's stage color (--background-weak, #2E2F42). Exports use the same color, so their background stays opaque.
const STAGE_COLOR_BEFORE_DARK_FILTER = '#d9daf0';

// Excalidraw's condition for its "To move canvas…" hint (`getHints`), whose copy it offers no way to override.
// When a sidebar does not fit, or on mobile, Excalidraw renders no hint at all.
const showsCanvasPanningHint = (elements: readonly ExcalidrawElement[], appState: AppState) =>
    !(appState.openSidebar?.tab === 'search' && appState.searchMatches.length) &&
    appState.activeTool.type === 'selection' &&
    !elements.some(({ id, isDeleted }) => !isDeleted && appState.selectedElementIds[id]) &&
    !appState.selectionElement &&
    !appState.editingTextElement &&
    !appState.croppingElementId;

const uiOptions: ExcalidrawProps['UIOptions'] = {
    tools: { image: false },
    canvasActions: {
        loadScene: false,
        saveToActiveFile: false,
        export: false,
        toggleTheme: null,
        saveAsImage: true,
        clearCanvas: false,
        changeViewBackgroundColor: false,
    },
};

// Excalidraw opens its own reset dialog on these keys whatever `canvasActions.clearCanvas` says.
const isClearShortcut = (event: ReactKeyboardEvent) =>
    (event.ctrlKey || event.metaKey) && (event.key === 'Delete' || event.key === 'Backspace');

// In a text field the same keys delete a word or a line, and Excalidraw leaves them to it.
const isTextField = (target: EventTarget) =>
    target instanceof HTMLTextAreaElement ||
    (target instanceof HTMLInputElement && ['text', 'number', 'password'].includes(target.type));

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
    onRequestClear: (clear: () => void) => void;
    onOpenHelp: () => void;
    isHelpOpen: boolean;
}

export const WhiteboardEditor = ({
    sync,
    theme,
    langCode,
    canResetCanvas,
    onRequestClear,
    onOpenHelp,
    isHelpOpen,
}: WhiteboardEditorProps) => {
    const wrapperRef = useRef<HTMLDivElement>(null);
    const editorRef = useRef<ExcalidrawImperativeAPI | null>(null);
    const isReadOnly = useSyncExternalStore(sync.subscribeReadOnly, sync.isReadOnly);
    const canClear = canResetCanvas && !isReadOnly;
    const fillLabel = c('Label').t`Fill`;
    const mainMenuLabel = c('Label').t`Whiteboard menu`;
    const canvasPanningHint = c('Info').t`To move around, drag with the hand tool, or hold Space while dragging`;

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
            document.fonts.removeEventListener('loadingdone', growTextOnFontLoad);
        };
    }, [sync]);

    const getMainMenuTrigger = () => wrapperRef.current?.querySelector<HTMLElement>('.main-menu-trigger');

    const handleEditorAPI = (api: ExcalidrawImperativeAPI) => {
        editorRef.current = api;
        sync.attachEditor(api);
    };

    const clearBoard = () => {
        const api = editorRef.current;
        api?.updateScene({
            elements: api
                .getSceneElementsIncludingDeleted()
                .map((element) => newElementWith(element, { isDeleted: true })),
            appState: { selectedElementIds: {} },
            captureUpdate: CaptureUpdateAction.IMMEDIATELY,
        });
    };

    const handleKeyDownCapture = (event: ReactKeyboardEvent) => {
        if (!isClearShortcut(event) || isTextField(event.target)) {
            return;
        }
        event.stopPropagation();
        if (canClear) {
            onRequestClear(clearBoard);
        }
    };

    const requestClearFromMenu = () => {
        // The confirmation returns focus to what had it when it opened, and the menu item is gone by then.
        getMainMenuTrigger()?.focus();
        onRequestClear(clearBoard);
    };

    const handleChange = (elements: readonly ExcalidrawElement[], appState: AppState) => {
        sync.handleEditorChange(elements, appState);
        nameFillColorPicker(fillLabel);
        const mainMenuTrigger = getMainMenuTrigger();
        mainMenuTrigger?.setAttribute('aria-label', mainMenuLabel);
        mainMenuTrigger?.setAttribute('aria-expanded', String(appState.openMenu === 'canvas'));
        wrapperRef.current?.querySelector('.help-icon')?.setAttribute('aria-expanded', String(isHelpOpen));
        const hint = wrapperRef.current?.querySelector('.HintViewer > span');
        if (hint && showsCanvasPanningHint(elements, appState)) {
            hint.textContent = canvasPanningHint;
        }
        // The search sidebar (Ctrl+F) has a library tab, and the library can publish drawings to Excalidraw's servers.
        if (appState.openSidebar?.tab === 'library') {
            editorRef.current?.updateScene({ appState: { openSidebar: null } });
        }
        // Meet lists the shortcuts in its own side panel; Excalidraw's Help dialog links to other sites.
        if (appState.openDialog?.name === 'help') {
            editorRef.current?.updateScene({ appState: { openDialog: null } });
            onOpenHelp();
        }
    };

    return (
        <div
            ref={wrapperRef}
            className="meet-whiteboard bg-weak h-full w-full"
            style={{ '--meet-whiteboard-fill-label': JSON.stringify(fillLabel) }}
            onKeyDownCapture={handleKeyDownCapture}
        >
            <Excalidraw
                excalidrawAPI={handleEditorAPI}
                initialData={{
                    elements: sync.getElements(),
                    appState: {
                        currentItemFontFamily: INTER_FONT_FAMILY,
                        viewBackgroundColor: theme === 'dark' ? STAGE_COLOR_BEFORE_DARK_FILTER : undefined,
                        // Exports then look like the board on the stage unless someone turns dark mode off.
                        exportWithDarkMode: theme === 'dark',
                    },
                }}
                onChange={handleChange}
                onPointerUpdate={sync.handlePointerUpdate}
                viewModeEnabled={isReadOnly}
                theme={theme}
                langCode={toExcalidrawLanguage(langCode)}
                UIOptions={uiOptions}
                validateEmbeddable={false}
                aiEnabled={false}
            >
                <MainMenu>
                    <MainMenu.Item
                        icon={<IcArrowDownLine />}
                        onSelect={() =>
                            editorRef.current?.updateScene({ appState: { openDialog: { name: 'imageExport' } } })
                        }
                    >
                        {c('Action').t`Export image`}
                    </MainMenu.Item>
                    {canClear && (
                        <MainMenu.Group>
                            <MainMenu.Item icon={<IcTrash />} onSelect={requestClearFromMenu}>
                                {c('Action').t`Clear whiteboard`}
                            </MainMenu.Item>
                        </MainMenu.Group>
                    )}
                </MainMenu>
            </Excalidraw>
        </div>
    );
};
