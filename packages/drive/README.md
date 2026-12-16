# Drive SDK integration with Web monorepo

This provides the Drive SDK functionality to all Proton applications.

The Drive SDK lives in separate repository and is imported as standard library. The lib folder contains the Drive SDK dependencies connecting the Drive SDK to the Web monorepo.

## Configure the Drive SDK

To use the Drive SDK in your application, you need to configure it first using your app's configuration such as `APP_NAME` and `APP_VERSION` (used for API calls), or the user's plan (used for metrics). This configuration is necessary to initialize the Drive SDK and should be done before using any Drive SDK features.

This is typically done in the main entry point of your application, such as `MainContainer`. Note: This function should be called only once at the start of your application. Second attempt will throw an error.

```javascript
import { useUser } from '@proton/account/user/hooks';
import { useDrive } from '@proton/drive/sdk';
import { isPaid } from '@proton/shared/lib/user/helpers';

import * as config from './config';

function App() {
    const [user] = useUser();
    const { init } = useDrive();

    useEffect(() => {
        const userPlan = isPaid(user) ? 'paid' : 'free'; // other options: 'anonymous' (not logged in) and 'unknown' (default)
        init({
            appName: config.APP_NAME,
            appVersion: config.APP_VERSION,
            userPlan,
        });
    }, []);

    return <div>{/* Your app components */}</div>;
}
```

## Using the Drive SDK

After configuring the Drive SDK, you can use it in your application.

```javascript
import { useDrive } from '@proton/drive/sdk';

function useYourApp() {
    const { drive } = useDrive();

    // Example: Get the user's root folder in Drive
    const fetchRootFolder = async () => {
        try {
            const rootNode = await drive.getMyFilesRootFolder();
            console.log('Root folder:', rootNode);
        } catch (error) {
            console.error('Error fetching root folder:', error);
        }
    };

    // ...
}
```

`useDrive` provides following properties:

- `drive`: Drive SDK instance - for more info, follow the Drive SDK documentation
- `photos`: (experimental) Photos SDK instance - for more info, follow the Drive SDK documentation
- `getLogs`: Function to get Drive logs - you can use it to include in bug reports

## Using the Drive modules or components

This shared Drive package also provides modules that builds on top of the Drive SDK to easily integrate the Drive functionality into web applications. These modules are located in one of the following folders:

- `components`: Stateless components that provides UI for standard Drive features. For example, directory tree for traversing the Drive hierarchy.
- `modules`: UI-less modules that provide logic for standard Drive features. For example, upload or download manager that includes error handling and progress tracking, or thumbnails generation.
- `modals`: Complete React components that provide UI with complete logic for standard Drive features. For example, create folder modal, sharing modal, etc.

## External API

The package exposes exactly two entry points to the rest of the monorepo:

- **`@proton/drive/sdk`** - the SDK facade, with the core client and shared types. Importable by any app, including `applications/drive`.
- **`@proton/drive/public/*`** - the public modals and helpers (`sharingModal`, `moveItemsModal`, `publicDocsSharing`, `thumbnails`, `nodes`, etc). Importable by external apps only, **not** `applications/drive`.

Everything else (`modules/`, `modals/`, `components/`, `internal/`, `legacy/`) is private and off-limits to external apps.

To link to a node in Drive from another app, build its path with `getDriveNodePath` from `@proton/drive/public/nodes` and open it with `useAppLink` (or `AppLink`), which add the Drive domain and the current session:

```ts
const goToApp = useAppLink();
goToApp(getDriveNodePath(nodeUid), APPS.PROTONDRIVE, true);
```

One exception: `@proton/drive/public/testing/*` holds test code only. Today that is `pageObjects`, the page objects the Drive and Docs e2e suites share with the Drive tests (`modules/testing/pageObjects`), and `fakeDrive`, the fake Drive data the Storybook stories run on, with no server (`modules/testing`). It is for test suites and Storybook, never for app code, and has no stability promise.

These import boundaries are enforced by the oxlint rule `proton/restricted-imports`, configured in `packages/oxlint-config/src/restrictedImports.ts`.

The Drive team is responsbile to provide stable interfaces for the Drive SDK and modules built on top of it. Any changes to the interfaces will be announced, documented, and provided with a migration support.

Only the public interface of each module is guaranteed to be stable. The team deserves the right to change the internal implementation details without a warning. Usage of non-exported features is not guaranteed to work and will not be supported, or warned about the change. Any failure because of that will not be considered as a bug and will not be fixed, it will up for the consumer to deal with the consequences.

To use only the public interface, import from `@proton/drive/sdk`, or from the public module entry points (e.g., `@proton/drive/public/thumbnails`). See [External API](#external-api) above.

If a shared modal or component you need is not public yet, add it to this package and expose it through `public/*`. Custom integrations, such as using `@protontech/drive-sdk` directly, are not supported by the Drive team.

## Core Events

The Drive SDK relies on core events (account-level Proton event loop) to keep sharing state up to date — for example, detecting when an external invitee registers as a Proton user so their invitation can be auto-converted.

The SDK does **not** subscribe to core events on its own. The host application must pass its `EventManager` instance when calling `subscribeSdkDriveEvents`. This avoids duplicate polling connections when multiple SDK clients (drive and photos) are in use.

This should be done once at app bootstrap, typically in `MainContainer`:

```javascript
import useEventManager from '@proton/components/hooks/useEventManager';
import { getBusDriver } from '@proton/drive/modules/busDriver';

function MainContainer() {
    const coreEventManager = useEventManager();
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        if (loading) {
            return;
        }
        void getBusDriver().subscribeSdkDriveEvents('mainContainer', coreEventManager);
        return () => {
            void getBusDriver().unsubscribeSdkDriveEvents('mainContainer');
        };
    }, [coreEventManager, loading]);
}
```

**Note:** Core event integration is planned to be removed once Drive migrates to events v3.

## Metrics, Logs & Error Reporting

The Drive SDK includes automatic Sentry and metrics integration for error monitoring. It is automatically enabled when you initialize the Drive SDK and requires no additional configuration. It includes only errors and warnings from the logs and metrics. You still should handle and report any unexpected errors coming from the Drive SDK calls.
