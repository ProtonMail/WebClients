# Local update server

Serves a fake release to test the desktop auto-update end to end: download, SHA-512 check, real install (native MSIX on Windows, Squirrel on macOS).

The server generates the manifests (`version.json`, `RELEASES.json`) from the packages dropped in this folder. Nothing to edit by hand.

## Run it

1. Drop CI-built signed packages in this folder (ignored by git). The OS installers reject unsigned packages.
    - macOS: the `.zip` (`Proton Pass-darwin-universal-<version>.zip`)
    - Windows: the `.msix` (`ProtonPass_<version>.msix`)
2. Start the server:
    ```sh
    pnpm --filter proton-pass-desktop run update:serve
    ```

With `pass-dev`, `pass-dev builds` downloads the MR packages and `pass-dev update-server` serves them, without copying anything here.

On start, the server hashes the newest `.zip` and `.msix` and prints one `setUpdateStore` line per address (`localhost`, then each LAN IP). It announces version `9.9.9`, so any installed build sees an update.

Options:

- `--dir <path>`: read the packages from another folder.
- `--version 1.50.0`: announce another version.
- `--bad-checksum`: publish a wrong SHA-512. The app must refuse the package (`DownloadFailed`).
- `--port 8100`: another port.

Served paths: `PassDesktop/darwin/universal/{version.json,RELEASES.json,beta/RELEASES.json,<zip>}` and `PassDesktop/win32/x64/{version.json,<msix>}`. The beta feed is the same as the stable one. Package URLs use the host of the request, so the same server works for `localhost` and for a machine on the LAN.

## Point the app at it

The override only works when the app starts with `PASS_DEBUG` set. It also enables the devtools (`Ctrl+Shift+I` or `Cmd+Alt+I`).

macOS:

```sh
PASS_DEBUG=1 /Applications/Proton\ Pass.app/Contents/MacOS/Proton\ Pass
```

Windows (PowerShell). An MSIX app does not inherit the console environment, so set the variable at the user level and restart Explorer:

```powershell
[Environment]::SetEnvironmentVariable('PASS_DEBUG', '1', 'User')
Stop-Process -Name explorer -Force
$app = Get-StartApps | Where-Object Name -like '*Proton Pass*'
Start-Process "shell:AppsFolder\$($app.AppID)"
# when done: [Environment]::SetEnvironmentVariable('PASS_DEBUG', $null, 'User')
```

Then, in the devtools console, paste the `setUpdateStore` line printed by the server (`localhost` on the same machine, the LAN IP from another one), and:

```js
await window.ctxBridge.checkForUpdates(); // download and verify
await window.ctxBridge.restartToUpdate(); // install and relaunch
```

The override is reset on every boot. Logs: `~/Library/Logs/Proton Pass/main.log` on macOS.

## Notes

- **Plain HTTP is enough on both platforms.** The app downloads the manifests and the package with Electron's network stack. Squirrel.Mac and the MSIX installer only read the verified local file.
- **From another machine**: allow incoming connections for `node` in the macOS firewall when prompted.
- **Same version as installed**: the update runs, but the install changes nothing. To check that the app really switches version, install an older build first.
- **Linux** has no auto-update. The server does not serve it.
