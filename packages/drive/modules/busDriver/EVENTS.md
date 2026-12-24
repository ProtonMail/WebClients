# Drive Web events

How Drive Web learns about changes made elsewhere (other tabs, devices, people), and what it guarantees.

## Rules

1. **Poll only what the user is looking at.** Each node tree has an event scope (`treeEventScopeId`).
    - **My files:** always, while Drive is open (context `mainContainer`).
    - **Photos:** only in the Photos section, Trash and Shared by me, which list photos too.
    - **An open shared folder or album:** only while it's open.
    - **Never** the items listed in Shared with me, nor shared folders expanded in a folder tree: that would be one scope per sharer, every 30s.
2. **Polling goes on while the page is hidden.** Pausing it then is a follow-up.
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

    Nothing in Drive calls `iterateEvents`, `getEventScheduler` or the deprecated `subscribeToTreeEvents` outside BusDriver, except the search module's own subscription, until search moves to the shared polling. Outside Drive, Lumo still uses the deprecated subscriptions until it moves to `iterateEvents` (!33173), and Docs polls its open document itself (see "Other apps").

8. **Every SDK event type is handled.** The `switch` in `BusDriver.handleSdkEvent` lists each `DriveEventType` and ends with a `never` check, so a new type fails to compile instead of being ignored.
9. **Consecutive deletions in one poll share a DELETED_NODES event.** A batch ends at 500 nodes, before any other event, or at the end of the poll. Its cursor is the last deletion delivered.

## Model

```
BusDriver
├── ScopeEvents(drive client)  → My files, open shared folder
└── ScopeEvents(photos client) → photos (Photos, Trash, Shared by me), open shared album
       └── each SDK event → BusDriver event, with the client that produced it
```

- **Context:** a view or feature that needs a scope's events, e.g. `mainContainer`, `folders`, `photosProvider`, `album-photos`, or a folder tree with My files content expanded. A scope is polled while at least one context needs it.
- **Core events** come from the host app's event manager, through `subscribeSdkDriveEvents` → `experimental.processCoreEvent` on both clients. They are not polled here.

## Behaviour

### Polling

- The first context creates the client's SDK scheduler and adds the scope to it, which polls it right away. Without a cursor, that first poll returns a `FastForward` with the latest event ID.
- A scope given by its ID that is the client's own scope counts as the own scope: it's polled once.
- Only one poll per scope runs at a time. A poll requested meanwhile runs once more after it, so that it gets the latest events.
- Double-clicking a sidebar item polls My files right away (`pollSdkEventsMyUpdatesNow`).
- When the last context of a scope unsubscribes, the scope is removed from the scheduler right away. A poll in progress ends normally, and no other one is scheduled. Its cursor is kept.
- If creating the scheduler or resolving the own scope fails (e.g. offline), it's reported. The next change or manual poll tries again.

### Delivery

- Events go to `BusDriver` in order. The cursor moves after each one, even if a listener failed: the failure is reported, and the event is not delivered again.
- A failed poll restarts from the cursor at the next tick. Events after the cursor can then be delivered twice, so listeners must be idempotent. Today they re-read the node by UID.

| SDK event | `busDriver` event |
| --- | --- |
| `NodeCreated`, `NodeUpdated`, `NodeDeleted` | `CREATED_NODES`, `UPDATED_NODES`, `DELETED_NODES` |
| `SharedWithMeUpdated` (core events) | `REFRESH_SHARED_WITH_ME` |
| `TreeRefresh` | `REFRESH_TREE`: events were missed. Trash, devices, the photos timeline and albums reload what they show of the scope; the other views don't reload on it yet |
| `FastForward` | None, cursor only |
| `TreeRemove` | None: the scope isn't accessible anymore. It's not polled until its contexts leave and come back. Reported for the own scope only. A scope polled without a cursor throws `UnsubscribeFromEventsSourceError` instead, handled the same. A shared scope polled from a cursor whose access was removed is refused with `NOT_ALLOWED` (2011, no membership anymore), handled the same too |

### Failures

- Errors are reported to Sentry and counted in `drive_sync_errors_total` (by error type, and `main`, `photo` or `shared`). The next tick retries.
- Aborts on stop are not reported.

### Session end

On session removal, `resetEvents()` stops both services:

- it aborts the running polls;
- it removes every scope from the scheduler right away;
- it ignores later ticks.

The next session creates new services, with new cursors.

### Other apps

- Docs uses the move modal, whose folder tree follows My files while its content is expanded. Docs also polls the open document's scope with its own `getEventScheduler` and `iterateEvents` on the same client (`applications/docs/src/app/drive-sdk/event-subscriber.ts`), so My files is polled twice while the modal's tree is expanded.
- Lumo still uses the deprecated `subscribeToTreeEvents` / `subscribeToDriveEvents` directly on the SDK, until it moves to `iterateEvents` (!33173). The clients get the deprecated `LatestEventIdProvider` of `sdk.ts`, which keeps in memory the last event ID of each of these subscriptions and forgets it when the subscription is disposed.

## SDK follow-ups

- `EventScheduler.stop()`.
- Pausing a scope.
