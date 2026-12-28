# Drive Web events

How Drive Web learns about changes made elsewhere (other tabs, devices, people), and what it guarantees.

## Rules

1. **Poll only what the user is looking at.** Each node tree has an event scope (`treeEventScopeId`).
    - **My files:** always, while Drive is open (context `mainContainer`).
    - **Photos:** only in the Photos section, Trash and Shared by me, which list photos too.
    - **An open shared folder or album:** only while it's open.
    - **Never** the items listed in Shared with me, nor shared folders expanded in a folder tree: that would be one scope per sharer, every 30s.
2. **Nothing is polled once the page has stayed hidden for 30 s** (`PAUSE_WHEN_HIDDEN_AFTER_MS`). Every scope is then removed from the scheduler, and added back when the page is visible again. Adding a scope polls it right away, from its cursor. Quick tab switches change nothing, and a page opened hidden is paused right away.
3. **Shared content relies on core events.** New shares, invitations, lost access and shared-with-me changes arrive as `SharedWithMeUpdated` → `REFRESH_SHARED_WITH_ME`. Shared folders reload when expanded in a tree.
4. **The SDK owns timing and retries.**
    - The scheduler polls every scope in the foreground, every 30s: the client's own scope always is, another scope is put there when added. It plans the next poll once the current one has ended.
    - The SDK keeps only one shared scope in the foreground per client: putting one there sends the others to the background (every 10 min).
    - The SDK API layer retries offline and network errors, 5xx (once) and 429 (after `retry-after`).
    - It pauses for 60s after 10 consecutive 5xx or 50 consecutive 429.
    - The app adds no backoff.
5. **The app owns the cursors:** the last processed event ID per scope, in memory, for the session.
6. **One `ScopeEvents` per SDK client.** There is no drive/photos branching inside it. A separate Photos app would create only the photos one.
7. **Views subscribe through BusDriver only.** A view or feature subscribes with a context of its own, and unsubscribes with it on unmount:
    - `subscribeSdkEventsMyUpdates` / `subscribePhotosEventsMyUpdates` for the own scope of the client;
    - `subscribeSdkEventsScope` / `subscribePhotosEventsScope` for another scope, then `unsubscribeSdkEventsScope`.

    Inside Drive, views rely on `mainContainer` for My files and don't subscribe to it themselves: BusDriver listeners get every event, whatever context made it polled. Consumers in `packages/drive` that can run without the Drive main container, like the folder tree, subscribe themselves.

    Nothing in Drive calls `iterateEvents`, `getEventScheduler` or the deprecated `subscribeToTreeEvents` outside BusDriver. Outside Drive, Lumo still uses the deprecated subscriptions until it moves to `iterateEvents` (!33173), and Docs polls its open document itself (see "Other apps").

8. **Every SDK event type is handled.** The `switch` in `BusDriver.handleSdkEvent` lists each `DriveEventType` and ends with a `never` check, so a new type fails to compile instead of being ignored.
9. **Consecutive deletions in one poll share a DELETED_NODES event.** A batch ends at 500 nodes, before any other event, or at the end of the poll. Its cursor is the last deletion delivered. Listeners with their own cursor (search) get each deletion on its own, with its event ID.

## Model

```
BusDriver
├── ScopeEvents(drive client)  → My files, open shared folder
└── ScopeEvents(photos client) → photos (Photos, Trash, Shared by me), open shared album
       └── each SDK event → BusDriver event, with the client that produced it
```

- **Context:** a view or feature that needs a scope's events, e.g. `mainContainer`, `folders`, `photosProvider`, `album-photos`, or a folder tree with My files content expanded. A scope is polled while at least one context needs it and polling is not paused.
- **Core events** come from the host app's event manager, through `subscribeSdkDriveEvents` → `experimental.processCoreEvent` on both clients. They are not polled here.

## Behaviour

### Polling

- The first context creates the client's SDK scheduler and adds the scope to it, which polls it right away, once: for another scope, the poll the SDK starts when putting it in the foreground is skipped. Without a cursor, that first poll returns a `FastForward` with the latest event ID.
- A scope subscribed while polling is paused, without a cursor, is polled once outside the scheduler to get that starting cursor. The changes made until the page is shown are then delivered. If that poll fails, it's reported and not retried while polling stays paused, unless the contexts change: the scope then starts from the latest event when the page is shown, and the changes made while it was hidden are not delivered.
- A scope given by its ID that is the client's own scope counts as the own scope: it's polled once.
- Only one poll per scope runs at a time. A poll requested meanwhile runs once more after it, so that it gets the latest events.
- Double-clicking a sidebar item polls My files right away (`pollSdkEventsMyUpdatesNow`).
- When the last context of a scope unsubscribes, or polling pauses, the scope is removed from the scheduler right away. A poll in progress ends normally, and no other one is scheduled. Its cursor is kept.
- If creating the scheduler or resolving the own scope fails (e.g. offline), it's reported. The next change or manual poll tries again.

### Delivery

- Events go to `BusDriver` in order. The cursor moves after each one, even if a listener failed: the failure is reported, and the event is not delivered again.
- During a shared poll, each scope yields to the browser after every 20 deliveries to the app. This breaks chains of React renders when cached events arrive back to back. A batch of deletions counts as one delivery. Search catch-up runs separately.
- A failed poll restarts from the cursor at the next tick. Events after the cursor can then be delivered twice, so listeners must be idempotent. Today they re-read the node by UID.

| SDK event | `busDriver` event |
| --- | --- |
| `NodeCreated`, `NodeUpdated`, `NodeDeleted` | `CREATED_NODES`, `UPDATED_NODES`, `DELETED_NODES` |
| `SharedWithMeUpdated` (core events) | `REFRESH_SHARED_WITH_ME` |
| `TreeRefresh` | `REFRESH_TREE`: events were missed, views of the scope reload |
| `FastForward` | None, cursor only |
| `TreeRemove` | None: the scope isn't accessible anymore. It's not polled until its contexts leave and come back. A scope polled without a cursor throws `UnsubscribeFromEventsSourceError` instead, handled the same. A shared scope polled from a cursor whose access was removed is refused with `NOT_ALLOWED` (2011, no membership anymore), handled the same too. The own scope polled from a cursor stays the user's: it continues from its latest event ID, and views and listeners get a `TreeRefresh` (`REFRESH_TREE`) instead, so My files never stops being polled for the session. It's lost, and reported, only if not accessible from its latest event either |

A view that handles `REFRESH_TREE` reloads only for the scopes it shows, aborts its reload still running, and keeps what it shows while reloading. Once the listing succeeds, it drops what was shown before and is no longer listed; a failed reload keeps everything.

- Folders, Shared by me and the folder tree reload in the background: no loading state, performance metric or notification. A Shared by me reload that replaces its first load still running takes over that load's loading state and notification. Trash, devices and Photos show their loading state while reloading; Trash also records its performance metric and notifies once about items that failed to load. In every view, a failed reload is reported by `reloadOnMissedEvents`, without a notification.
- Trash and Shared by me show My files and the photos (`isMyFilesScope`, `isMyPhotosScope`), devices My files, Photos its own scope and the open album's, and the folder view the open folder's scope.
- The folder tree reloads the expanded folders of the scope and their ancestors in it, parents first, up to 4 folders at once. A folder no longer listed is dropped with its subtree; a folder shared directly with the user that left its parent goes back under Shared with me. The lists of devices and of Shared with me are not reloaded: Shared with me changes arrive as `REFRESH_SHARED_WITH_ME`.

- `reloadOnMissedEvents` does the subscription, the scope filter and the aborts, and reports a failed reload without a notification. A reload aborts the previous one of the same scope; a view that lists several scopes in one reload (Trash, Shared by me, Photos) aborts the previous one of any scope (`abortPrevious: 'anyScope'`), so two full reloads never run at once.
- `removeNotListed` drops what was shown before and is no longer listed, once a listing has succeeded.

### Search

- Search indexes only My files, and saves the event ID of what it indexed with its index.
- It's a listener of My files in the drive client's `ScopeEvents`, with that saved cursor (`subscribeEventsConsumer`). It keeps My files polled like a context, and is paused with it. In the next poll, it catches up alone from its cursor, so it never runs alongside another poll. It then gets events together with `BusDriver`, without extra requests.
- Events between the shared cursor and the end of the catch-up reach it twice. Search is idempotent.
- If the shared poll has no cursor yet, it continues from where the catch-up ended, so search never skips events.
- A failed catch-up is reported and retried at the next poll. The other events of the poll still reach `BusDriver`.
- A saved cursor that is invalid (`ValidationError`) or not accessible (`TreeRemove` during the catch-up) is reported once. Search alone gets a `TreeRefresh` at the shared cursor (or the latest event ID), reindexes, then gets the next events with `BusDriver`. My files stays polled.
- The search worker runs in the visible tab: when the tab providing its events stays hidden for 2 heartbeats in a row (5 to 10 s) and another one is visible, the visible one takes over. A quick tab switch keeps the indexer where it is.
- Without a saved cursor, search starts from the latest event ID (`getLatestEventId`).
- `TreeRefresh` makes it index My files again. `TreeRemove` reaches it whatever its cursor, when My files isn't accessible anymore, and it drops its index of My files.

### Failures

- Errors are reported to Sentry and counted in `drive_sync_errors_total` (by error type, and `main`, `photo` or `shared`). The next tick retries.
- Aborts on stop are not reported.

### Session end

On session removal, `resetEvents()` stops both services:

- it aborts the running polls;
- it removes every scope from the scheduler right away;
- it ignores later ticks and visibility changes.

The next session creates new services, with new cursors.

### Other apps

- Docs uses the move modal, whose folder tree follows My files while its content is expanded. Docs also polls the open document's scope with its own `getEventScheduler` and `iterateEvents` on the same client (`applications/docs/src/app/drive-sdk/event-subscriber.ts`), so My files is polled twice while the modal's tree is expanded.
- Lumo still uses the deprecated `subscribeToTreeEvents` / `subscribeToDriveEvents` directly on the SDK, until it moves to `iterateEvents` (!33173). The clients get the deprecated `LatestEventIdProvider` of `sdk.ts`, which keeps in memory the last event ID of each of these subscriptions and forgets it when the subscription is disposed.

## SDK follow-ups

- `EventScheduler.stop()`.
- Pausing a scope. Today a paused page removes it and adds it back, which polls it right away.
