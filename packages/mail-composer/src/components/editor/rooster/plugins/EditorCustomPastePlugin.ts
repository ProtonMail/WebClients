/* eslint-disable class-methods-use-this */
import type { BeforePasteAdapterEvent } from 'roosterjs-editor-adapter';
import { getPasteSource, wrap } from 'roosterjs-editor-dom';
import type {
    AttributeCallbackMap,
    BeforePasteEvent,
    EditorPlugin,
    IEditor,
    PluginEvent,
} from 'roosterjs-editor-types';
import { ChangeSource, KnownPasteSourceType, PluginEventType } from 'roosterjs-editor-types';

import { transformLinkify } from '@proton/shared/lib/mail/transformLinkify';

import { EMBEDDABLE_TYPES } from '../../constants';
import { forgetOriginalStylesOnPaste } from '../helpers/originalStyles';
import { removeProtonClassNames } from '../helpers/protonClassNames';

/**
 * Handles custom behavior when pasting content on top of the current rooster paste plugin
 */
class EditorCustomPastePlugin implements EditorPlugin {
    private editor: IEditor | undefined;

    private onPasteFiles: ((files: File[]) => void) | undefined;

    private isPastedImageAllowed: ((image: HTMLImageElement) => boolean) | undefined;

    private imagesBeforeDrop: Set<HTMLImageElement> | undefined;

    private disposeDropHandler: (() => void) | undefined;

    private readonly PROTOCOLS = ['http:', 'https:', 'mailto:', 'tel:'];

    /**
     * @param isPastedImageAllowed Images pasted or dropped in the editor are left out when it returns false
     */
    constructor(onPasteFiles: (files: File[]) => void, isPastedImageAllowed?: (image: HTMLImageElement) => boolean) {
        this.editor = undefined;
        this.onPasteFiles = onPasteFiles;
        this.isPastedImageAllowed = isPastedImageAllowed;
    }

    getName() {
        return 'EditorCustomPastePlugin';
    }

    initialize(editor: IEditor) {
        this.editor = editor;

        if (this.isPastedImageAllowed) {
            this.disposeDropHandler = editor.addDomEventHandler('drop', () => {
                this.imagesBeforeDrop = new Set(editor.queryElements('img'));
            });
        }
    }

    dispose() {
        this.disposeDropHandler?.();
        this.disposeDropHandler = undefined;
    }

    onPluginEvent(event: PluginEvent) {
        if (!this.editor) {
            return;
        }

        if (event.eventType === PluginEventType.ContentChanged && event.source === ChangeSource.Drop) {
            this.removeDroppedImagesNotAllowed();
            return;
        }

        if (event.eventType !== PluginEventType.BeforePaste) {
            return;
        }

        if (this.handleUrlPaste(event)) {
            return;
        }

        this.updateSanitizingOptions(event);
        this.linkifyPlainTextContent(event);
        this.removePastedImagesNotAllowed(event);
        this.handlePasteImage(event);
    }

    private getImagesNotAllowed(images: HTMLImageElement[]) {
        const isPastedImageAllowed = this.isPastedImageAllowed;
        return isPastedImageAllowed ? images.filter((image) => !isPastedImageAllowed(image)) : [];
    }

    private removePastedImagesNotAllowed(event: BeforePasteEvent) {
        this.getImagesNotAllowed(Array.from(event.fragment.querySelectorAll('img'))).forEach((image) => image.remove());
    }

    /**
     * A drop is inserted by the browser, without a paste event, so its images are removed once they are in the content
     */
    private removeDroppedImagesNotAllowed() {
        const imagesBeforeDrop = this.imagesBeforeDrop;
        this.imagesBeforeDrop = undefined;

        if (!imagesBeforeDrop) {
            return;
        }

        const droppedImages = (this.editor?.queryElements('img') || []).filter((image) => !imagesBeforeDrop.has(image));
        const images = this.getImagesNotAllowed(droppedImages);

        if (images.length) {
            this.editor?.addUndoSnapshot(() => {
                images.forEach((image) => image.remove());
            }, ChangeSource.Drop);
        }
    }

    private validateUrl(urlString: string): URL | undefined {
        try {
            const url = new URL(urlString);
            return this.PROTOCOLS.includes(url.protocol as (typeof this.PROTOCOLS)[number]) ? url : undefined;
        } catch {
            return undefined;
        }
    }

    /**
     * Handles pasting a URL when text is selected in the editor
     * If a valid URL is pasted while text is selected, converts the selected text into a link
     * @returns true if URL was successfully pasted as a link, false otherwise
     */
    private handleUrlPaste(event: BeforePasteEvent): boolean {
        const { clipboardData } = event;
        const isPlainTextContent =
            clipboardData.text && clipboardData.types.length === 1 && clipboardData.types[0] === 'text/plain';

        if (!isPlainTextContent || !this.editor) {
            return false;
        }

        const url = this.validateUrl(clipboardData.text.trim());

        if (!url) {
            return false;
        }

        const selection = this.editor.getSelectionRange();

        if (!selection || selection.collapsed) {
            return false;
        }

        const selectedText = selection.cloneContents()?.textContent;

        if (!selectedText) {
            return false;
        }

        const link = document.createElement('a');
        link.href = url.toString();
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.textContent = selectedText;

        this.editor.deleteSelectedContent();
        this.editor.insertNode(link);

        event.fragment.textContent = '';
        return true;
    }

    private validateLink(link: string, htmlElement: HTMLElement) {
        const url = this.validateUrl(link);
        if (url) {
            return link;
        }
        htmlElement.removeAttribute('href');
        return '';
    }

    private updateSanitizingOptions(event: BeforePasteEvent) {
        if ('domToModelOption' in event) {
            this.updateDomToModelOption(event as BeforePasteAdapterEvent);
            return;
        }

        const callbackMap: AttributeCallbackMap = {
            href: (link: string, element: HTMLElement) => this.validateLink(link, element),
        };
        event.sanitizingOption.attributeCallbacks = callbackMap;
        event.sanitizingOption.additionalAllowedAttributes = ['bgcolor'];
        event.sanitizingOption.additionalTagReplacements = {
            INPUT: null,
            TEXTAREA: null,
            FORM: null,
        };
    }

    /**
     * roosterjs 9 through its adapter ignores sanitizingOption and only applies domToModelOption.
     * Links have their own processor, which attributeSanitizers never reach, so href is checked by a link parser.
     * Input and textarea are in the built-in allowed tags, which win over additionalDisallowedTags.
     */
    private updateDomToModelOption({ domToModelOption, fragment }: BeforePasteAdapterEvent) {
        domToModelOption.additionalFormatParsers.link = [
            ...(domToModelOption.additionalFormatParsers.link ?? []),
            (format) => {
                if (format.href && !this.validateUrl(format.href)) {
                    delete format.href;
                }
            },
        ];
        const ignore = () => {};
        domToModelOption.processorOverride.input = ignore;
        domToModelOption.processorOverride.textarea = ignore;
        domToModelOption.processorOverride.form = ignore;
        // roosterjs 8 drops every class on paste, roosterjs 9 keeps the ones protonClassNames preserves
        removeProtonClassNames(fragment);
        forgetOriginalStylesOnPaste(domToModelOption.additionalFormatParsers);
    }

    private handlePasteImage(event: BeforePasteEvent) {
        const {
            clipboardData: { image, rawHtml, files },
        } = event;

        /**
         * When pasting content from Word or OneNote, there are multiple clipboardDate.types and an image inside the event.
         * So be careful if you want to base yourself on those ones
         *
         * Be careful to check those 3 points:
         * - Image should exist
         * - RawHTML should be null or contain a single image
         * - Image type should contain an allowed type
         */
        if (files && files.length > 0) {
            // If pasting a combination of images and files, add everything as attachments
            if (image) {
                event.fragment.textContent = '';
            }
            this.onPasteFiles?.(image ? [image, ...files] : files);
        } else if (
            image &&
            (rawHtml === null || getPasteSource(event, true) === KnownPasteSourceType.SingleImage) &&
            EMBEDDABLE_TYPES.includes(image.type)
        ) {
            // we replace pasted content by empty string
            event.fragment.textContent = '';
            const pasteImage = this.onPasteFiles;
            if (pasteImage) {
                this.editor?.focus();
                // Need to wait to focus before pasting
                setTimeout(() => {
                    pasteImage([image]);
                }, 0);
            }
        }
    }

    private linkifyPlainTextContent(event: BeforePasteEvent) {
        const isPlainTextContent =
            event.clipboardData.text &&
            event.clipboardData.types.length === 1 &&
            event.clipboardData.types[0] === 'text/plain';

        if (!isPlainTextContent) {
            return;
        }

        const text = event.clipboardData.text;

        // Clear textContent in order to force rooster paste fragment
        event.fragment.textContent = '';

        const NBSP_HTML = '\u00A0';
        const fragment = event.fragment;

        // Paste text
        text.split('\n').forEach((line, index, lines) => {
            line = line
                .replace(/^ /g, NBSP_HTML)
                .replace(/\r/g, '')
                .replace(/ {2}/g, ' ' + NBSP_HTML);
            const span = document.createElement('span');
            span.innerHTML = transformLinkify({ content: line });

            /**
             * There are three possible scenarios:
             * 1. Single line: Paste as is
             * 2. Two lines: Add <br> between the lines
             * 3. Three or more lines:
             *   - For first and last line, paste as is.
             *   - For middle lines, wrap with DIV, and add <br> if it's an empty line.
             */
            if (lines.length == 2 && index == 0) {
                // 1 of 2 lines scenario, add BR
                fragment.appendChild(span);
                fragment.appendChild(document.createElement('br'));
            } else if (index > 0 && index < lines.length - 1) {
                // Middle line of >=3 lines scenario, wrap with DIV
                fragment.appendChild(wrap(line == '' ? document.createElement('br') : span));
            } else {
                // All others, paste as it is
                fragment.appendChild(span);
            }
        });
    }
}

export default EditorCustomPastePlugin;
