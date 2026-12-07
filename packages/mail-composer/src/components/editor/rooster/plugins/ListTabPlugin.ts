import { setModelIndentation } from 'roosterjs-content-model-api';
import { ChangeSource } from 'roosterjs-content-model-dom';
import type { EditorPlugin, IEditor, PluginEvent } from 'roosterjs-content-model-types';

/**
 * roosterjs 9 only indents a list item on Tab when the caret is at the start of the item,
 * and inserts spaces anywhere else. roosterjs 8 indents (Shift+Tab outdents) the item wherever the caret is,
 * and every selected block when the focus of the selection, the end the user stopped selecting at, is in a list item.
 * Must be registered before EditPlugin, which ignores a Tab key down that is already default prevented.
 */
export default class ListTabPlugin implements EditorPlugin {
    private editor: IEditor | null = null;

    getName() {
        return 'ListTab';
    }

    initialize(editor: IEditor) {
        this.editor = editor;
    }

    dispose() {
        this.editor = null;
    }

    onPluginEvent(event: PluginEvent) {
        if (!this.editor || event.eventType !== 'keyDown') {
            return;
        }

        const { rawEvent } = event;
        const selection = this.editor.getDOMSelection();
        if (
            rawEvent.key !== 'Tab' ||
            rawEvent.defaultPrevented ||
            rawEvent.ctrlKey ||
            rawEvent.metaKey ||
            rawEvent.altKey ||
            selection?.type !== 'range'
        ) {
            return;
        }

        const { range, isReverted } = selection;
        const focusNode = isReverted ? range.startContainer : range.endContainer;
        if (this.editor.getDOMHelper().findClosestElementAncestor(focusNode, 'LI,TABLE')?.tagName !== 'LI') {
            return;
        }

        this.editor.formatContentModel(
            (model, context) => {
                setModelIndentation(model, rawEvent.shiftKey ? 'outdent' : 'indent', undefined, context);
                rawEvent.preventDefault();
                return true;
            },
            {
                apiName: 'handleTabKey',
                rawEvent,
                changeSource: ChangeSource.Keyboard,
                getChangeData: () => rawEvent.which,
            }
        );
    }
}
