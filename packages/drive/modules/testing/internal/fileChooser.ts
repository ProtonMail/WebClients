import type { ChosenFile } from '../pageObjects';

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * The browser's file chooser, for the drivers that run in the page: catches the click `open` makes on a file input
 * (the app clicks a hidden one), cancels it so no dialog opens, then gives the input `files` as the dialog does. A file
 * with a `path` comes from a folder chooser, as `webkitRelativePath`.
 */
export const chooseFilesInPage = async (open: () => Promise<void>, files: ChosenFile[]) => {
    let input: HTMLInputElement | undefined;
    const onClick = (event: MouseEvent) => {
        if (event.target instanceof HTMLInputElement && event.target.type === 'file') {
            input = event.target;
            event.preventDefault();
        }
    };
    document.addEventListener('click', onClick, true);
    try {
        await open();
        // As Playwright's `waitForEvent('filechooser')`, under the checks' timeout.
        for (const deadline = Date.now() + 5_000; !input; await wait(20)) {
            if (Date.now() > deadline) {
                throw new Error('No file chooser was opened');
            }
        }
    } finally {
        document.removeEventListener('click', onClick, true);
    }

    const forFolder = files.some((file) => file.path);
    if (input.hasAttribute('webkitdirectory') !== forFolder) {
        throw new Error(`The file chooser is for ${forFolder ? 'files, not a folder' : 'a folder, not files'}`);
    }
    if (files.length > 1 && !input.multiple && !forFolder) {
        throw new Error('The file chooser takes one file');
    }
    const dataTransfer = new DataTransfer();
    for (const { name, content, path } of files) {
        const file = new File([content], name);
        if (path) {
            Object.defineProperty(file, 'webkitRelativePath', { value: path });
        }
        dataTransfer.items.add(file);
    }
    input.files = dataTransfer.files;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
};
