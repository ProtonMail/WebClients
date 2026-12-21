import { useMemo } from 'react';

import { useGetSubscriptionForApp } from '@proton/account/allSubscriptions/hooks';
import { useGetUser } from '@proton/account/user/hooks';
import { useGetUserSettings } from '@proton/account/userSettings/hooks';
import { useApi } from '@proton/app-context/useApi';
import { baseUseStore } from '@proton/react-redux-store/ProtonStoreContext';
import {
    TelemetryCategoriesOnboardingEvents,
    type TelemetryEvents,
    TelemetryMeasurementGroups,
} from '@proton/shared/lib/api/telemetry';
import { APPS, type CategoryLabelID } from '@proton/shared/lib/constants';
import { sendTelemetryReportWithBaseDimensions } from '@proton/shared/lib/helpers/metrics';
import { SentryMailInitiatives, traceInitiativeError } from '@proton/shared/lib/helpers/sentry';
import type { SimpleMap } from '@proton/shared/lib/interfaces/utils';
import { VIEW_MODE } from '@proton/shared/lib/mail/mailSettings';

import type { CategoriesViewState } from '../../store/categoriesView/categoriesViewSelector';
import { selectCategoryUnreadCount } from '../../store/categoriesView/categoriesViewSelector';
import { useGetMailSettings } from '../../store/mailSettings/hooks';

type RecategorizeSource = 'drag_and_drop' | 'context_menu' | 'move_to_folder';
type CategoriesClickSource = 'tab' | 'commander' | 'shortcuts';

export const useCategoriesTelemetry = () => {
    const api = useApi();
    const getUser = useGetUser();
    const getSubscriptionForApp = useGetSubscriptionForApp();
    const getUserSettings = useGetUserSettings();
    const getMailSettings = useGetMailSettings();

    const store = baseUseStore<CategoriesViewState>();

    return useMemo(() => {
        const sendReport = async (
            event: TelemetryEvents,
            dimensions?: Record<string, string>,
            values?: SimpleMap<number>
        ) => {
            const [user, subscriptions, userSettings] = await Promise.all([
                getUser(),
                getSubscriptionForApp(APPS.PROTONMAIL),
                getUserSettings(),
            ]).catch((e) => {
                traceInitiativeError(SentryMailInitiatives.CATEGORIES_VIEW, e);
                return [];
            });

            if (!user || !subscriptions || !userSettings) {
                return;
            }

            void sendTelemetryReportWithBaseDimensions({
                api,
                user,
                appSubscription: subscriptions.subscriptionForApp,
                allSubscriptions: subscriptions.allSubscriptions,
                userSettings,
                measurementGroup: TelemetryMeasurementGroups.categoriesView,
                event,
                values,
                dimensions,
                delay: true,
            });
        };

        const sendEventOnboardingAccept = () => {
            void sendReport(TelemetryCategoriesOnboardingEvents.onboarding_reply, {
                reply: 'accept',
            });
        };

        const sendEventOnboardingDismiss = () => {
            void sendReport(TelemetryCategoriesOnboardingEvents.onboarding_reply, {
                reply: 'dismiss',
            });
        };

        /**
         * `isCategoryUnseen` tells whether the category was showing the unseen badge
         * at the time of the navigation. Only the tabs display that badge, so callers that
         * navigate from elsewhere (commander, shortcuts) omit it and we report 'n/a'.
         */
        const sendReportCategoriesNav = async (
            navSource: CategoriesClickSource,
            categoryId: CategoryLabelID,
            isCategoryUnseen?: boolean
        ) => {
            const { count } = selectCategoryUnreadCount(store.getState(), categoryId);
            let mailSettings;
            try {
                mailSettings = await getMailSettings();
            } catch (e) {
                traceInitiativeError(SentryMailInitiatives.CATEGORIES_VIEW, e);
                return;
            }

            const isUnseen = isCategoryUnseen === undefined ? 'n/a' : String(isCategoryUnseen);

            void sendReport(
                TelemetryCategoriesOnboardingEvents.category_nav,
                {
                    navSource,
                    categoryId,
                    viewMode: mailSettings.ViewMode === VIEW_MODE.GROUP ? 'conversations' : 'messages',
                    isUnseen,
                },
                { unreadCount: count }
            );
        };

        const sendReportChangeCategorySettings = (newValue: boolean) => {
            void sendReport(TelemetryCategoriesOnboardingEvents.settings_toggle_category_view, {
                newValue: newValue ? 'true' : 'false',
            });
        };

        const sendReportToggleCategory = (categoryId: string, newValue: boolean) => {
            void sendReport(TelemetryCategoriesOnboardingEvents.settings_toggle_category, {
                categoryId,
                newValue: newValue ? 'true' : 'false',
            });
        };

        const sendReportToggleNotification = (categoryId: string, newValue: boolean) => {
            void sendReport(TelemetryCategoriesOnboardingEvents.settings_toggle_notification, {
                categoryId,
                newValue: newValue ? 'true' : 'false',
            });
        };

        const sendReportRecategorizeEmail = (
            recategorizeSource: RecategorizeSource,
            sourceLabelId: CategoryLabelID,
            destinationLabelId: string,
            elementsNumber: number
        ) => {
            void sendReport(TelemetryCategoriesOnboardingEvents.recategorize_email, {
                recategorizeSource,
                sourceLabelId,
                destinationLabelId,
                elementsNumber: elementsNumber.toString(),
            });
        };

        const sendReportUnreadCount = (readPercentage: number, hasCategoryView: boolean) => {
            void sendReport(
                TelemetryCategoriesOnboardingEvents.report_unread_count,
                { hasCategoryView: hasCategoryView ? 'true' : 'false' },
                { readPercentage }
            );
        };

        return {
            sendEventOnboardingAccept,
            sendEventOnboardingDismiss,
            sendReportRecategorizeEmail,
            sendReportToggleCategory,
            sendReportToggleNotification,
            sendReportChangeCategorySettings,
            sendReportCategoriesNav,
            sendReportUnreadCount,
        };
    }, []);
};
