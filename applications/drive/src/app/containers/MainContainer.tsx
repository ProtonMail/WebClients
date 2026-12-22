import type { FunctionComponent } from 'react';
import { useEffect, useState } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom-v5-compat';

import { useSubscription } from '@proton/account/subscription/hooks';
import { useUser } from '@proton/account/user/hooks';
import { useUserKeys } from '@proton/account/userKeys/hooks';
import { driveOAuthViewsOverride } from '@proton/activation/src/components/Modals/OAuth/Drive/driveOAuthViews';
import EasySwitchProvider from '@proton/activation/src/logic/StoreProvider';
import { useApi } from '@proton/app-context/useApi';
import GlobalLoader from '@proton/components/components/globalLoader/GlobalLoader';
import GlobalLoaderProvider from '@proton/components/components/globalLoader/GlobalLoaderProvider';
import LoaderPage from '@proton/components/containers/app/LoaderPage';
import ModalsChildren from '@proton/components/containers/modals/Children';
import useDrawerWidth from '@proton/components/hooks/drawer/useDrawerWidth';
import { QuickSettingsRemindersProvider } from '@proton/components/hooks/drawer/useQuickSettingsReminders';
import useEventManager from '@proton/components/hooks/useEventManager';
import { getNodeEntity } from '@proton/drive/legacy/sdkUtils/getNodeEntity';
import { getBusDriver } from '@proton/drive/modules/busDriver';
import { logging } from '@proton/drive/modules/logging';
import { driveMetrics } from '@proton/drive/modules/metrics';
import { recentlyAccessed } from '@proton/drive/modules/recentlyAccessed';
import { useInitEncryptedThumbnailCache } from '@proton/drive/modules/thumbnails';
import { getDrive, getDriveForPhotos, splitNodeUid, useDrive } from '@proton/drive/sdk';
import useLoading from '@proton/hooks/useLoading';
import SubscriptionModalProvider from '@proton/payments-ui/containers/payments/subscription/SubscriptionModalProvider';
import { isPaid } from '@proton/shared/lib/user/helpers';
import { useFlag } from '@proton/unleash/useFlag';

import config from '../config';
import { FloatingElements } from '../legacy/components/FloatingElements/FloatingElements';
import DriveWindow from '../legacy/components/layout/DriveWindow';
import GiftFloatingButton from '../legacy/components/onboarding/GiftFloatingButton';
import { ActiveShareProvider } from '../legacy/hooks/drive/useActiveShare';
import { useReactRouterNavigationLog } from '../legacy/hooks/util/useReactRouterNavigationLog';
import { useRedirectToPublicPage } from '../legacy/hooks/util/useRedirectToPublicPage';
import { DriveProvider, useActivePing } from '../legacy/store';
import { useSanitization } from '../legacy/store/_sanitization/useSanitization';
import { useDriveSharingFlags, useShareActions } from '../legacy/store/_shares';
import { useVolumesState } from '../legacy/store/_volumes';
import { useSearchModule } from '../modules/search';
import { PhotosWithAlbumsContainer } from '../photos/PhotosWithAlbumsContainer';
import { useBookmarksActions } from '../sections/sharedWith/hooks/useBookmarksActions';
import { TransferManager } from '../sections/transferManager/TransferManager';
import isSearchFeatureEnabled from '../utils/isSearchFeatureEnabled';
import { setPublicRedirectSpotlightToPending } from '../utils/publicRedirectSpotlight';
import { dateToLegacyTimestamp } from '../utils/sdk/legacyTime';
import { Features, measureFeaturePerformance } from '../utils/telemetry';
import { getTokenFromSearchParams } from '../utils/url/token';
import DevicesContainer from './DevicesContainer';
import { FileContainer } from './FileContainer';
import { FolderContainer } from './FolderContainer';
import LocationErrorBoundary from './LocationErrorBoundary';
import NoAccessContainer from './NoAccessContainer';
import { NodeUidContainer } from './NodeUidContainer';
import { SearchContainer } from './SearchContainer';
import SharedURLsContainer from './SharedLinksContainer';
import SharedWithMeContainer from './SharedWithMeContainer';
import TrashContainer from './TrashContainer';
import { VolumeLinkContainer } from './VolumeLinkContainer';

// Empty shared root for blurred container.
const DEFAULT_VOLUME_INITIAL_STATE: {
    volumeId: string | undefined;
    shareId: string | undefined;
    linkId: string | undefined;
    createTime: number | undefined;
} = {
    volumeId: undefined,
    shareId: undefined,
    linkId: undefined,
    createTime: undefined,
};

function InitContainer() {
    const api = useApi();
    const { migrateShares } = useShareActions();
    const { restoreHashKey } = useSanitization();
    const { setVolumeShareIds } = useVolumesState();
    const [loading, withLoading] = useLoading(true);
    const [error, setError] = useState<Error>();
    const [defaultShareRoot, setDefaultShareRoot] =
        useState<typeof DEFAULT_VOLUME_INITIAL_STATE>(DEFAULT_VOLUME_INITIAL_STATE);
    const searchEnabled = isSearchFeatureEnabled();
    const { isDirectSharingDisabled } = useDriveSharingFlags();
    // TODO: Remove this and migrate to SDK
    const { addBookmarkFromPrivateApp } = useBookmarksActions();
    const { redirectionReason, redirectToPublicPage, cleanupUrl } = useRedirectToPublicPage();
    const drawerWidth = useDrawerWidth();
    const driveWebASVEnabled = useFlag('DriveWebRecoveryASV');
    const [subscription] = useSubscription();
    const [userKeys] = useUserKeys();
    const [user] = useUser();
    const isEncryptedThumbnailCacheEnabled = useFlag('DriveWebEncryptedThumbnailCache');

    // Bootstrap search module.
    useSearchModule();

    // Initialise the encrypted thumbnail cache for the current user.
    useInitEncryptedThumbnailCache({
        userKeys,
        userId: user?.ID,
        isEnabled: isEncryptedThumbnailCacheEnabled,
    });

    useActivePing();
    useReactRouterNavigationLog();
    useEffect(() => {
        const abortController = new AbortController();
        const initPromise = async () => {
            try {
                // In case the user Sign-in from the public page modal, we will redirect him back after we add the file/folder to his bookmarks
                // In case the user Sign-up we just let him in the App (in /shared-with-me route)
                // So we don't even load the app.
                // See useSharedWithMeView.tsx for Sign-up logic
                const token = getTokenFromSearchParams();
                if (token) {
                    if (redirectionReason === 'signin') {
                        await addBookmarkFromPrivateApp(abortController.signal, {
                            token,
                            hideNotifications: true,
                        });
                        setPublicRedirectSpotlightToPending();
                        redirectToPublicPage(token);
                    } else if (redirectionReason === 'accountSwitch') {
                        redirectToPublicPage(token);
                    } else {
                        await addBookmarkFromPrivateApp(abortController.signal, { token });
                        cleanupUrl();
                    }
                }

                const drive = getDrive();
                const photos = getDriveForPhotos();
                const { node } = await drive.getMyFilesRootFolder().then(getNodeEntity);
                const { node: photosNode } = await photos.getMyPhotosRootFolder().then(getNodeEntity);
                const { volumeId, nodeId } = splitNodeUid(node.uid);
                const { volumeId: photosVolumeId } = splitNodeUid(photosNode.uid);
                setDefaultShareRoot({
                    volumeId,
                    shareId: node.deprecatedShareId,
                    linkId: nodeId,
                    createTime: dateToLegacyTimestamp(node.creationTime),
                });
                if (node.deprecatedShareId) {
                    setVolumeShareIds(volumeId, [node.deprecatedShareId]);
                }
                if (photosNode.deprecatedShareId) {
                    setVolumeShareIds(photosVolumeId, [photosNode.deprecatedShareId]);
                }

                void migrateShares();

                if (driveWebASVEnabled) {
                    void restoreHashKey();
                }
            } catch (err) {
                setError(err as unknown as Error);
                cleanupUrl();
            }
        };

        const feature = measureFeaturePerformance(api, Features.driveBootstrap);
        feature.start();
        void withLoading(
            initPromise().finally(() => {
                feature.end();
            })
        );

        return () => {
            abortController.abort();
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    if (loading) {
        return (
            <>
                <ModalsChildren />
                <LoaderPage />
            </>
        );
    }

    if (error || !defaultShareRoot.volumeId || !defaultShareRoot.shareId || !defaultShareRoot.linkId) {
        throw error || new Error('Default share failed to be loaded');
    }

    const rootShare = {
        volumeId: defaultShareRoot.volumeId,
        shareId: defaultShareRoot.shareId,
        linkId: defaultShareRoot.linkId,
    };

    const routes = (
        <>
            <Route path="devices/*" element={<DevicesContainer />} />
            <Route path="trash/*" element={<TrashContainer />} />
            <Route path="no-access/*" element={<NoAccessContainer />} />
            <Route path="shared-urls/*" element={<SharedURLsContainer />} />
            {!isDirectSharingDisabled && <Route path="shared-with-me/*" element={<SharedWithMeContainer />} />}
            <Route path="photos/*" element={<PhotosWithAlbumsContainer />} />
            {searchEnabled && <Route path="search/*" element={<SearchContainer />} />}
            {/* `n/` namespaces node UID URLs, so other kinds of links can get their own prefix. */}
            <Route path="n/:nodeUid" element={<NodeUidContainer />} />
            {/* Deprecated: only for invitation links (`?invitation=` or `?externalInvitationID=`), others go to the root. */}
            <Route path=":volumeId/:linkId/*" element={<VolumeLinkContainer />} />
            {/* Deprecated: share-based routes, to be replaced by the node UID route. */}
            <Route path=":shareId/file/:linkId/*" element={<FileContainer />} />
            <Route path=":shareId/folder/:linkId/*" element={<FolderContainer />} />
            <Route
                path="*"
                element={
                    <Navigate to={`${defaultShareRoot?.shareId}/folder/${defaultShareRoot?.linkId}`} replace={true} />
                }
            />
        </>
    );

    return (
        <ActiveShareProvider defaultShareRoot={rootShare}>
            <ModalsChildren />
            <FloatingElements>
                <GiftFloatingButton />
                <TransferManager
                    drawerWidth={drawerWidth}
                    deprecatedRootShareId={defaultShareRoot.shareId}
                    subscription={subscription}
                />
            </FloatingElements>
            <DriveWindow>
                <Routes>
                    <Route path="/u/:clientId">{routes}</Route>
                    {routes}
                </Routes>
            </DriveWindow>
        </ActiveShareProvider>
    );
}

const MainContainer: FunctionComponent = () => {
    const location = useLocation();
    const { init } = useDrive();
    const [user] = useUser();
    // Start without the loader when the SDK is already set up: the init effect below skips `initializeSDK`, which is
    // the only place that turns the loader off, so a remount (after a language or date settings change) would stay on
    // the loader forever.
    const [loading, setLoading] = useState(() => !getDrive());
    const coreEventManager = useEventManager();
    const isRecentlyAccessedEnabled = useFlag('DriveWebRecentlyAccessed');

    useEffect(() => {
        if (loading) {
            return;
        }
        void getBusDriver().subscribeSdkDriveEvents('mainContainer', coreEventManager);
        return () => {
            void getBusDriver().unsubscribeSdkDriveEvents('mainContainer');
        };
    }, [coreEventManager, loading]);

    // My files is polled for as long as Drive is open, whatever the view.
    useEffect(() => {
        if (loading) {
            return;
        }
        void getBusDriver().subscribeSdkEventsMyUpdates('mainContainer');
        return () => {
            void getBusDriver().unsubscribeSdkEventsMyUpdates('mainContainer');
        };
    }, [loading]);

    useEffect(() => {
        let drive = getDrive();

        const initializeSDK = async () => {
            const userPlan = isPaid(user) ? 'paid' : 'free';
            init({
                appName: config.APP_NAME,
                appVersion: config.APP_VERSION,
                userPlan,
                logging,
                metricHandler: {
                    onEvent: (metric) => driveMetrics.globalErrors.onDriveSDKMetricEvent(metric.event),
                },
            });

            drive = getDrive();
            await drive.getMyFilesRootFolder();

            const photos = getDriveForPhotos();
            await photos.getMyPhotosRootFolder();

            if (isRecentlyAccessedEnabled) {
                recentlyAccessed.start();
            }

            setLoading(false);
        };
        if (!drive) {
            void initializeSDK();
        }
    }, [init, user, isRecentlyAccessedEnabled]);

    if (loading) {
        return <LoaderPage />;
    }
    return (
        <SubscriptionModalProvider app={config.APP_NAME}>
            <EasySwitchProvider drive={getDrive()} oauthViews={driveOAuthViewsOverride}>
                <GlobalLoaderProvider>
                    <GlobalLoader />
                    <LocationErrorBoundary location={location}>
                        <DriveProvider>
                            <QuickSettingsRemindersProvider>
                                <InitContainer />
                            </QuickSettingsRemindersProvider>
                        </DriveProvider>
                    </LocationErrorBoundary>
                </GlobalLoaderProvider>
            </EasySwitchProvider>
        </SubscriptionModalProvider>
    );
};

export default MainContainer;
