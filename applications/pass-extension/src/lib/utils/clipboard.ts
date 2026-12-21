import { textareaCopy } from '@proton/pass/lib/clipboard/utils';

import { sendSafariMessage } from './safari';

export const writeClipboardText = (content: string): Promise<void> =>
    (navigator.clipboard?.writeText(content) ?? Promise.reject()).catch(() => {
        /* navigator.clipboard.writeText currently doesn't work on Safari content script and
         * will throw NotAllowedError. So we copy through the native app instead. */
        if (BUILD_TARGET === 'safari') {
            void sendSafariMessage({
                writeToClipboard: {
                    Content: content,
                },
            });
        } else {
            /* Workaround for some websites where the autofill dropdown's
             * clipboard write is blocked by the host page's permissions policy */
            textareaCopy(content);
        }
    });
