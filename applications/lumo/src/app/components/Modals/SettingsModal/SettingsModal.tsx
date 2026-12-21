import React, { useMemo, useState } from 'react';

import { clsx } from 'clsx';
import { c } from 'ttag';

import { useAllSubscriptions } from '@proton/account/allSubscriptions/hooks';
import { useEntitlementChecksForOrgAndUser } from '@proton/account/entitlementCatalog/hooks';
import { useOrganization } from '@proton/account/organization/hooks';
import { useUser } from '@proton/account/user/hooks';
import { useUserPermissions } from '@proton/account/userPermissions/hooks';
import { Avatar } from '@proton/atoms/Avatar/Avatar';
import { Button } from '@proton/atoms/Button/Button';
import { ButtonLike } from '@proton/atoms/Button/ButtonLike';
import { Card } from '@proton/atoms/Card/Card';
import { SkeletonLoader } from '@proton/atoms/SkeletonLoader/SkeletonLoader';
import { Toggle } from '@proton/atoms/Toggle/Toggle';
import { Tooltip } from '@proton/atoms/Tooltip/Tooltip';
import SettingsLink from '@proton/components/components/link/SettingsLink';
import type { ModalOwnProps } from '@proton/components/components/modalTwo/Modal';
import ModalTwo, { ModalContext } from '@proton/components/components/modalTwo/Modal';
import ModalTwoContent from '@proton/components/components/modalTwo/ModalContent';
import { useModalStateObject } from '@proton/components/components/modalTwo/useModalState';
import { isDesktopEnvironment } from '@proton/lumo-api-client/core/desktop-tools';
import { getCurrentLumoSubscription } from '@proton/lumo-plans/lumoSubscription';
import { useLumoPlanOptions } from '@proton/lumo-plans/useLumoPlanOptions';
import { ADDON_PREFIXES, PLAN_NAMES, PLANS } from '@proton/payments/core/constants';
import { EntitlementName } from '@proton/payments/core/entitlements/entitlement-names';
import { getUnreadableSubscriptionsReason } from '@proton/payments/core/entitlements/unreadable-subscriptions';
import { hasAddonFromPlanIDs, supportsAddonType } from '@proton/payments/core/plan/addons';
import { isManagedExternally } from '@proton/payments/core/subscription/helpers/external-management';
import { getPlanIDs } from '@proton/payments/core/subscription/helpers/plan-ids';
import type { Subscription } from '@proton/payments/core/subscription/interface';
import { LUMO_TIER_PLANS } from '@proton/payments/core/subscription/lumo-purchase-rules';
import { getUpgradePath } from '@proton/payments/core/subscription/upsell';
import { BRAND_NAME, LUMO_SHORT_APP_NAME } from '@proton/shared/lib/constants';
import { getCanUpdateBilling } from '@proton/shared/lib/helpers/orgPermissions';
import type { Organization } from '@proton/shared/lib/interfaces/Organization';
import { isOrganizationDuo, isOrganizationFamily } from '@proton/shared/lib/organization/helper';
import { getPlanName as getSubscriptionPlanName } from '@proton/shared/lib/payments/subscription/helpers/plan-info';

import { AccountPlanCards } from '../../../features/plan/components/AccountPlanCards';
import { LumoIncludedPlanCard } from '../../../features/plan/components/LumoIncludedPlanCard';
import { useLumoUserSettings } from '../../../hooks';
import { useDictationLanguage } from '../../../hooks/useDictationLanguage';
import { useDriveFolderIndexing } from '../../../hooks/useDriveFolderIndexing';
import { useLumoAnimatedBackground } from '../../../hooks/useLumoAnimatedBackground';
import { useLumoAuthAction } from '../../../hooks/useLumoAuthAction';
import { useLumoFlags } from '../../../hooks/useLumoFlags';
import { useLumoPlan } from '../../../hooks/useLumoPlan';
import { useMessageSearch } from '../../../hooks/useMessageSearch';
import { DbApi } from '../../../indexedDb/db';
import LumoLogoHeader from '../../../layouts/header/LumoLogo';
import { useLumoTheme } from '../../../providers';
import { useIsGuest } from '../../../providers/IsGuestProvider';
import { isBulkConversationExportSupported } from '../../../redux/bulkConversationExport';
import { useLumoSelector } from '../../../redux/hooks';
import { selectAttachments, selectConversations, selectMessages } from '../../../redux/selectors';
import { selectSpaceMap } from '../../../redux/slices/core/spaces';
import { SearchService } from '../../../services/search/searchService';
import type { SpaceId } from '../../../types';
import { LumoSettingsUpsellSection } from '../../../upsells/composed/LumoSettingsUpsellSection';
import { sendArtifactCreationDefaultChangedEvent } from '../../../util/telemetry';
import { isNativeMobileApp } from '../../../util/userAgent';
import { getInitials } from '../../../util/username';
import { LumoDatabaseAdapter } from '../../../workers/search/adapters/DatabaseAdapter';
import LumoThemeButton from '../../Buttons/LumoThemeButton';
import { ChatSearchSelect, FileSearchSelect } from '../../ChatSearchSelect/ChatSearchSelect';
import { DictationLanguageSelect } from '../../Composer/DictationLanguageSelect';
import { useNativeComposerVisibilityApi } from '../../Composer/hooks/useNativeComposerVisibilityApi';
import { IndexingStatusBanner } from '../../Files/DriveBrowser/IndexingStatusBanner';
import { CreateFreeAccountLink } from '../../Guest/CreateFreeAccountLink/CreateFreeAccountLink';
import { SignInButton } from '../../Guest/SignInLink';
import { type IconName, LumoIcon } from '../../LumoIcon/LumoIcon';
import { ConversationExportModal } from '../ConversationExportModal/ConversationExportModal';
import AboutPanel from './AboutPanel';
import DeleteAllButton from './DeleteAllButton';
import DesktopSettingsPanel from './DesktopSettingsPanel';
import { ExternallyManagedSubscriptionSection } from './ExternallyManagedSubscriptionSection';
import { FontSizeSettingRow } from './FontSizeSettingRow';
import MemoryPanel from './MemoryPanel';
import PersonalizationPanel from './PersonalizationPanel';
import { SearchIndexManagement } from './SearchIndex/SearchIndexManagement';
import { SettingsGroup, SettingsSectionItem } from './SettingsSectionItem';

import './SettingsModal.scss';

interface SettingsItem {
    id: string;
    icon: IconName;
    getText: () => string;
    guest: boolean;
}

const BASE_SETTINGS_ITEMS: SettingsItem[] = [
    {
        id: 'account',
        icon: 'User',
        getText: () => c('collider_2025: Settings Item').t`Account`,
        guest: true,
    },
    {
        id: 'personalization',
        icon: 'SlidersHorizontal',
        getText: () => c('collider_2025: Settings Item').t`Personalization`,
        guest: true,
    },
    {
        id: 'memory',
        icon: 'BrainCircuit',
        getText: () => c('collider_2025: Settings Item').t`Memory`,
        guest: false,
    },
    { id: 'general', icon: 'Settings', getText: () => c('collider_2025: Settings Item').t`General`, guest: false },
    {
        id: 'appearance',
        icon: 'Palette',
        getText: () => c('collider_2025: Settings Item').t`Appearance`,
        guest: true,
    },
    { id: 'about', icon: 'Info', getText: () => c('collider_2025: Settings Item').t`About`, guest: true },
];

const DESKTOP_APP_SETTINGS_ITEM: SettingsItem = {
    id: 'desktop',
    icon: 'Blocks',
    getText: () => c('collider_2025: Settings Item').t`Desktop app`,
    guest: false,
};

function buildSettingsItems(memoryEnabled: boolean, desktopAppSettingsEnabled: boolean): SettingsItem[] {
    const items = memoryEnabled ? BASE_SETTINGS_ITEMS : BASE_SETTINGS_ITEMS.filter((item) => item.id !== 'memory');
    if (!desktopAppSettingsEnabled) {
        return items;
    }
    const generalIndex = items.findIndex((item) => item.id === 'general');
    const insertAt = generalIndex >= 0 ? generalIndex + 1 : items.length;
    return [...items.slice(0, insertAt), DESKTOP_APP_SETTINGS_ITEM, ...items.slice(insertAt)];
}

const LumoSettingsSidebar = ({
    activePanel,
    onPanelChange,
    isGuest,
    items,
}: {
    activePanel: string;
    onPanelChange: (panel: string) => void;
    isGuest: boolean;
    items: SettingsItem[];
}) => {
    return (
        <div className="flex flex-column flex-nowrap gap-1 w-full">
            <div className="hidden md:flex gap-2 pb-5 pl-1">
                <LumoLogoHeader />
            </div>

            {/* Navigation Items */}
            <ul className="unstyled m-0 flex flex-row md:flex-column flex-nowrap gap-1">
                {items.map((item) => (
                    <li key={item.id}>
                        <Button
                            shape="ghost"
                            className={clsx(
                                'lumo-settings-nav-item flex flex-row flex-nowrap items-center justify-start gap-3',
                                activePanel === item.id && 'is-active'
                            )}
                            onClick={() => onPanelChange(item.id)}
                            fullWidth
                            disabled={isGuest && !item.guest}
                            aria-pressed={activePanel === item.id}
                        >
                            <LumoIcon className="shrink-0" name={item.icon} size={16} />
                            <span className="text-ellipsis">{item.getText()}</span>
                        </Button>
                    </li>
                ))}
            </ul>
        </div>
    );
};

const AppearanceSettingsPanel = () => {
    const { isDarkLumoTheme } = useLumoTheme();
    const { isAnimatedBackgroundEnabled, isToggleDisabled, setAnimatedBackgroundEnabled } = useLumoAnimatedBackground();

    return (
        <div className="flex flex-column flex-nowrap *:min-size-auto gap-4">
            <div className="flex flex-column flex-nowrap gap-4 mb-4">
                <SettingsSectionItem
                    icon={isDarkLumoTheme ? 'Moon' : 'Sun'}
                    text={c('collider_2025: Title').t`Theme`}
                    subtext={c('collider_2025: Description').t`Switch between light and dark mode`}
                />
                <LumoThemeButton />
            </div>

            <FontSizeSettingRow />

            <SettingsSectionItem
                icon="Image"
                text={c('collider_2025: Title').t`Animated background`}
                subtext={c('collider_2025: Description').t`Show animated background on the home screen`}
                button={
                    <Tooltip
                        title={
                            isToggleDisabled
                                ? c('Tooltip').t`The reduce motion setting is already enabled on this device`
                                : undefined
                        }
                        closeDelay={0}
                        openDelay={0}
                    >
                        <Toggle
                            id="animated-background-toggle"
                            checked={isAnimatedBackgroundEnabled}
                            disabled={isToggleDisabled}
                            onChange={() => {
                                setAnimatedBackgroundEnabled(!isAnimatedBackgroundEnabled);
                            }}
                        />
                    </Tooltip>
                }
            />
        </div>
    );
};

/** General settings panel for authenticated users */
const GeneralSettingsPanelAuth = ({ onClose }: { onClose?: () => void }) => {
    const {
        externalTools: isLumoToolingEnabled,
        artifactsView: isArtifactsViewEnabled,
        visualizationInstructions: isVisualizationInstructionsEnabled,
        retrievalTools: isRetrievalToolsEnabled,
    } = useLumoFlags();
    const [user] = useUser();
    const userId = user?.ID;
    const { lumoUserSettings, updateSettings } = useLumoUserSettings();
    const exportModal = useModalStateObject();
    const { language: dictationLanguage, setLanguage: setDictationLanguage } = useDictationLanguage();
    const showProjectConversationsInHistory = lumoUserSettings.showProjectConversationsInHistory ?? false;
    const automaticWebSearch = lumoUserSettings.automaticWebSearch ?? false;
    const automaticArtifactCreation = lumoUserSettings.automaticArtifactCreation ?? true;
    const visualizationInstructionsEnabled = lumoUserSettings.isVisualizationInstructionsEnabled ?? true;
    const conversationSearch = lumoUserSettings.conversationSearch ?? 'none';
    const crossProjectSearchEnabled = lumoUserSettings.isCrossProjectSearchEnabled ?? false;

    // Index management state
    const conversations = useLumoSelector(selectConversations);
    const messages = useLumoSelector(selectMessages);
    const spaceMap = useLumoSelector(selectSpaceMap);
    const attachments = useLumoSelector(selectAttachments);
    const { indexingStatus: messageIndexingStatus } = useMessageSearch();
    const {
        rehydrateFolders,
        isIndexing: isDriveIndexing,
        indexingStatus: driveIndexingStatus,
    } = useDriveFolderIndexing();
    const [isIndexing, setIsIndexing] = useState(false);
    const [indexError, setIndexError] = useState<string | null>(null);

    const handleReindex = React.useCallback(async () => {
        if (isIndexing || isDriveIndexing || !userId) {
            return;
        }

        setIsIndexing(true);
        setIndexError(null);

        try {
            const db = new DbApi(userId);
            await db.initialize();
            await new LumoDatabaseAdapter(db).clearEngineBlobs();
            await new Promise((resolve) => setTimeout(resolve, 500));

            const searchService = SearchService.get(userId);
            if (!searchService) {
                setIndexError(c('collider_2025: Error').t`Search service not available`);
                return;
            }

            try {
                await searchService.resetConversationIndex();
                await searchService.syncConversations(() => ({ conversations, messages }));
            } catch (error) {
                console.error('[Settings] Conversation indexing failed:', error);
            }

            const validSpaceIds = new Set<SpaceId>(Object.keys(spaceMap) as SpaceId[]);
            await rehydrateFolders(validSpaceIds);

            // Reindex uploaded project attachments (non-Drive files)
            try {
                const attachmentList = Object.values(attachments);
                if (attachmentList.length > 0) {
                    console.log('[Settings] Reindexing uploaded attachments...');
                    const result = await searchService.reindexUploadedAttachments(attachmentList);
                    console.log('[Settings] Attachment reindexing result:', result);
                }
            } catch (error) {
                console.error('[Settings] Attachment reindexing failed:', error);
            }
        } catch (error) {
            console.error('[Settings] Re-indexing failed:', error);
            setIndexError(c('collider_2025: Error').t`Re-indexing failed. Please try again.`);
        } finally {
            setIsIndexing(false);
        }
    }, [conversations, messages, isIndexing, isDriveIndexing, userId, rehydrateFolders, spaceMap, attachments]);

    const showIndexingProgress = isDriveIndexing && driveIndexingStatus;
    const hasError = indexError || messageIndexingStatus.error;

    const hasToolSettings = isLumoToolingEnabled || isArtifactsViewEnabled || isVisualizationInstructionsEnabled;

    // translator: Title of the Settings row and dialog for exporting the account's chat history.
    const exportAllChatsLabel = c('collider_2025: Title').t`Export all chats`;

    return (
        <div className="flex flex-column flex-nowrap shrink-0 *:min-size-auto gap-6 pb-6">
            <SettingsGroup title={c('collider_2025: Title').t`Chats`}>
                <SettingsSectionItem
                    icon="Folder"
                    text={c('collider_2025: Title').t`Project chats in Recent`}
                    subtext={c('collider_2025: Description')
                        .t`Show chats from your projects alongside other chats in the Recent section of the sidebar.`}
                    button={
                        <Toggle
                            id="show-project-conversations-toggle"
                            checked={showProjectConversationsInHistory}
                            onChange={() => {
                                updateSettings({
                                    showProjectConversationsInHistory: !showProjectConversationsInHistory,
                                    _autoSave: true,
                                });
                            }}
                        />
                    }
                />
            </SettingsGroup>

            <SettingsGroup title={c('collider_2025: Title').t`Voice`}>
                <SettingsSectionItem
                    icon="Mic"
                    text={c('collider_2025: Title').t`Dictation language`}
                    subtext={c('collider_2025: Description').t`Choose the language you speak when using dictation.`}
                    button={
                        <div className="min-w-custom" style={{ '--min-w-custom': '10rem' }}>
                            <DictationLanguageSelect
                                id="dictation-language-select"
                                value={dictationLanguage}
                                onChange={setDictationLanguage}
                            />
                        </div>
                    }
                />
            </SettingsGroup>

            {hasToolSettings && (
                <SettingsGroup title={c('collider_2025: Title').t`Tools`}>
                    {isLumoToolingEnabled && (
                        <SettingsSectionItem
                            icon="Globe"
                            text={c('collider_2025: Title').t`Web search`}
                            subtext={c('collider_2025: Description').t`Enable web search by default in new chats.`}
                            button={
                                <Toggle
                                    id="automatic-web-search-toggle"
                                    checked={automaticWebSearch}
                                    onChange={() => {
                                        updateSettings({
                                            automaticWebSearch: !automaticWebSearch,
                                            _autoSave: true,
                                        });
                                    }}
                                />
                            }
                        />
                    )}
                    {isArtifactsViewEnabled && (
                        <SettingsSectionItem
                            icon="FileText"
                            text={c('collider_2025: Title').t`Creations`}
                            subtext={c('collider_2025: Description')
                                .t`Let ${LUMO_SHORT_APP_NAME} open documents, code, and web pages in a canvas beside your chat. Change this for individual chats in Tools.`}
                            button={
                                <Toggle
                                    id="automatic-artifact-creation-toggle"
                                    checked={automaticArtifactCreation}
                                    onChange={() => {
                                        const enabled = !automaticArtifactCreation;
                                        sendArtifactCreationDefaultChangedEvent(enabled);
                                        updateSettings({
                                            automaticArtifactCreation: enabled,
                                            _autoSave: true,
                                        });
                                    }}
                                />
                            }
                        />
                    )}
                    {isVisualizationInstructionsEnabled && (
                        <SettingsSectionItem
                            icon="ChartLine"
                            text={c('collider_2025: Title').t`Data visualizations`}
                            subtext={c('collider_2025: Description')
                                .t`Let ${LUMO_SHORT_APP_NAME} generate charts when they help explain an answer.`}
                            button={
                                <Toggle
                                    id="visualization-instructions-toggle"
                                    checked={visualizationInstructionsEnabled}
                                    onChange={() => {
                                        updateSettings({
                                            isVisualizationInstructionsEnabled: !visualizationInstructionsEnabled,
                                            _autoSave: true,
                                        });
                                    }}
                                />
                            }
                        />
                    )}
                </SettingsGroup>
            )}

            {isRetrievalToolsEnabled && (
                <SettingsGroup
                    title={c('collider_2025: Title').t`What can ${LUMO_SHORT_APP_NAME} see?`}
                    description={c('collider_2025: Description')
                        .t`What ${LUMO_SHORT_APP_NAME} can look up when answering. Each project can change these for its own chats.`}
                >
                    <SettingsSectionItem
                        icon="MessagesSquare"
                        text={c('collider_2025: Title').t`Past chats`}
                        subtext={c('collider_2025: Description')
                            .t`Which other chats can ${LUMO_SHORT_APP_NAME} look up. Ghost chats are never searched.`}
                        button={
                            <div className="min-w-custom" style={{ '--min-w-custom': '10rem' }}>
                                <ChatSearchSelect
                                    id="conversation-search-select"
                                    context="settings"
                                    value={conversationSearch}
                                    onChange={(value) => {
                                        updateSettings({ conversationSearch: value, _autoSave: true });
                                    }}
                                />
                            </div>
                        }
                    />
                    <SettingsSectionItem
                        icon="FolderSearch"
                        text={c('collider_2025: Title').t`Project files`}
                        subtext={c('collider_2025: Description')
                            .t`Whether ${LUMO_SHORT_APP_NAME} can also look up files from other projects.`}
                        button={
                            <div className="min-w-custom" style={{ '--min-w-custom': '10rem' }}>
                                <FileSearchSelect
                                    id="cross-project-search-select"
                                    context="settings"
                                    value={crossProjectSearchEnabled}
                                    onChange={(value) => {
                                        updateSettings({ isCrossProjectSearchEnabled: value, _autoSave: true });
                                    }}
                                />
                            </div>
                        }
                    />
                </SettingsGroup>
            )}

            <SettingsGroup title={c('collider_2025: Title').t`Search`}>
                <SettingsSectionItem
                    icon="Search"
                    text={c('collider_2025: Title').t`Search index`}
                    subtext={
                        <div className="flex flex-column gap-1">
                            <span className="lumo-color-glyph-mid">{c('collider_2025: Description')
                                .t`Reset the encrypted search index for your chats and Drive files.`}</span>

                            {showIndexingProgress && (
                                <IndexingStatusBanner
                                    indexingStatus={driveIndexingStatus}
                                    isIndexing={isDriveIndexing}
                                    inline
                                />
                            )}
                            {hasError && (
                                <span className="lumo-body-small lumo-color-signal-danger">
                                    {indexError || messageIndexingStatus.error}
                                </span>
                            )}
                        </div>
                    }
                    button={
                        <SearchIndexManagement onReindex={handleReindex} disabled={isIndexing || isDriveIndexing} />
                    }
                />
            </SettingsGroup>

            <SettingsGroup title={c('collider_2025: Title').t`Your data`}>
                {isBulkConversationExportSupported() && (
                    <SettingsSectionItem
                        icon="Download"
                        text={exportAllChatsLabel}
                        subtext={
                            // translator: Describes the account chat history download. ZIP is the archive format.
                            c('collider_2025: Description').t`Download your full chat history as a ZIP archive.`
                        }
                        button={
                            <Button
                                shape="outline"
                                aria-label={exportAllChatsLabel}
                                onClick={() => exportModal.openModal(true)}
                            >
                                {c('collider_2025:Action').t`Export`}
                            </Button>
                        }
                    />
                )}
                <SettingsSectionItem
                    icon="MessageSquare"
                    text={c('collider_2025: Title').t`Delete all data`}
                    subtext={c('collider_2025: Description')
                        .t`Permanently delete your projects, chats, and saved memories. This cannot be undone.`}
                    button={<DeleteAllButton onClose={onClose} />}
                />
            </SettingsGroup>
            {exportModal.render && <ConversationExportModal {...exportModal.modalProps} allChats />}
        </div>
    );
};
const getPlanName = (hasLumoSeat: boolean, isVisionary: boolean, hasLumoB2B: boolean) => {
    if (hasLumoB2B) {
        // translator: Generic badge for a Lumo business seat whose subscription name is unavailable.
        return c('collider_2025: Title').t`${LUMO_SHORT_APP_NAME} Business`;
    }
    // Visionary includes Lumo and gets its own "Visionary" badge, so it needs no generic Lumo badge.
    if (hasLumoSeat && !isVisionary) {
        // translator: Badge next to the user's account name. ${LUMO_SHORT_APP_NAME} is the product name.
        return c('collider_2025: Title').t`${LUMO_SHORT_APP_NAME} Plus`;
    }
    return;
};

const getStoreManagedLumoPlan = (subscriptions: Subscription[] = []) => {
    for (const subscription of subscriptions) {
        if (!isManagedExternally(subscription)) {
            continue;
        }

        const plans = getPlanIDs(subscription);
        const tier = LUMO_TIER_PLANS.findLast((plan) => (plans[plan] ?? 0) > 0);
        if (tier) {
            return { managedBy: 'native', subscription, tier } as const;
        }
    }
};

const getFamilyPlanName = (organization?: Organization) => {
    if (isOrganizationDuo(organization)) {
        return PLAN_NAMES[PLANS.DUO];
    }
    if (isOrganizationFamily(organization)) {
        return PLAN_NAMES[PLANS.FAMILY];
    }
};

interface AccountSubscriptionSkeletonProps {
    /** Reserve space for the subscription actions while business billing permissions load. */
    showActions: boolean;
}

const AccountSubscriptionSkeleton = ({ showActions }: AccountSubscriptionSkeletonProps) => (
    <div className="flex flex-column flex-nowrap gap-2">
        <output className="sr-only">
            {
                // translator: Screen reader status while Account Settings loads the user's subscription details.
                c('collider_2025: Info').t`Loading subscription details`
            }
        </output>
        <SkeletonLoader width="6rem" height="1.25rem" />
        <Card background={false} padded={false} rounded="xl" className="flex flex-column flex-nowrap gap-1.5 p-5">
            <SkeletonLoader width="45%" height="1.75rem" />
            <SkeletonLoader width="60%" height="1.25rem" index={1} />
            <SkeletonLoader width="75%" height="1.25rem" index={2} />
            {showActions && (
                <div className="flex flex-wrap gap-2 mt-2">
                    <SkeletonLoader width="11rem" height="2.5rem" className="max-w-full radius-8" index={3} />
                    <SkeletonLoader width="8rem" height="2.5rem" className="max-w-full radius-8" index={3} />
                </div>
            )}
        </Card>
    </div>
);

const AccountSettingsPanel = ({ onClose }: { onClose?: () => void }) => {
    const [user] = useUser();
    const [organization] = useOrganization();
    const { hasLumoSeat, isVisionary, hasLumoB2B, isLumoPlanLoading, userIsMember } = useLumoPlan();
    const planOptions = useLumoPlanOptions();
    const [subscriptions, subscriptionsLoading] = useAllSubscriptions();
    const currentLumoSubscription = getCurrentLumoSubscription(subscriptions);
    // Subscribers manage their plan here even when there is nothing left to buy.
    const showPlanCards =
        planOptions.isWebPurchaseEnabled &&
        !userIsMember &&
        (planOptions.showPlanCards || Boolean(currentLumoSubscription));

    const [entitlements, entitlementsLoading] = useEntitlementChecksForOrgAndUser();
    const [{ permissions }, userPermissionsLoading] = useUserPermissions();
    const { apiKeyManagement } = useLumoFlags();
    const storePlan = getStoreManagedLumoPlan(subscriptions);
    const familyPlanName = user.isMember ? getFamilyPlanName(organization) : undefined;
    const unreadableSubscriptionsReason = getUnreadableSubscriptionsReason({ user, organization });
    const billingPermissionsLoading =
        !unreadableSubscriptionsReason && (userPermissionsLoading || permissions === null);
    const isBusiness = organization?.IsBusiness || entitlements.isB2B;
    const isBusinessLoading = isBusiness && (entitlementsLoading || billingPermissionsLoading);
    const canManageBilling =
        !unreadableSubscriptionsReason && !billingPermissionsLoading && getCanUpdateBilling(user, permissions);
    const organizationHasLumo = entitlements.quantityTotal(EntitlementName.MaxLumoSeats) > 0;
    const { subscriptions: businessLumoSubscriptions } = entitlements.findSubscriptionsMatching({
        includes: [EntitlementName.Business, EntitlementName.MaxLumoSeats],
    });
    const businessLumoSubscription = businessLumoSubscriptions.length === 1 ? businessLumoSubscriptions[0] : undefined;
    const addonSubscriptions =
        !organizationHasLumo && canManageBilling
            ? subscriptions?.filter(
                  (subscription) =>
                      !isManagedExternally(subscription) &&
                      entitlements.withSelection(subscription).isB2B &&
                      supportsAddonType(getPlanIDs(subscription), ADDON_PREFIXES.LUMO)
              )
            : [];
    const addonSubscription = addonSubscriptions?.length === 1 ? addonSubscriptions[0] : undefined;
    const businessSubscription = businessLumoSubscription ?? addonSubscription;
    const subscriptionPlan = businessSubscription && getSubscriptionPlanName(businessSubscription);
    // Members of a multi-user plan cannot fetch its subscription. Use the organization label only for display.
    const memberPlanName =
        unreadableSubscriptionsReason === 'member' && organization ? PLAN_NAMES[organization.PlanName] : undefined;
    const businessPlanName = subscriptionPlan ? PLAN_NAMES[subscriptionPlan] : memberPlanName;
    const brandedBusinessPlanName =
        businessPlanName &&
        (businessPlanName.startsWith(`${BRAND_NAME} `) ? businessPlanName : `${BRAND_NAME} ${businessPlanName}`);
    const isLumoProfessional =
        subscriptionPlan === PLANS.LUMO_BUSINESS ||
        (unreadableSubscriptionsReason === 'member' &&
            entitlements.hasMatchingSubscription({
                includes: [EntitlementName.Business, EntitlementName.MaxLumoSeats, EntitlementName.FlagsLumo],
                excludes: [
                    EntitlementName.FlagsDrive,
                    EntitlementName.FlagsInbox,
                    EntitlementName.FlagsMeet,
                    EntitlementName.FlagsPass,
                    EntitlementName.FlagsVpn,
                    EntitlementName.FlagsWallet,
                ],
            }));
    const isLumoAddon =
        businessLumoSubscription && hasAddonFromPlanIDs(ADDON_PREFIXES.LUMO, getPlanIDs(businessLumoSubscription));
    const addLumoPath =
        addonSubscription &&
        getUpgradePath({
            user,
            subscription: addonSubscription,
            target: 'checkout',
            cycle: addonSubscription.Cycle,
            fixedCycle: true,
            disablePlanSelection: true,
        });
    const showApiCreditsLink = canManageBilling && apiKeyManagement && entitlements.hasLumoApi && !isNativeMobileApp();
    const businessPlan =
        entitlements.isB2B && !isBusinessLoading
            ? ({
                  managedBy: 'organization',
                  planName: brandedBusinessPlanName,
                  lumo: !organizationHasLumo
                      ? 'unavailable'
                      : !hasLumoSeat && !canManageBilling
                        ? 'unassigned'
                        : isLumoProfessional
                          ? 'professional'
                          : isLumoAddon
                            ? 'addon'
                            : 'included',
                  canManageBilling,
                  addLumoPath,
                  showApiCreditsLink,
                  onOpenApi: onClose,
              } as const)
            : undefined;
    // The native apps sell only through their store, so a plan bought on the web is managed in the Proton account.
    const webPlan =
        isNativeMobileApp() && currentLumoSubscription && !isManagedExternally(currentLumoSubscription.subscription)
            ? ({ managedBy: 'web', tier: currentLumoSubscription.tier } as const)
            : undefined;
    const managedSubscription =
        storePlan ??
        webPlan ??
        businessPlan ??
        (familyPlanName ? ({ managedBy: 'family', planName: familyPlanName, hasLumoSeat } as const) : undefined);
    const isSubscriptionLoading =
        !managedSubscription && (subscriptionsLoading || isLumoPlanLoading || isBusinessLoading);
    // translator: Account badge for a member whose organization includes Lumo in its business subscription. ${BRAND_NAME} is the company name.
    const businessMemberBadge = c('collider_2025: Badge').t`${BRAND_NAME} Business`;
    const businessBadge = businessPlan
        ? (businessPlanName ?? (user.isMember && businessPlan.lumo === 'included' ? businessMemberBadge : undefined))
        : undefined;
    // A Lumo tier names itself (Basic, Plus or Ultra); the generic badges cover seats from other plans.
    const lumoTier = storePlan?.tier ?? currentLumoSubscription?.tier;
    const planName = lumoTier
        ? PLAN_NAMES[lumoTier]
        : (businessBadge ?? familyPlanName ?? getPlanName(hasLumoSeat, isVisionary, hasLumoB2B));
    const { isEnabled: isNativeAuthEnabled, trigger: triggerAuthAction } = useLumoAuthAction();

    // On native mobile the account settings live outside the WebView, so hand the
    // action to the client instead of letting the link navigate to account.
    const handleClick = (event: React.MouseEvent) => {
        if (!isNativeAuthEnabled) {
            return;
        }
        event.preventDefault();
        triggerAuthAction('webaccountsettings');
    };

    return (
        <div className="flex flex-column flex-nowrap shrink-0 gap-4 w-full min-w-0">
            <ButtonLike
                as={SettingsLink}
                path={''}
                onClick={handleClick}
                className="user-settings-card flex flex-row flex-nowrap shrink-0 items-center gap-3 w-full text-left cursor-pointer"
            >
                <Avatar className="shrink-0 lumo-title-small">{getInitials(user.DisplayName ?? user.Name)}</Avatar>
                <div className="flex flex-column flex-nowrap flex-1 items-start gap-0.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <span className="min-w-0 lumo-title-small text-break lumo-color-glyph">
                            {user.DisplayName ?? user.Name}
                        </span>
                        {isSubscriptionLoading && (
                            <SkeletonLoader width="6.5rem" height="1.25rem" className="max-w-full radius-full" />
                        )}
                        {!isSubscriptionLoading && planName && (
                            <span className="plan-name inline-flex items-center min-w-0 px-2 py-0.5 radius-full lumo-label-small text-break lumo-color-glyph-brand-text lumo-bg-control-fill-mid">
                                {planName}
                            </span>
                        )}

                        {!isSubscriptionLoading && isVisionary && (
                            <span className="plan-name inline-flex items-center px-2 py-0.5 radius-full lumo-label-small lumo-color-glyph-brand-text lumo-bg-control-fill-mid">
                                {c('collider_2025: Title').t`Visionary`}
                            </span>
                        )}
                    </div>
                    <span className="min-w-0 lumo-body-medium text-break lumo-color-glyph-mid">{user.Email}</span>
                </div>
                <LumoIcon name="ChevronRight" className="shrink-0 lumo-color-glyph-mid" size={16} aria-hidden="true" />
            </ButtonLike>

            <div className="shrink-0 pb-4">
                {isSubscriptionLoading ? (
                    <AccountSubscriptionSkeleton showActions={isBusiness && !unreadableSubscriptionsReason} />
                ) : managedSubscription ? (
                    <ExternallyManagedSubscriptionSection {...managedSubscription} />
                ) : showPlanCards ? (
                    <AccountPlanCards
                        current={currentLumoSubscription}
                        loading={<AccountSubscriptionSkeleton showActions={false} />}
                    />
                ) : isVisionary ? (
                    <LumoIncludedPlanCard
                        title={PLAN_NAMES[PLANS.VISIONARY]}
                        // translator: describes the Visionary plan, which includes Lumo. ${LUMO_SHORT_APP_NAME} is the product name
                        description={c('lumo_2026: Info').t`The best of ${LUMO_SHORT_APP_NAME}, at no extra cost`}
                    />
                ) : (
                    <LumoSettingsUpsellSection />
                )}
            </div>
        </div>
    );
};

const AccountSettingsPanelGuest = () => {
    const createLink = <CreateFreeAccountLink key="create-free-account-link" />;
    return (
        <div
            className="flex flex-column flex-nowrap gap-4 w-full min-w-0 min-h-custom"
            style={{ '--min-h-custom': 'auto' }}
        >
            <SettingsSectionItem
                icon="User"
                text={c('collider_2025: Title').t`Guest`}
                subtext={
                    // translator: createLink is a button Create a free account
                    c('collider_2025: Description')
                        .jt`Sign in to access your account and unlock more features. Don't have one? ${createLink}`
                }
                button={<SignInButton color="weak" shape="outline" />}
            />
            <LumoSettingsUpsellSection />
        </div>
    );
};

interface SettingsModalProps extends ModalOwnProps {
    initialPanel?: string;
}

const SettingsModal = ({ initialPanel = 'account', ...modalProps }: SettingsModalProps) => {
    const { memory: isMemoryFeatureEnabled, externalTools: isExternalToolsEnabled } = useLumoFlags();
    const showDesktopAppSettings = isExternalToolsEnabled && isDesktopEnvironment();
    const [activePanel, setActivePanel] = useState(() => {
        if (initialPanel === 'memory' && !isMemoryFeatureEnabled) {
            return 'account';
        }
        if (initialPanel === 'desktop' && !showDesktopAppSettings) {
            return 'account';
        }
        return initialPanel;
    });
    const isGuest = useIsGuest();
    const closeModal = modalProps.onClose;
    const SettingsItems = useMemo(
        () => buildSettingsItems(isMemoryFeatureEnabled, showDesktopAppSettings),
        [isMemoryFeatureEnabled, showDesktopAppSettings]
    );

    useNativeComposerVisibilityApi({ hideComposer: true });

    return (
        <ModalTwo size="xlarge" enableCloseWhenClickOutside className="lumo-settings-modal" {...modalProps}>
            {/* Keep the interactive settings body out of the dialog's accessible description. */}
            <ModalTwoContent id={undefined}>
                {/* Close button in top-right corner */}
                <Button
                    icon
                    shape="ghost"
                    size="small"
                    onClick={closeModal}
                    title={c('Action').t`Close`}
                    className="modal-close-button"
                >
                    <LumoIcon name="X" size={20} />
                </Button>

                <div className="modal-main-container">
                    {/*
                     * Single unified layout — sidebar (desktop) and tabs (mobile) are toggled with
                     * CSS, but the panel content is rendered exactly ONCE to avoid duplicate API
                     * calls from components that fetch data on mount.
                     */}
                    <div className="flex md:flex-row flex-column flex-nowrap flex-1">
                        {/* Sidebar — desktop only */}
                        <div className="sidebar-container hidden md:flex shrink-0 px-4 py-6">
                            <LumoSettingsSidebar
                                activePanel={activePanel}
                                onPanelChange={setActivePanel}
                                isGuest={isGuest}
                                items={SettingsItems}
                            />
                        </div>

                        <div className="content-container flex flex-column flex-nowrap flex-1 min-w-0">
                            {/* Mobile: settings title */}
                            <div className="mobile-section-header md:hidden">
                                <ModalContext.Consumer>
                                    {({ id }) => (
                                        <h1 id={id} className="m-0 lumo-title-large">
                                            {
                                                // translator: Heading of the app settings panel.
                                                c('collider_2025:Label').t`Settings`
                                            }
                                        </h1>
                                    )}
                                </ModalContext.Consumer>
                            </div>

                            {/* Desktop: top bar with active panel name */}
                            <div className="top-bar hidden md:flex items-center pt-5 pr-4 pb-4 pl-6">
                                <h2 className="m-0 lumo-title-medium">
                                    {SettingsItems.find((item) => item.id === activePanel)?.getText() || 'Settings'}
                                </h2>
                            </div>

                            {/* Mobile: tab navigation */}
                            <div className="md:hidden mobile-tabs-container">
                                <div className="mobile-tabs">
                                    {SettingsItems.map((item) => (
                                        <Button
                                            key={item.id}
                                            shape="ghost"
                                            className={clsx(
                                                'mobile-tab',
                                                activePanel === item.id && 'mobile-tab-active'
                                            )}
                                            onClick={() => setActivePanel(item.id)}
                                            disabled={isGuest && !item.guest}
                                            aria-pressed={activePanel === item.id}
                                        >
                                            <LumoIcon className="shrink-0" name={item.icon} size={16} />
                                            <span className="lumo-body-small">{item.getText()}</span>
                                        </Button>
                                    ))}
                                </div>
                            </div>

                            {/* Panel content — rendered exactly once */}
                            <div
                                className={clsx(
                                    'flex flex-column flex-1 gap-4 w-full min-w-0 md:px-7 md:py-4',
                                    activePanel === 'memory' ? 'overflow-hidden min-h-0' : 'overflow-y-auto'
                                )}
                                style={{ minHeight: 0 }}
                            >
                                {activePanel === 'account' &&
                                    (isGuest ? (
                                        <AccountSettingsPanelGuest />
                                    ) : (
                                        <AccountSettingsPanel onClose={closeModal} />
                                    ))}
                                {activePanel === 'personalization' && <PersonalizationPanel />}
                                {activePanel === 'memory' && isMemoryFeatureEnabled && (
                                    <MemoryPanel onClose={closeModal} />
                                )}
                                {activePanel === 'general' && !isGuest && (
                                    <GeneralSettingsPanelAuth onClose={closeModal} />
                                )}
                                {activePanel === 'desktop' && showDesktopAppSettings && (
                                    <DesktopSettingsPanel onClose={closeModal} />
                                )}
                                {activePanel === 'appearance' && <AppearanceSettingsPanel />}
                                {activePanel === 'about' && <AboutPanel />}
                            </div>
                        </div>
                    </div>
                </div>
            </ModalTwoContent>
        </ModalTwo>
    );
};

export default SettingsModal;
