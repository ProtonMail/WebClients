import type { AppState, ExcalidrawImperativeAPI, ExcalidrawProps } from '@excalidraw/excalidraw/types';
import { cleanup, render, screen } from '@testing-library/react';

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
        isReadOnly: () => false,
        subscribeReadOnly: () => () => {},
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

    describe('Help dialog focus without its hidden links', () => {
        const element = (tag: string, attributes: Record<string, string>, ...children: (Node | string)[]) => {
            const node = document.createElement(tag);
            Object.entries(attributes).forEach(([name, value]) => node.setAttribute(name, value));
            node.append(...children);
            return node;
        };

        const openHelp = (...content: Node[]) => {
            const dialog = element(
                'div',
                { class: 'Modal HelpDialog', role: 'dialog', 'aria-labelledby': 'dialog-title' },
                element('div', { class: 'Modal__content', tabindex: '0' }, ...content)
            );
            document.body.appendChild(dialog);
            render(<WhiteboardEditor sync={createSync()} theme="light" langCode="en_US" />);
            changeAppState({ openDialog: { name: 'help' } });
            vi.runAllTimers();
            return dialog;
        };

        const pressTab = (target: Element, shiftKey = false) => {
            const tab = new KeyboardEvent('keydown', { key: 'Tab', shiftKey, bubbles: true, cancelable: true });
            target.dispatchEvent(tab);
            return tab;
        };

        beforeEach(() => vi.useFakeTimers());

        afterEach(() => {
            document.querySelectorAll('.HelpDialog').forEach((dialog) => dialog.remove());
            vi.useRealTimers();
        });

        it('focuses the dialog content and keeps Tab there when the dialog has no Close button', () => {
            const dialog = openHelp(
                element('h2', { id: 'editor-1-dialog-title', class: 'Dialog__title' }, 'Help'),
                element(
                    'div',
                    { class: 'HelpDialog__header' },
                    element('a', { href: 'https://docs.excalidraw.com' }, 'Docs')
                )
            );
            const content = dialog.querySelector('.Modal__content');

            expect(document.activeElement).toBe(content);
            expect(pressTab(content!).defaultPrevented).toBe(true);
            expect(document.activeElement).toBe(content);
            expect(screen.getByRole('dialog', { name: 'Help' })).toBe(dialog);
        });

        it('focuses the Close button and keeps Tab and Shift+Tab on it at the mobile breakpoint', () => {
            const close = element('button', { class: 'Dialog__close', type: 'button' }, 'Close');
            openHelp(close);

            expect(document.activeElement).toBe(close);
            expect(pressTab(close).defaultPrevented).toBe(true);
            expect(pressTab(close, true).defaultPrevented).toBe(true);
            expect(document.activeElement).toBe(close);
        });

        it('does not move focus again on later changes while Help stays open', () => {
            openHelp();
            const outside = document.createElement('button');
            document.body.appendChild(outside);
            outside.focus();

            changeAppState({ openDialog: { name: 'help' } });
            vi.runAllTimers();

            expect(document.activeElement).toBe(outside);
            outside.remove();
        });

        it('follows the Close button when the viewport crosses the mobile breakpoint while Help is open', () => {
            const dialog = openHelp();
            const content = dialog.querySelector<HTMLElement>('.Modal__content')!;

            const close = element('button', { class: 'Dialog__close', type: 'button' }, 'Close');
            content.append(close);
            pressTab(content);
            expect(document.activeElement).toBe(close);

            close.remove();
            expect(pressTab(document.body).defaultPrevented).toBe(true);
            expect(document.activeElement).toBe(content);
        });

        it('leaves Tab alone once Help closes', () => {
            openHelp();

            changeAppState({ openDialog: null });

            expect(pressTab(document.body).defaultPrevented).toBe(false);
        });

        it('leaves Tab alone once the whiteboard closes with Help open', () => {
            openHelp();

            cleanup();

            expect(pressTab(document.body).defaultPrevented).toBe(false);
        });

        it('leaves Tab to a dialog opened over Help', () => {
            openHelp();
            const leave = element('button', { type: 'button' }, 'Leave');
            document.body.appendChild(leave);
            leave.focus();

            expect(pressTab(leave).defaultPrevented).toBe(false);
            expect(document.activeElement).toBe(leave);
            leave.remove();
        });
    });
});
