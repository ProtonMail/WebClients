# Move and Copy modals

Move (`moveItemsModal`) and Copy (`copyItemsModal`) open the generic folder mode of [the Drive picker](../drivePickerModal/README.md). Each owns its texts, its destination rules, its mutation and its undo: the picker knows neither action.

Moves stay within the source location, exclude the items being moved, and block the original folder and descendants. Copies may stay in the same folder and use an available name. Both allow a computer root, which cannot accept an upload.

Cancel stops a running move or copy after the item in flight: the items already done stay, with their notification and undo.

## Rollout

`DriveWebMoveCopyModal` selects the destination picker for Move and Copy when the dialog opens. Disabled or missing, it opens the original directory tree. A flag refresh never replaces a dialog in progress. It does not gate the public picker or existing files. To roll back, disable it for the affected web clients. After rollout, remove the original tree dialogs and this branch.
