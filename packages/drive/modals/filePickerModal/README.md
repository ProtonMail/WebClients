# File picker modal

The shared Drive file picker, for other apps to pick files from the user's Drive.

Other apps import it from `@proton/drive/public/filePickerModal`.

```tsx
import { useFilePickerModal } from '@proton/drive/public/filePickerModal';

const { filePickerModal, showFilePickerModal } = useFilePickerModal();

showFilePickerModal({
    maxItems: 5,
    accept: ['.pdf', 'image/*'],
    // [{ uid, name, mediaType, size, modificationTime, hasSignatureIssues }]
    onPick: async (files) => {
        await attach(files);
    },
});

return <>{filePickerModal}</>;
```

## Options

| Option | Default | What it does |
| --- | --- | --- |
| `title` | "Add files from Proton Drive" | Modal title. |
| `multiple` | `true` | Pick several files. `false` replaces the selection on each pick. |
| `maxItems` | none | The most files the user can pick. The footer shows "Up to N". |
| `accept` | all | Like the `accept` attribute of a file input: `.pdf`, `application/pdf`, `image/*`. Other files stay listed, dimmed, with "Not supported". |
| `onPick` | required | Gets the picked files when the user confirms. It may return a promise: Add shows a loader until it settles, and a second click doesn't call it again. The picker closes once it resolves. The second argument is `{ signal }`: it is aborted if the user closes the picker (Cancel, close, Escape) while the promise runs, so stop your work then. After an abort the picker ignores what your promise returns or throws, and never closes a picker opened later. If it throws or rejects, the picker stays open with the picks and shows a generic error. The picker doesn't report your error to Sentry, as its message may hold file names: report it yourself, without names. Names come as the picker shows them, with right-to-left override characters replaced like in the Drive explorer. Read their content, thumbnail or revisions through `@proton/drive/sdk` with each `uid`. |

`size`, `mediaType` and `modificationTime` of a picked file are what the uploader claimed: Drive's server doesn't check them. Never use `size` as a limit (a file may be larger than it says): apply limits to the bytes you download.

`hasSignatureIssues` is `true` when the file's key, name or content signature didn't verify, as the Drive explorer flags it with its lock icon. The picker shows the same icon on the row. An SDK download still verifies the content; warn the user before using a flagged file if your app relies on who wrote it.

Proton Docs and Sheets documents have no file content to read, so they are always listed as "Not supported", whatever `accept` says.

## Behaviour

- Tabs switch between My files, Shared with me and Computers. Back and forward follow the visited folders, and the breadcrumb shows inside a folder.
- Folders are never picked. On desktop a click on a folder row (with the hand cursor), its chevron or Enter opens it, and a double click opens only that folder, not the one that comes under the pointer. Were folders pickable, a click would pick one and a double click open it, like in the Drive explorer. On phone a tap picks a file or opens a folder.
- Desktop selection works like the Drive explorer: a click picks only that file of the open folder, Ctrl/Cmd + click adds or removes it, Shift + click picks a range, and the checkbox adds or removes. At `maxItems` the other files lose their checkbox, but a click still picks one in place of the open folder's picks. Files picked in other folders stay picked.
- Desktop keyboard works like the Drive explorer: arrows, Home and End move between rows, Space adds or removes a file, Enter opens a folder or picks a file.
- Lists are virtual, like the Drive explorer, and files show their thumbnail once loaded through the SDK.
- Folders load like the Drive explorer: items show as the SDK returns them, with a loader in the header and a loading row at the end until the folder is complete. If some items fail to load, the others stay listed and usable, with "We were not able to load some items" and Try again.
- Shared with me lists what the Drive app lists: a node the user only reaches through a public link session, once its direct share was removed, has no membership and is left out.
- The selection stays while browsing other folders and tabs.
- Upload sends files into the open folder through `@proton/drive/modules/upload`, with thumbnails, then picks them if `accept` and `maxItems` allow it. On a name conflict, a host that sets a conflict resolver on the upload module shows its own dialog (Replace, Skip or Rename); without one, the file is renamed. The button fills up with the progress of all the files, and each uploaded file joins the list in place, without reloading the folder. An empty file that Drive doesn't keep shows an error. It is off at the "Shared with me" and "Computers" roots, which aren't folders, in a computer's root folder (the Drive app forbids it too), and in folders shared as viewer (`getNodeEffectiveRole`); its tooltip says which. On phone it is an icon next to sort: the Figma has no phone upload yet.
- Closing the picker or adding files while uploads run asks first, then stops them: once the picker is closed, nothing would show their progress or errors. A host that unmounts the picker without closing it (a route change) stops them too. An uploaded file counts as uploading until it is read back and picked, so Add never leaves it out.
- With `multiple: false`, the file dialog of Upload lets the user choose one file.
- The "N selected" button lists the picked files, each with a remove button, and "Clear all".
- Below the `small` breakpoint the picker is full screen: the title is the location menu, sort is a button above the list, and the selection opens in the bottom bar.

## TODO

- Move and copy modes, which reuse this modal to pick a destination folder (today: `moveItemsModal`, `copyItemsModal`).
- A "Recent" tab, once the Drive SDK can list recently accessed nodes.
