import { setModelIndentation } from 'roosterjs-content-model-api';
import { ChangeSource, getOperationalBlocks, isBlockGroupOfType } from 'roosterjs-content-model-dom';
import type { EditorPlugin, IEditor, PluginEvent } from 'roosterjs-content-model-types';

/**
 * roosterjs 9 only indents a list item on Tab when the caret is at the start of the item,
 * and inserts spaces anywhere else. roosterjs 8 indents (Shift+Tab outdents) the item wherever the caret is.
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
        if (
            rawEvent.key !== 'Tab' ||
            rawEvent.defaultPrevented ||
            rawEvent.ctrlKey ||
            rawEvent.metaKey ||
            rawEvent.altKey ||
            this.editor.getDOMSelection()?.type !== 'range'
        ) {
            return;
        }

        this.editor.formatContentModel(
            (model, context) => {
                const blocks = getOperationalBlocks(model, ['ListItem', 'TableCell'], []);
                if (blocks.length !== 1 || !isBlockGroupOfType(blocks[0].block, 'ListItem')) {
                    return false;
                }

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
