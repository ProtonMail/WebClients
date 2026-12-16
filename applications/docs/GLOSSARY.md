# Glossary

Domain and architecture terms for Proton Docs and Sheets, covering the client (`applications/docs`), the editor (`applications/docs-editor`) and their packages. Paths are relative to the repo root; `core` = `packages/docs-core/lib`, `shared` = `packages/docs-shared/lib`, `editor` = `applications/docs-editor/src/app`, `app` = `applications/docs/src/app`, `docs-editor` = `packages/docs-editor/src` and `sheets-editor` = `packages/sheets-editor/src` in the realtime repo, published as `@proton-docs/docs-editor` and `@proton-docs/sheets-editor`.

When a term has more than one meaning in code, the **Ambiguous** note says which one to use in new code.

## Documents and identity

- **Document**: any Docs file, text or spreadsheet. When the distinction matters, say **text document** or **sheet**.
  - **Ambiguous**: code also uses "document" for the text kind only. Two type names exist for the kind: `DocumentType` (`'doc' | 'sheet'`, `shared/BasicTypes.ts`) and the newer `ProtonDocumentType` (`'document' | 'spreadsheet'`, `packages/shared/lib/helpers/mimetype.ts`). A TODO plans to rename the former to the latter; `tmpConvertOldDocTypeToNew` / `tmpConvertNewDocTypeToOld` translate between them.
- **Sheet / spreadsheet**: a Proton Sheets document. Drive marks it with MIME type `application/vnd.proton.sheet` (text documents: `application/vnd.proton.doc`); check with `isProtonDocsSpreadsheet` / `isProtonDocsDocument`.
- **Node / link**: a document is a Drive node, also called a link. `linkId` identifies it within a volume (`volumeId`).
- **`NodeMeta`**: `{ volumeId, linkId }`, identifies a node in the private (logged-in) context. `shared/BasicTypes.ts`.
- **`PublicNodeMeta`**: `{ token, linkId }`, identifies a node opened through a public share link (`token` is the share URL token). `AnyNodeMeta` is the union; tell them apart with `isPublicNodeMeta` / `isPrivateNodeMeta`. `shared/NodeMetaHelpers.ts`.
- **`nodeUid`**: the Drive SDK's single-string node id, built from `volumeId` + `linkId` (`generateNodeUid` / `splitNodeUid`). `core/DriveSDK/`.
- **`DocumentMeta`**: the Docs API `/meta` response: commit ids, volume id, timestamps. `core/Models/DocumentMeta.ts`.
- **`DecryptedNode`**: the decrypted Drive node (name, MIME type...). `shared/DecryptedNode.ts`.

## Apps and contexts

- **Docs homepage**: the page listing documents (recents, owned by me, shared with me, trash).
- **`HomepageMessages`**: the typed catalogue of homepage UI strings (`typeof defaultHomepageMessages`), translated by the host and read with `useHomepageMessages()`. `app/homepage/messages/`, translated in `app/routes/(user)/(homepage)/__utils/homepageMessages/`.
- **`HomepageDependencies`**: everything the host supplies to the homepage module (Drive client, API, invitations, flags, messages, navigation...), passed to `HomepageDependenciesProvider` (`app/homepage/`). The homepage's counterpart of `DocsDependencies`, built by its adapter, `HomepageAdapter` (`app/routes/(user)/(homepage)/__components/`).
- **`HomepageNavigation`**: how the homepage module moves between its routes without a router: the current `HomepageRoute` (`view`, `'recents'` or `'trash'`, and the query parameters: the homepage's `q`, `sort` and `type`, and any other, kept as they are), `navigate` and `getHref`. The host owns the paths and the history and passes it as `HomepageDependencies.navigation`; the module reads it with `useHomepageRoute()`. Not to be confused with `useHomepageView()`, the view state (what the content shows).
- **Document viewer** (`DocumentViewer`): the shell UI around one document. Hosts the editor iframe and the header (title, sharing, history). `app/components/document/DocumentViewer/`.
- **User app / public app**: the two root components. `PublicApp` renders when the URL `mode` is `open-url` or `open-url-download`, otherwise `UserApp`. `app/index.tsx`, `app/routes/(user)/`, `app/routes/(public)/`.
- **Public vs private**: whether the document was opened through a public share link. Three splits exist in code:
  - `ProviderType` (`'private' | 'public-authenticated' | 'public-unauthenticated'`), `app/provider-type.ts`: separates logged-in from anonymous public viewers.
  - Compat type / `isPublicMode` (`'private' | 'public'`): docs-core's split, picks `DocLoader` vs `PublicDocLoader`.
  - User app vs public app: decided by URL `mode`.
- **`DocumentAction`**: the intent parsed from the URL `mode` (`open`, `convert`, `download`, `history`, `new`, `open-url`...). `shared/DocumentAction.ts`.
- **`RedirectAction`**: what to resume after a public viewer signs in (`Bookmark`, `MakeCopy`). `shared/DocumentAction.ts`.
- **Bookmark**: a signed-in user saving a publicly shared document to their account. Goes through the Drive SDK's bookmarks (`app/components/document/public/useDocsBookmarks.ts`); Docs has no bookmark model of its own.
- **Local ID**: the standard Proton account session index (the `/u/{n}` URL segment): `useDocsSession().localId`, or `getLocalID` in v0. Not Docs-specific.
- **Bootstrap**: what signs the app in and loads the account before the app renders: `bootstrapApp` (`app/routes/(user)/__utils/bootstrap.ts`) and the providers around the app (`app/routes/(user)/page.tsx`). The public apps have their own (`app/routes/(public)/__utils/bootstrap.ts`). The **lean bootstrap** (`leanBootstrapApp`, `app/routes/(user)/__utils/leanBootstrap.ts`), on the new account packages (`@protontech/account`, `@protontech/fetch`), is to replace it: it signs in, provides its own `DocsSession` and feature flags (Unleash, as the bootstrap creates them) and sets up its own Drive SDK client without Redux (`initializeDrive`), which the app's `getDrive()` (`app/drive-sdk/drive.ts`) returns, and `LeanBootstrappedContainer` runs the app's routes on it. For local development only for now, on either dev server (webpack or Vite), switched on by hand with the `leanBootstrap` constant in `page.tsx`; it renders `/recents` and opens documents on v1, without the account's chrome, which reads the bootstrap's Redux store: the homepage and doc2's page get stubs that render nothing instead (`HomepageChromeProvider`); v0 doesn't work on it, so sheets don't open, and documents always open on v1.
- **`DocsSession`**: everything the app shell, the homepage and doc2 read from the session a bootstrap made: API, UID, local ID, the account and core events, how to set up the Drive SDK client (`useInitializeDrive`), what v0's docs-core `Application` takes from the bootstrap (`useV0Dependencies`), and the Docs email notifications settings (`useDocsNotificationsSettings`). v0 reads the bootstrap's contexts directly. The app reads the Drive SDK client with `getDrive()` from `app/drive-sdk/drive.ts`, whichever bootstrap set it up. Drive's share and move modals and the account's chrome (user and apps menus, top banners, drawer) aren't in it yet: the app imports them as on main. Read with `useDocsSession()`; the bootstrap provides it with `BootstrappedDocsSessionProvider`. `app/session/`.

## Client and editor split

- **Client**: `applications/docs`, the parent window.
- **Editor / editor sandbox / editor iframe**: `applications/docs-editor`, loaded in a sandboxed iframe. It renders text documents with **Lexical** and sheets with **Rows & Columns**, which `@proton-docs/sheets-editor` bundles.
- **Bridge**: the `postMessage` RPC between client and editor. `ClientToEditorBridge` (`core/Bridge/`) lives in the client; `EditorToClientBridge` (`editor/Bridge/`) lives in the iframe and rejects messages from anywhere but the parent. The method contracts are `ClientRequiresEditorMethods` and `EditorRequiresClientMethods` (`shared/Bridge/`). The editor cannot reach Unleash, the API or Drive directly; it asks the client over the bridge.
  - **`ClientInvoker`** (`editor/Bridge/ClientInvoker.ts`): the editor's side of `EditorRequiresClientMethods`; turns calls into messages and matches replies by `messageId`.
  - **`EditorInvoker`** (`core/Bridge/EditorInvoker.ts`): the client's side of `ClientRequiresEditorMethods`.
  - **`EditorToClientRequestHandler`** (`core/Bridge/`): answers editor calls in the client, delegating to `EditorOrchestrator`. Its editor-side counterpart is the `requestHandler` object in `editor/Containers/App.tsx`.
  - **`BridgeOriginProvider`** (`shared/Bridge/`): the expected client and editor origins, used as every `postMessage` target.
- **`SyncedEditorState`**: properties the client mirrors into the editor (`userName`, `suggestionsEnabled`, `receivedEverythingFromRTS`...). `shared/State/SyncedEditorState.ts`.
- **`EditorSystemMode`** (`Edit`, `Revision`, `PublicView`): the presentation mode, set by context, not the user. The client uses `shared/EditorSystemMode.ts` and sends the value in the editor URL's `mode` parameter; the Docs editor package has its copy in `docs-editor/contract/EditorSystemMode.ts`. Change both together.
- **`EditorUserMode`** (`Edit`, `Preview`, `Suggest`): the mode the user picks, limited by the system mode. `docs-editor/contract/EditorUserMode.ts`.
  - **Ambiguous**: `EditorSystemMode.Edit` and `EditorUserMode.Edit` are different values. `EditorInitializationConfig.mode` (`creation` / `conversion`) and `DocumentAction` `mode` are unrelated to both.

## Editor architecture

- **Host shell**: the editor code outside the standalone editors (`editor/Bridge/`, `editor/Lib/`, `editor/Containers/App.tsx`). It knows about the client and the bridge.
- **Standalone editor**: `StandaloneDocsEditor` (`@proton-docs/docs-editor`) and `StandaloneSheetsEditor` (`@proton-docs/sheets-editor`), the host-independent editors.
- **Adapter** (`DocsAdapter` / `SheetsAdapter`, `editor/Containers/adapters/`): the boundary that turns the bridge, the editor `Application` and synced state into a standalone editor's dependencies.
- **`DocsDependencies` / `SheetsDependencies`**: everything host-provided that a standalone editor uses (logger, `reportError`, comments, flags, messages...), read with `useDocsDependencies()` / `useSheetsDependencies()`.
- **`public.ts` / `contract/`**: an editor package's export surface (in `docs-editor/` and `sheets-editor/`), and the host-facing types copied into it so it doesn't depend on docs-shared or docs-core.
- **`@proton-docs/docs-editor/testing`**: the Docs editor package's test-only entry. Only test files may import it.

### Lexical (text documents)

- **Plugin**: a React component inside the Lexical composer that registers listeners and commands on the editor. `docs-editor/Plugins/`.
- **Command**: a typed event created with `createCommand('X_COMMAND')` and handled with `editor.registerCommand`.
- **Node**: a Lexical node class; its `getType()` string is how saved documents refer to it. All nodes are listed in `AllNodes` (`docs-editor/AllNodes.ts`).
- **`$` function**: Lexical's naming for functions that must run inside `editor.update()` / `editor.read()` (`$createProtonNode`).
- **`CommentThreadMarkNode` / mark node**: the node (`'comment-thread-mark'`) wrapping the text a comment thread refers to. `docs-editor/Plugins/Comments/`.
- **`MarkNodeMap`**: map from comment or suggestion id to the keys of its nodes; drives hover and active state. `docs-editor/Plugins/MarkNodesContext.tsx`.
- **`*AsSuggestion` operations**: suggestion-mode versions of edits (`formatTextAsSuggestion`, `setBlocksTypeAsSuggestion`...). `docs-editor/Plugins/Suggestions/`.
- **`DocsMessages`**: the typed catalogue of Docs UI strings (`typeof defaultDocsMessages`), translated in the adapter and read with `useDocsMessages()`. The package calls no ttag itself. `docs-editor/messages/`, translated in `editor/Containers/adapters/docs/docsMessages/`.

### Rows & Columns (sheets)

- **`SheetsMessages`**: the typed catalogue of every Sheets UI string (`typeof defaultSheetsMessages`), translated in the adapter and read with `useSheetsMessages()`. `sheets-editor/messages/`, translated in `editor/Containers/adapters/sheets/sheetsMessages/`.
- **Sheets patch** (`Base` / `Delta` / `Drifted`): spreadsheet changes the editor sends to the client for local storage (`storeSpreadsheetPatches`); stored by `SheetsStorageService` in IndexedDB. `sheets-editor/contract/SheetsPatch.ts`.
- **Yjs drift**: local spreadsheet state that no longer matches the Yjs document, found by the local update audit. `sheets-editor/yjs-local-update-audit.ts`.
- **`SheetsAction`**: named spreadsheet actions (`FreezeRows`, `SetLocale`...) recorded through `storeSpreadsheetAction`. `sheets-editor/contract/SheetsAction.ts`.

## docs-core architecture

- **`Application`** (docs-core): the library's entry point, built by the client in `useInitializeApplication` and provided via `ApplicationProvider` / `useApplication()` (`app/utils/application-context.tsx`). The client uses only `ApplicationInterface`. `core/Application/Application.ts`.
  - **Ambiguous**: docs-editor has an unrelated `Application` class (`editor/Lib/Application.ts`) holding the iframe's own state. Say "docs-core `Application`" or "editor `Application`".
- **Service vs controller**: a service manages many resources or varied inputs (`WebsocketService`, `EncryptionService`, `MetricService`); a controller manages exactly one document (`AuthenticatedDocController`, `RealtimeController`, `EditorController`, `CommentController`).
- **`AuthenticatedDocController`**: lifecycle of one document for a logged-in user: squash triggering, duplicate, trash/restore. Its events are `DocControllerEvent` and fields holding it are often named `docController`; no class is named `DocController`. `core/AuthenticatedDocController/`.
- **`RealtimeController`**: connects one document to the websocket service: incoming DUs, initial sync timeout, stale-commit refetch. `core/RealtimeController/`.
- **`EditorController`**: docs-core's handle on the editor (export, apply updates, restore revision). `core/EditorController/`.
- **`EditorOrchestrator`**: the single interface the bridge uses to reach docs-core, so the editor never touches services or controllers directly. `core/Services/Orchestrator/`.
- **`DocLoader` / `PublicDocLoader`**: load one private / public document and wire up its controllers. `core/Services/DocumentLoader/`.
- **Use case**: a single-purpose class with `execute()` returning `Result<T>` or `Promise<Result<T>>` (`LoadDocument`, `SquashDocument`, `SeedInitialCommit`...). Interfaces in `core/Domain/UseCase/`, implementations in `core/UseCase/`.
- **`Result<T>`**: success-or-error return type (`Result.ok` / `Result.fail`). `shared/Result.ts`.
- **`DocumentState`**: docs-core's per-document observable store (role, base commit, meta, realtime flags). `core/State/DocumentState.ts`.
  - **Ambiguous**: `DocState` (`shared/Doc/DocState.ts`) is a different thing: the editor-side wrapper around the Yjs document.
- **`InternalEventBus`**: in-process pub/sub (`application.eventBus`). `shared/Events/InternalEventBus.ts`.

## Data, sync and encryption

- **Yjs**: the CRDT library behind collaboration. A document's content is a `Y.Doc`; changes are Yjs updates.
- **DU (document update)**: one encrypted Yjs update, the unit sent to and from the server. Protobuf `DocumentUpdate` (`packages/docs-proto`); decrypted it becomes a `DecryptedMessage`.
  - **Ambiguous**: depending on the layer the same thing is called DU, update, `DocumentUpdate`, message, or `DecryptedMessage`. Say DU.
- **Commit**: the server-persisted list of DUs for a document. The latest one loaded at open is the **base commit** (`DocumentState.baseCommit`); live DUs apply on top. `core/Models/DecryptedCommit.ts`.
- **Squash**: merging a commit's DUs into fewer updates once it exceeds a per-type DU limit (`GetCommitDULimit`). Flow: lock (`SquashLock`), verify, squash, upload, unlock. `core/UseCase/SquashDocument.ts`.
  - **Ambiguous**: "lock" means the server-side squash lock (`lockId`) here, but `lockEditor` / `realtimeIsLockedDueTo*` mean the editor is read-only. Unrelated.
- **Collapse** (doc2): the realtime SDK's `collapseBaseCommit()`, which rewrites the base commit as one DU without its deleted content, signed by the user. doc2's **Delete older revisions** runs it, from the size-limit modal or version history, then reloads; `/doc`'s button of that name squashes everything into one DU instead (`squashEverythingInBaseCommit`).
- **Seed initial commit**: creating a document's first commit directly (used by duplicate). `core/UseCase/SeedInitialCommit.ts`.
- **RTS**: the Real-Time Server. The client connects over websockets (`WebsocketService`, `core/Services/Websockets/`) using a realtime token (API route name: "valet token"). **`receivedEverythingFromRTS`** means the initial sync finished.
- **Conversion**: importing a non-native file (`DocsConversionType`: docx, odt, md, xlsx, csv...) into a new document. An empty document is created (`CreateEmptyDocumentForConversion`), then the editor converts the content.
- **AAD**: additional authenticated data bound to each encrypted DU or comment. `core/UseCase/GetAdditionalEncryptionData.ts`.
- **Drive SDK**: `@proton/drive` (`core/DriveSDK/`, `app/drive-sdk/`), the only path for Drive operations. Document creation calls Drive's API directly (docs-core's `useCreateDocumentNode`, and doc2's copy), as the SDK can't create documents yet. The homepage keeps its own copies of the helpers it needs in `app/homepage/driveSdk/`.

## Collaboration

- **Role**: a user's permission on a document (`DocumentRole`: `Viewer`, `Commenter`, `Editor`, `Admin`, `PublicViewer`, `PublicEditor`...). Check capabilities with its methods (`canEdit()`, `canComment()`, `canShare()`...). `shared/Doc/DocumentRole.ts`.
- **Comment thread**: `CommentThreadType` is `Comment` or `Suggestion`. Comment threads are `Active` or `Resolved`; suggestion threads are `Active`, `Accepted` or `Rejected`. `shared/CommentThread*.ts`, and as `DocsCommentThread` / `DocsComment` in `docs-editor/contract/DocsCommentThread.ts` for the standalone editor.
- **Suggestion mode**: editing where changes become suggestions others accept or reject (`EditorUserMode.Suggest`). Suggested content is wrapped in `ProtonNode` (`docs-editor/Plugins/Suggestions/`); saved documents depend on it.
- **Live comments**: who is currently typing in each comment thread, broadcast over RTS. `core/Realtime/LiveComments/`.
- **Version history**: past revisions, built by grouping DUs (`core/VersionHistory/`), shown in `HistoryViewerModal`.
