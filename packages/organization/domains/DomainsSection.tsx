import type { MutableRefObject } from 'react';
import { useState } from 'react';

import { c, msgid } from 'ttag';

import { syncDomain } from '@proton/account/domains/actions';
import { useCustomDomains } from '@proton/account/domains/hooks';
import { useDomainsAddresses } from '@proton/account/domainsAddresses/hooks';
import { useEntitlementChecksForOrgAndUser } from '@proton/account/entitlementCatalog/hooks';
import { useOrganization } from '@proton/account/organization/hooks';
import { useUserPermissions } from '@proton/account/userPermissions/hooks';
import { Button } from '@proton/atoms/Button/Button';
import { Href } from '@proton/atoms/Href/Href';
import { Loader } from '@proton/atoms/Loader/Loader';
import DropdownActions from '@proton/components/components/dropdown/DropdownActions';
import useModalState from '@proton/components/components/modalTwo/useModalState';
import PermissionTooltip from '@proton/components/components/orgPermissions/PermissionTooltip';
import withPermissionGuard from '@proton/components/components/orgPermissions/withPermissionGuard';
import Table from '@proton/components/components/table/Table';
import TableBody from '@proton/components/components/table/TableBody';
import TableHeader from '@proton/components/components/table/TableHeader';
import TableRow from '@proton/components/components/table/TableRow';
import { SettingsCardSection } from '@proton/components/containers/account/SettingsCardSection';
import SettingsParagraph from '@proton/components/containers/account/SettingsParagraph';
import SettingsSectionWide from '@proton/components/containers/account/SettingsSectionWide';
import UpgradeBanner from '@proton/components/containers/account/UpgradeBanner';
import { getSettingsCardTableProps } from '@proton/components/containers/account/getSettingsCardTableProps';
import { SettingsLayoutVariant } from '@proton/components/containers/layout/interface';
import useCanClaimProtonSubdomain from '@proton/components/containers/organization/protonSubdomain/useCanClaimProtonSubdomain';
import useProtonSubdomainApex from '@proton/components/containers/organization/protonSubdomain/useProtonSubdomainApex';
import useLoading from '@proton/hooks/useLoading';
import { PLANS, PLAN_NAMES } from '@proton/payments/core/constants';
import { useDispatch } from '@proton/redux-shared-store/sharedProvider';
import {
    APP_UPSELL_REF_PATH,
    BRAND_NAME,
    DARK_WEB_MONITORING_NAME,
    MAIL_UPSELL_PATHS,
    ORGANIZATION_STATE,
    UPSELL_COMPONENT,
} from '@proton/shared/lib/constants';
import { getUpsellRef } from '@proton/shared/lib/helpers/ref';
import { getDomainsSupportURL } from '@proton/shared/lib/helpers/url';
import type { DomainAddress } from '@proton/shared/lib/interfaces/Address';
import type { Domain } from '@proton/shared/lib/interfaces/Domain';
import { useFlag } from '@proton/unleash/useFlag';
import isTruthy from '@proton/utils/isTruthy';

import useOrganizationModals from '../useOrganizationModals';
import CatchAllModal from './CatchAllModal';
import CreateProtonSubdomainModal from './CreateProtonSubdomainModal';
import DeleteDomainModal from './DeleteDomainModal';
import DisableDomainMailModal from './DisableDomainMailModal';
import DomainDarkWebMonitoringToggle from './DomainDarkWebMonitoringToggle';
import DomainModal from './DomainModal';
import DomainName from './DomainName';
import DomainStatus from './DomainStatus';

const GuardedAddDomainButton = withPermissionGuard('account.domain.create')(Button);
const GuardedDarkWebMonitoringToggle = withPermissionGuard('account.domain.update')(DomainDarkWebMonitoringToggle);

const getDomainsText = () =>
    c('Message')
        .t`Connect your custom domain to ${BRAND_NAME} to set up custom email addresses (e.g., you@yourcompany.com). Our wizard will guide you through the process.`;

const DomainsSectionText = () => {
    return (
        <SettingsParagraph large className="text-cut" learnMoreUrl={getDomainsSupportURL()}>
            {getDomainsText()}
        </SettingsParagraph>
    );
};

const DomainsCardDescription = () => (
    <>
        {getDomainsText()} <Href href={getDomainsSupportURL()}>{c('Link').t`Learn more`}</Href>
    </>
);

/**
 * The one line that tells an organization that it has a second option next to connecting a domain it owns, naming
 * the apex it would claim on. Its own component so that only organizations offered the feature pay for the apex
 * request. `inline` renders it inside the card layout's description, which is a paragraph.
 */
const ProtonSubdomainHelperText = ({ inline = false }: { inline?: boolean }) => {
    const { apex } = useProtonSubdomainApex();

    if (!apex) {
        return null;
    }

    // translator: ${apex} is the Proton subdomain apex, e.g. "onproton.me"
    const text = c('Message').t`Don't have a domain? Claim a subdomain on ${apex} (e.g., yourcompany.${apex}).`;

    return inline ? (
        <span className="block mt-2">{text}</span>
    ) : (
        <SettingsParagraph large className="text-cut">
            {text}
        </SettingsParagraph>
    );
};

interface VariantProps {
    /** The organization settings render the section without cards. */
    variant?: SettingsLayoutVariant;
}

const DomainsSectionInternal = ({ onceRef, variant }: { onceRef: MutableRefObject<boolean> } & VariantProps) => {
    const [customDomains, loadingCustomDomains] = useCustomDomains();
    const dispatch = useDispatch();
    const [domainsAddressesMap, loadingDomainsAddressesMap] = useDomainsAddresses(customDomains);
    const [organization, loadingOrganization] = useOrganization();
    const [loadingRefresh, withLoadingRefresh] = useLoading();
    const organizationModals = useOrganizationModals(onceRef);
    const [{ permissions }] = useUserPermissions();
    const canUpdateDomain = !!permissions?.['account.domain.update'];
    const canDeleteDomain = !!permissions?.['account.domain.delete'];
    const canManageDomain = canUpdateDomain || canDeleteDomain;

    const [tmpDomainProps, setTmpDomainProps] = useState<{ domain: Domain; domainAddresses: DomainAddress[] } | null>(
        null
    );
    const [newDomainModalProps, setNewDomainModalOpen, renderNewDomain] = useModalState();
    const [editDomainModalProps, setEditDomainModalOpen, renderEditDomain] = useModalState();
    const [deleteDomainModalProps, setDeleteDomainModalOpen, renderDeleteDomain] = useModalState();
    const [catchAllDomainModalProps, setCatchAllDomainModalOpen, renderCatchAllDomain] = useModalState();
    const [disableMailModalProps, setDisableMailModalOpen, renderDisableMail] = useModalState();
    const [protonSubdomainModalProps, setProtonSubdomainModalOpen, renderProtonSubdomain] = useModalState();
    const protonSubdomain = useCanClaimProtonSubdomain();

    const allModelsArePresent = customDomains && domainsAddressesMap && organization;

    const loading = !allModelsArePresent && (loadingCustomDomains || loadingDomainsAddressesMap || loadingOrganization);

    const UsedDomains = organization?.UsedDomains || 0;
    const MaxDomains = organization?.MaxDomains || 0;
    const hasReachedDomainsLimit = UsedDomains === MaxDomains;
    const isOrgActive = organization?.State === ORGANIZATION_STATE.ACTIVE;

    const handleRefresh = async () => {
        // Fetch all domains individually to trigger a DNS refresh CP-8499
        await Promise.all(
            (customDomains || []).map((domain) => {
                return dispatch(syncDomain(domain));
            })
        );
    };

    const reviewText = c('Action').t`Review`;
    const setCatchAllText = c('Action').t`Set catch-all`;
    const disableMailText = c('Action').t`Use for SSO only`;
    const deleteText = c('Action').t`Delete`;

    const isB2bDarkWebMonitoringEnable = useFlag('B2BDarkWebMonitoring');
    const cardTable = variant === SettingsLayoutVariant.Card ? getSettingsCardTableProps() : undefined;
    const headerCells = [
        c('Header for addresses table').t`Domain`,
        c('Header for addresses table').t`Status`,
        isB2bDarkWebMonitoringEnable && DARK_WEB_MONITORING_NAME,
        c('Header for addresses table').t`Actions`,
    ].filter(isTruthy);

    const modals = (
        <>
            {organizationModals.modals}
            {renderNewDomain && <DomainModal {...newDomainModalProps} />}
            {renderProtonSubdomain && <CreateProtonSubdomainModal {...protonSubdomainModalProps} />}
            {renderEditDomain && tmpDomainProps && (
                <DomainModal
                    domain={tmpDomainProps.domain}
                    domainAddresses={tmpDomainProps.domainAddresses}
                    {...editDomainModalProps}
                />
            )}
            {renderDeleteDomain && tmpDomainProps && (
                <DeleteDomainModal domain={tmpDomainProps.domain} {...deleteDomainModalProps} />
            )}
            {renderCatchAllDomain && tmpDomainProps && (
                <CatchAllModal
                    domain={tmpDomainProps.domain}
                    domainAddresses={tmpDomainProps.domainAddresses}
                    {...catchAllDomainModalProps}
                />
            )}
            {renderDisableMail && tmpDomainProps && (
                <DisableDomainMailModal domain={tmpDomainProps.domain} {...disableMailModalProps} />
            )}
        </>
    );

    const domainsTable = !!customDomains?.length && domainsAddressesMap && (
        <Table hasActions responsive="cards" {...cardTable}>
            <TableHeader cells={headerCells} />
            <TableBody loading={loading} colSpan={headerCells.length}>
                {customDomains.map((domain) => {
                    const domainAddresses = domainsAddressesMap[domain.ID] || [];
                    return (
                        <TableRow
                            key={domain.ID}
                            data-testid="domain-row"
                            labels={[
                                c('Header for addresses table').t`Domain`,
                                c('Header for addresses table').t`Status`,
                                isB2bDarkWebMonitoringEnable && DARK_WEB_MONITORING_NAME,
                                '',
                            ].filter(isTruthy)}
                            cells={[
                                <DomainName domain={domain} />,
                                <DomainStatus domain={domain} domainAddresses={domainAddresses} />,
                                isB2bDarkWebMonitoringEnable && (
                                    <GuardedDarkWebMonitoringToggle domain={domain} disabled={!isOrgActive} />
                                ),
                                <PermissionTooltip hasPermission={canManageDomain}>
                                    <DropdownActions
                                        size="small"
                                        disabled={!canManageDomain}
                                        list={[
                                            isOrgActive &&
                                                ({
                                                    text: reviewText,
                                                    'aria-label': `${reviewText} ${domain.DomainName}`,
                                                    disabled: !canUpdateDomain,
                                                    onClick: () => {
                                                        setTmpDomainProps({ domain, domainAddresses });
                                                        setEditDomainModalOpen(true);
                                                    },
                                                    key: 'review',
                                                } as const),
                                            isOrgActive &&
                                                Array.isArray(domainAddresses) &&
                                                domainAddresses.length &&
                                                ({
                                                    text: setCatchAllText,
                                                    'aria-label': `${setCatchAllText} (${domain.DomainName})`,
                                                    disabled: !canUpdateDomain,
                                                    onClick: () => {
                                                        setTmpDomainProps({ domain, domainAddresses });
                                                        setCatchAllDomainModalOpen(true);
                                                    },
                                                    key: 'catch-all',
                                                } as const),
                                            isOrgActive &&
                                                domain.Flags['sso-intent'] &&
                                                domain.Flags['mail-intent'] &&
                                                ({
                                                    text: disableMailText,
                                                    'aria-label': `${disableMailText} (${domain.DomainName})`,
                                                    disabled: !canUpdateDomain,
                                                    onClick: () => {
                                                        setTmpDomainProps({ domain, domainAddresses });
                                                        setDisableMailModalOpen(true);
                                                    },
                                                    key: 'disable-mail',
                                                } as const),
                                            {
                                                text: deleteText,
                                                'aria-label': `${deleteText} ${domain.DomainName}`,
                                                actionType: 'delete',
                                                disabled: !canDeleteDomain,
                                                onClick: () => {
                                                    setTmpDomainProps({ domain, domainAddresses });
                                                    setDeleteDomainModalOpen(true);
                                                },
                                                key: 'delete',
                                            } as const,
                                        ].filter(isTruthy)}
                                    />
                                </PermissionTooltip>,
                            ].filter(isTruthy)}
                        />
                    );
                })}
            </TableBody>
        </Table>
    );

    const usedDomainsText = isOrgActive && (
        <>
            {UsedDomains} / {MaxDomains} {c('Info').ngettext(msgid`domain used`, `domains used`, MaxDomains)}
        </>
    );

    if (variant === SettingsLayoutVariant.Card) {
        return (
            <>
                {modals}
                <SettingsCardSection
                    flush={!loading && !!domainsTable}
                    description={
                        <>
                            <DomainsCardDescription />
                            {protonSubdomain.isAvailable && <ProtonSubdomainHelperText inline />}
                        </>
                    }
                    notice={organizationModals.info}
                    actions={
                        <>
                            <GuardedAddDomainButton
                                color="norm"
                                onClick={() => setNewDomainModalOpen(true)}
                                disabled={hasReachedDomainsLimit || !isOrgActive}
                            >
                                {c('Action').t`Add domain`}
                            </GuardedAddDomainButton>
                            {protonSubdomain.isAvailable && (
                                <GuardedAddDomainButton
                                    onClick={() => setProtonSubdomainModalOpen(true)}
                                    disabled={!protonSubdomain.canClaim || !isOrgActive}
                                >
                                    {c('Action').t`Use a ${BRAND_NAME} subdomain`}
                                </GuardedAddDomainButton>
                            )}
                            <Button
                                loading={loadingRefresh || loadingDomainsAddressesMap}
                                onClick={() => withLoadingRefresh(handleRefresh())}
                                disabled={!isOrgActive}
                            >{c('Action').t`Refresh status`}</Button>
                            {usedDomainsText && <span className="color-weak">{usedDomainsText}</span>}
                        </>
                    }
                >
                    {loading ? <Loader /> : domainsTable || undefined}
                </SettingsCardSection>
            </>
        );
    }

    return (
        <SettingsSectionWide>
            {modals}
            {loading ? (
                <Loader />
            ) : (
                <>
                    {organizationModals.info}
                    <DomainsSectionText />
                    {protonSubdomain.isAvailable && <ProtonSubdomainHelperText />}

                    <div className="mb-4">
                        <GuardedAddDomainButton
                            color="norm"
                            onClick={() => setNewDomainModalOpen(true)}
                            className="mr-4 mb-2"
                            disabled={hasReachedDomainsLimit || !isOrgActive}
                        >
                            {c('Action').t`Add domain`}
                        </GuardedAddDomainButton>
                        {protonSubdomain.isAvailable && (
                            <GuardedAddDomainButton
                                className="mr-4 mb-2"
                                onClick={() => setProtonSubdomainModalOpen(true)}
                                disabled={!protonSubdomain.canClaim || !isOrgActive}
                            >
                                {c('Action').t`Use a ${BRAND_NAME} subdomain`}
                            </GuardedAddDomainButton>
                        )}
                        <Button
                            className="mb-2"
                            loading={loadingRefresh || loadingDomainsAddressesMap}
                            onClick={() => withLoadingRefresh(handleRefresh())}
                            disabled={!isOrgActive}
                        >{c('Action').t`Refresh status`}</Button>
                    </div>
                    {domainsTable}
                    {usedDomainsText && <div className="mb-4 color-weak">{usedDomainsText}</div>}
                </>
            )}
        </SettingsSectionWide>
    );
};

const DomainsSectionUpgrade = ({ variant }: VariantProps) => {
    const plus = PLAN_NAMES[PLANS.MAIL];
    const bundle = PLAN_NAMES[PLANS.BUNDLE];

    const upsellRef = getUpsellRef({
        app: APP_UPSELL_REF_PATH.MAIL_UPSELL_REF_PATH,
        component: UPSELL_COMPONENT.BANNER,
        feature: MAIL_UPSELL_PATHS.DOMAIN_NAMES,
        isSettings: true,
    });

    const banner = (
        <UpgradeBanner upsellPath={upsellRef} promotion={variant === SettingsLayoutVariant.Card}>
            {c('new_plans: upgrade').t`Included with ${plus}, ${bundle}, and ${BRAND_NAME} for Business.`}
        </UpgradeBanner>
    );

    if (variant === SettingsLayoutVariant.Card) {
        return <SettingsCardSection description={<DomainsCardDescription />} notice={banner} />;
    }

    return (
        <SettingsSectionWide>
            <DomainsSectionText />
            {banner}
        </SettingsSectionWide>
    );
};

/**
 * Whether the section shows the upgrade banner instead of the domains: no access to custom
 * domains and no existing domain. `undefined` while it loads.
 */
export const useShowDomainsUpsell = () => {
    const [customDomains] = useCustomDomains();
    const [entitlements, loadingEntitlements] = useEntitlementChecksForOrgAndUser();
    const [{ permissions }] = useUserPermissions();

    if (permissions === null || loadingEntitlements) {
        return undefined;
    }

    const hasPermission = !!permissions?.['account.domain.read'] && entitlements.hasCustomDomainAddresses;
    return !hasPermission && !customDomains?.length;
};

const DomainsSection = ({
    onceRef,
    variant = SettingsLayoutVariant.Default,
}: { onceRef: MutableRefObject<boolean> } & VariantProps) => {
    const showUpsell = useShowDomainsUpsell();

    if (showUpsell === undefined) {
        if (variant === SettingsLayoutVariant.Card) {
            return <Loader />;
        }
        return (
            <SettingsSectionWide>
                <Loader />
            </SettingsSectionWide>
        );
    }

    return showUpsell ? (
        <DomainsSectionUpgrade variant={variant} />
    ) : (
        <DomainsSectionInternal onceRef={onceRef} variant={variant} />
    );
};

export default DomainsSection;
