import { c } from 'ttag';

import { useEntitlementChecksForOrgAndUser } from '@proton/account/entitlementCatalog/hooks';
import { Loader } from '@proton/atoms/Loader/Loader';
import MailLogo from '@proton/components/components/logo/MailLogo';
import {
    type DashboardMoreInfoSection,
    DashboardMoreInfoSectionTag,
    DashboardMoreInfoSections,
} from '@proton/components/containers/account/dashboard/shared/DashboardMoreInfoSection/DashboardMoreInfoSection';
import getBoldFormattedText from '@proton/components/helpers/getBoldFormattedText';
import { PLANS, PLAN_NAMES } from '@proton/payments/core/constants';
import { EntitlementName } from '@proton/payments/core/entitlements/entitlement-names';
import { APPS, MAIL_APP_NAME } from '@proton/shared/lib/constants';
import { getBlogURL } from '@proton/shared/lib/helpers/url';

import businessCommunication from './illustrations/business-communication.svg';
import filters from './illustrations/filters.svg';
import manageInbox from './illustrations/manage-inbox.svg';
import manageSubscription from './illustrations/manage-subscriptions.svg';

export const MailGetMoreSection = () => {
    const [entitlements, loadingEntitlements] = useEntitlementChecksForOrgAndUser();

    if (loadingEntitlements) {
        return <Loader />;
    }

    const hasInboxFeatures = entitlements.hasEntitlement(EntitlementName.FlagsInbox);
    const mailPlusPlanName = PLAN_NAMES[PLANS.MAIL];
    const sections: DashboardMoreInfoSection[] = [
        {
            id: 'see-manage-email-subscriptions',
            title: () => c('Blog').t`See and manage all your email subscriptions`,
            description: () => getBoldFormattedText(c('Blog').t`Try out **Newsletters view** to declutter your inbox.`),
            image: manageSubscription,
            link: 'https://mail.proton.me/views/newsletters',
            cardAction: 'internal_nav',
        },
        {
            id: 'easily-manage-inbox',
            title: () =>
                hasInboxFeatures
                    ? c('Blog').t`Easily manage your inbox`
                    : c('Blog').t`Easily manage your inbox with ${mailPlusPlanName}`,
            tag: (
                <DashboardMoreInfoSectionTag
                    key="watch-shows-label"
                    prefix={<MailLogo variant="glyph-only" size={5} />}
                    text={mailPlusPlanName}
                />
            ),
            description: () =>
                hasInboxFeatures
                    ? getBoldFormattedText(
                          c('Blog')
                              .t`**Auto-delete**, **snooze**, and **email scheduling** are included in your subscription.`
                      )
                    : c('Blog')
                          .t`Discover our tips for effectively managing your inbox so you can stay productive and focused.`,
            image: manageInbox,
            link: getBlogURL('/email-management'),
            cardAction: 'external_link',
        },
        {
            id: 'protect-business-communications',
            title: () => c('Blog').t`Protect your business communications`,
            tag: (
                <DashboardMoreInfoSectionTag
                    key="sensitive-data-label"
                    prefix={<MailLogo variant="glyph-only" size={5} />}
                    text={PLAN_NAMES[PLANS.MAIL_BUSINESS]}
                />
            ),
            description: () =>
                c('Blog')
                    .t`Working with sensitive data? Use ${MAIL_APP_NAME} to protect your communications and build trust with clients.`,
            image: businessCommunication,
            link: 'https://proton.me/business/mail',
            cardAction: 'external_link',
        },
        {
            id: 'clean-inbox-with-filters',
            title: () => c('Blog').t`Get a clean inbox with filters`,
            tag: <DashboardMoreInfoSectionTag key="advanced-label" text={c('Label').t`Advanced`} />,
            description: () => c('Blog').t`Automate recurring actions to sort and organize incoming emails.`,
            image: filters,
            link: 'https://proton.me/support/email-inbox-filters',
            cardAction: 'external_link',
        },
    ];

    return <DashboardMoreInfoSections sections={sections} app={APPS.PROTONMAIL} />;
};
