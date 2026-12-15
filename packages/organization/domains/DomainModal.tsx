import type { FormEvent } from 'react';
import { useEffect, useMemo, useState } from 'react';

import { c } from 'ttag';

import { createDomain, syncDomain } from '@proton/account/domains/actions';
import { useCustomDomains } from '@proton/account/domains/hooks';
import { useEntitlementChecksForOrgAndUser } from '@proton/account/entitlementCatalog/hooks';
import { getOlesProviderFromMxHosts } from '@proton/activation/src/oles/providers';
import { useNotifications } from '@proton/app-context/useNotifications';
import { Button } from '@proton/atoms/Button/Button';
import { Tooltip } from '@proton/atoms/Tooltip/Tooltip';
import { ButtonGroup } from '@proton/components/components/button/ButtonGroup';
import Form from '@proton/components/components/form/Form';
import RoundedIcon from '@proton/components/components/icon/RoundedIcon';
import type { ModalProps } from '@proton/components/components/modalTwo/Modal';
import ModalTwo from '@proton/components/components/modalTwo/Modal';
import ModalTwoContent from '@proton/components/components/modalTwo/ModalContent';
import ModalTwoFooter from '@proton/components/components/modalTwo/ModalFooter';
import ModalTwoHeader from '@proton/components/components/modalTwo/ModalHeader';
import useFormErrors from '@proton/components/components/v2/useFormErrors';
import useErrorHandler from '@proton/components/hooks/useErrorHandler';
import useStep from '@proton/components/hooks/useStep';
import useLoading from '@proton/hooks/useLoading';
import { IcCheckmark } from '@proton/icons/icons/IcCheckmark';
import { IcCross } from '@proton/icons/icons/IcCross';
import { IcExclamationCircleFilled } from '@proton/icons/icons/IcExclamationCircleFilled';
import { useDispatch } from '@proton/redux-shared-store/sharedProvider';
import { getDomainDnsRecords } from '@proton/shared/lib/domains/dnsRecords';
import type { DomainStepModel } from '@proton/shared/lib/domains/domainStepModel';
import { getDomainStepModel, getZoneManagerFromProviderKey } from '@proton/shared/lib/domains/domainStepModel';
import type { DomainAddress } from '@proton/shared/lib/interfaces/Address';
import type { Domain } from '@proton/shared/lib/interfaces/Domain';
import {
    DKIM_STATE,
    DMARC_STATE,
    DOMAIN_STATE,
    DOMAIN_TYPE,
    MX_STATE,
    SPF_STATE,
    VERIFY_STATE,
} from '@proton/shared/lib/interfaces/Domain';
import clsx from '@proton/utils/clsx';

import AddressesSection from './AddressesSection';
import DKIMSection from './DKIMSection';
import DMARCSection from './DMARCSection';
import DnsSettingsLink from './DnsSettingsLink';
import DomainHelp from './DomainHelp';
import DomainSection from './DomainSection';
import MXSection from './MXSection';
import SPFSection from './SPFSection';
import VerifySection from './VerifySection';
import type { DomainProvider } from './domainProvider';
import { UnlistedDomainProvider, getProviderZoneManager } from './domainProvider';
import { useDomainLookup } from './useDomainLookup';

import './DomainModal.scss';

const STEPS = {
    DOMAIN: 0,
    VERIFY: 1,
    ADDRESSES: 2,
    MX: 3,
    SPF: 4,
    DKIM: 5,
    DMARC: 6,
};

const DNS_RECORD_STEPS = [STEPS.VERIFY, STEPS.MX, STEPS.SPF, STEPS.DKIM, STEPS.DMARC];

const ALL_STEPS = [STEPS.DOMAIN, STEPS.VERIFY, STEPS.ADDRESSES, STEPS.MX, STEPS.SPF, STEPS.DKIM, STEPS.DMARC];

/**
 * A Proton subdomain is created verified, and its DNS is managed by Proton, so the ownership and record steps have
 * nothing to show and nothing to act on.
 */
const PROTON_SUBDOMAIN_STEPS = [STEPS.DOMAIN, STEPS.ADDRESSES];

const getSteps = (domain?: Domain) => (domain?.Type === DOMAIN_TYPE.PROTON_SUB ? PROTON_SUBDOMAIN_STEPS : ALL_STEPS);

export const verifyDomain = (domain?: Domain) => {
    if (domain?.VerifyState === VERIFY_STATE.VERIFY_STATE_DEFAULT) {
        return c('Error').t`Verification did not succeed, please try again in an hour.`;
    }

    if (domain?.VerifyState === VERIFY_STATE.VERIFY_STATE_EXIST) {
        return c('Error')
            .t`Wrong verification code. Please make sure you copied the verification code correctly and try again. It can take up to 24 hours for changes to take effect.`;
    }
};

const renderDKIMIcon = (dkimState: Domain['DKIM']['State']) => {
    const { DKIM_STATE_ERROR, DKIM_STATE_GOOD, DKIM_STATE_WARNING } = DKIM_STATE;

    switch (dkimState) {
        case DKIM_STATE_ERROR: {
            return (
                <Tooltip
                    title={c('Tooltip')
                        .t`We stopped DKIM signing due to problems with your DNS configuration. Please follow the instructions below to resume signing.`}
                >
                    <RoundedIcon className="mr-1 md:mr-2 p-1 md:p-0" key="dkim-icon" type="error" icon={IcCross} />
                </Tooltip>
            );
        }

        case DKIM_STATE_GOOD: {
            return (
                <Tooltip title={c('Tooltip').t`Your DKIM signing is working.`}>
                    <RoundedIcon
                        className="mr-1 md:mr-2 p-1 md:p-0"
                        key="dkim-icon"
                        type="success"
                        icon={IcCheckmark}
                    />
                </Tooltip>
            );
        }

        case DKIM_STATE_WARNING: {
            return (
                <Tooltip
                    title={c('Tooltip')
                        .t`We detected a problem with your DNS configuration. Please make sure your records match the instructions below. If the problem persists, we will have to switch DKIM signing off.`}
                >
                    <IcExclamationCircleFilled size={3.5} className="mr-1 md:mr-2 p-1 md:p-0 color-warning" />
                </Tooltip>
            );
        }

        default: {
            return null;
        }
    }
};

interface BreadcrumbsOptions {
    domain?: Domain;
    domainStepModel: DomainStepModel;
    domainAddresses: DomainAddress[];
    steps: number[];
}

const getBreadcrumbs = ({ domain, domainStepModel, domainAddresses, steps }: BreadcrumbsOptions) => {
    const domainState = domain?.State || DOMAIN_STATE.DOMAIN_STATE_DEFAULT;
    const verifyState = domainStepModel.verify.state;
    const mxState = domainStepModel.mx.state;
    const spfState = domainStepModel.spf.state;
    const dmarcState = domainStepModel.dmarc.state;
    const dkimState = domainStepModel.dkim.state;

    const dkimIcon = renderDKIMIcon(dkimState);
    const verified = verifyState === VERIFY_STATE.VERIFY_STATE_GOOD;

    return [
        {
            step: STEPS.DOMAIN,
            label: c('Label in domain modal').t`Domain`,
            disabled: false,
            icon:
                domainState === DOMAIN_STATE.DOMAIN_STATE_DEFAULT ? null : (
                    <RoundedIcon
                        className="mr-1 md:mr-2 p-1 md:p-0"
                        key="domain-icon"
                        type={domainState === DOMAIN_STATE.DOMAIN_STATE_VERIFIED ? 'success' : 'error'}
                        icon={domainState === DOMAIN_STATE.DOMAIN_STATE_VERIFIED ? IcCheckmark : IcCross}
                    />
                ),
        },
        {
            step: STEPS.VERIFY,
            label: c('Label in domain modal').t`Verify`,
            disabled: !domain,
            icon:
                verifyState === VERIFY_STATE.VERIFY_STATE_DEFAULT ? null : (
                    <RoundedIcon
                        className="mr-1 md:mr-2 p-1 md:p-0"
                        key="verify-icon"
                        type={verifyState === VERIFY_STATE.VERIFY_STATE_GOOD ? 'success' : 'error'}
                        icon={verifyState === VERIFY_STATE.VERIFY_STATE_GOOD ? IcCheckmark : IcCross}
                    />
                ),
        },
        {
            step: STEPS.ADDRESSES,
            label: c('Label in domain modal').t`Addresses`,
            disabled: !verified,
            icon: !domainAddresses?.length ? null : (
                <RoundedIcon
                    className="mr-1 md:mr-2 p-1 md:p-0"
                    key="addresses-icon"
                    type="success"
                    icon={IcCheckmark}
                />
            ),
        },
        {
            step: STEPS.MX,
            label: 'MX',
            disabled: !verified,
            icon:
                mxState === MX_STATE.MX_STATE_DEFAULT ? null : (
                    <RoundedIcon
                        className="mr-1 md:mr-2 p-1 md:p-0"
                        key="mx-icon"
                        type={mxState === MX_STATE.MX_STATE_GOOD ? 'success' : 'error'}
                        icon={mxState === MX_STATE.MX_STATE_GOOD ? IcCheckmark : IcCross}
                    />
                ),
        },
        {
            step: STEPS.SPF,
            label: 'SPF',
            disabled: !verified,
            icon:
                spfState === SPF_STATE.SPF_STATE_DEFAULT ? null : (
                    <RoundedIcon
                        className="mr-1 md:mr-2 p-1 md:p-0"
                        key="spf-icon"
                        type={spfState === SPF_STATE.SPF_STATE_GOOD ? 'success' : 'error'}
                        icon={spfState === SPF_STATE.SPF_STATE_GOOD ? IcCheckmark : IcCross}
                    />
                ),
        },
        {
            step: STEPS.DKIM,
            label: 'DKIM',
            disabled: !verified,
            icon: dkimState === DKIM_STATE.DKIM_STATE_DEFAULT ? null : dkimIcon,
        },
        {
            step: STEPS.DMARC,
            label: 'DMARC',
            disabled: !verified,
            icon:
                dmarcState === DMARC_STATE.DMARC_STATE_DEFAULT ? null : (
                    <RoundedIcon
                        className="mr-1 md:mr-2 p-1 md:p-0"
                        key="dmarc-icon"
                        type={dmarcState === DMARC_STATE.DMARC_STATE_GOOD ? 'success' : 'error'}
                        icon={dmarcState === DMARC_STATE.DMARC_STATE_GOOD ? IcCheckmark : IcCross}
                    />
                ),
        },
    ].filter((breadcrumb) => steps.includes(breadcrumb.step));
};

interface Props extends ModalProps {
    domain?: Domain;
    domainAddresses?: DomainAddress[];
}

const DomainModal = ({ domain, domainAddresses = [], ...rest }: Props) => {
    const [customDomains, loadingCustomDomains] = useCustomDomains();
    const [domainModel, setDomain] = useState<Domain | undefined>(domain);
    const { lookup, refreshLookup, isLookupEnabled, isLookupPending } = useDomainLookup(domainModel?.ID);
    const domainStepModel = useMemo(() => getDomainStepModel(domainModel, lookup), [domainModel, lookup]);
    const [chosenProvider, setChosenProvider] = useState<DomainProvider>();
    const detectedZoneManager = lookup?.ZoneManager ? getZoneManagerFromProviderKey(lookup.ZoneManager.Key) : undefined;
    const zoneManager = chosenProvider ? getProviderZoneManager(chosenProvider) : detectedZoneManager;
    const dnsRecords = useMemo(() => {
        return getDomainDnsRecords(domainModel ?? {}, { zoneManager });
    }, [domainModel, zoneManager]);
    const dnsSettingsLink =
        zoneManager && domainModel ? (
            <DnsSettingsLink zoneManager={zoneManager} domainName={domainModel.DomainName} />
        ) : null;
    const [entitlements] = useEntitlementChecksForOrgAndUser();
    const olesProvider = entitlements.hasB2BOnboarding ? getOlesProviderFromMxHosts(lookup?.Mx ?? []) : undefined;
    const dispatch = useDispatch();

    const { createNotification } = useNotifications();
    const handleError = useErrorHandler();
    const [loading, withLoading] = useLoading();
    const [domainName, updateDomainName] = useState(domainModel?.DomainName || '');
    const { step, goTo } = useStep();
    const steps = getSteps(domainModel);
    const isLastStep = steps[steps.length - 1] === step;
    const next = () => goTo(steps[Math.min(steps.indexOf(step) + 1, steps.length - 1)]);
    const { validator, onFormSubmit } = useFormErrors();

    const handleClose = async () => {
        rest.onClose?.();
    };

    const { section, onSubmit, submit } = (() => {
        if (step === STEPS.DOMAIN || !domainModel) {
            const handleSubmit = async () => {
                if (!domainModel?.ID) {
                    const domain = await dispatch(createDomain({ name: domainName }));
                    setDomain(domain);
                    if (isLookupEnabled) {
                        return;
                    }
                }
                return next();
            };

            return {
                section: (
                    <DomainSection
                        validator={validator}
                        domain={domainModel}
                        domainName={domainName}
                        onValue={updateDomainName}
                        isLookupEnabled={isLookupEnabled}
                        isLookupPending={isLookupPending}
                        provider={chosenProvider ?? detectedZoneManager ?? UnlistedDomainProvider.UNKNOWN}
                        onProviderChange={setChosenProvider}
                        olesProvider={olesProvider}
                    />
                ),
                submit: undefined,
                onSubmit: (event: FormEvent<HTMLFormElement>) => {
                    if (!onFormSubmit(event.currentTarget)) {
                        return;
                    }
                    void withLoading(handleSubmit().catch(handleError));
                },
            };
        }

        if (step === STEPS.VERIFY && domainModel) {
            const handleSubmit = async () => {
                if (domainModel.VerifyState === VERIFY_STATE.VERIFY_STATE_GOOD) {
                    return next();
                }
                if (!domainModel.ID) {
                    throw new Error('Missing domain id');
                }

                const Domain = await dispatch(syncDomain(domainModel));
                refreshLookup();

                const error = verifyDomain(Domain);
                if (error) {
                    return createNotification({ text: error, type: 'error' });
                }

                setDomain(Domain);
                createNotification({ text: c('Success').t`Domain verified` });
                next();
            };

            return {
                section: (
                    <VerifySection domain={domainModel} record={dnsRecords.verify} dnsSettingsLink={dnsSettingsLink} />
                ),
                submit: undefined,
                onSubmit: () => withLoading(handleSubmit().catch(handleError)),
            };
        }

        if (step === STEPS.ADDRESSES) {
            return {
                section: <AddressesSection onClose={handleClose} />,
                submit: isLastStep ? c('Action').t`Done` : undefined,
                onSubmit: isLastStep ? rest.onClose : next,
            };
        }

        if (step === STEPS.MX) {
            return {
                section: <MXSection records={dnsRecords.mx} dnsSettingsLink={dnsSettingsLink} />,
                submit: undefined,
                onSubmit: next,
            };
        }

        if (step === STEPS.SPF) {
            return {
                section: <SPFSection record={dnsRecords.spf} dnsSettingsLink={dnsSettingsLink} />,
                submit: undefined,
                onSubmit: next,
            };
        }

        if (step === STEPS.DKIM && domainModel) {
            return {
                section: (
                    <DKIMSection
                        domain={domainModel}
                        records={dnsRecords.dkim}
                        dnsSettingsLink={dnsSettingsLink}
                        zoneManager={zoneManager}
                    />
                ),
                submit: undefined,
                onSubmit: next,
            };
        }

        if (step === STEPS.DMARC) {
            return {
                section: <DMARCSection record={dnsRecords.dmarc} dnsSettingsLink={dnsSettingsLink} />,
                submit: c('Action').t`Done`,
                onSubmit: rest.onClose,
            };
        }

        throw new Error('Missing step');
    })();

    useEffect(() => {
        if (!loadingCustomDomains) {
            const maybeDomain = customDomains?.find(({ ID }) => ID === domainModel?.ID);
            if (maybeDomain) {
                setDomain(maybeDomain);
            }
        }
    }, [customDomains]);

    const breadcrumbs = getBreadcrumbs({ domain: domainModel, domainStepModel, domainAddresses, steps });

    return (
        <ModalTwo as={Form} onSubmit={onSubmit} className="domain-modal" {...rest}>
            <ModalTwoHeader title={domainModel?.ID ? c('Title').t`Edit domain` : c('Title').t`Add domain`} />
            <ModalTwoContent>
                <div className="overflow-x-auto">
                    <ButtonGroup className="mb-4">
                        {breadcrumbs.map(({ step: breadcrumbStep, label, disabled, icon }) => (
                            <Button
                                icon
                                key={label}
                                className={clsx([
                                    'flex flex-nowrap items-center',
                                    breadcrumbStep === step && 'is-selected',
                                ])}
                                disabled={disabled}
                                onClick={() => goTo(breadcrumbStep)}
                                title={label}
                            >
                                {disabled ? null : icon}
                                <span className="text-ellipsis max-w-full">{label}</span>
                            </Button>
                        ))}
                    </ButtonGroup>
                </div>

                {isLookupEnabled && DNS_RECORD_STEPS.includes(step) ? (
                    <div className="flex flex-column md:flex-row md:flex-nowrap gap-6 items-start">
                        <div className="w-full md:flex-1 min-w-0">{section}</div>
                        <div className="w-full md:w-custom shrink-0" style={{ '--md-w-custom': '18rem' }}>
                            <DomainHelp zoneManager={zoneManager} />
                        </div>
                    </div>
                ) : (
                    section
                )}
            </ModalTwoContent>
            <ModalTwoFooter>
                <Button onClick={rest.onClose}>{c('Action').t`Close`}</Button>
                <Button
                    color="norm"
                    type="submit"
                    loading={loading}
                    disabled={step === STEPS.DOMAIN && isLookupPending}
                >
                    {submit || c('Action').t`Next`}
                </Button>
            </ModalTwoFooter>
        </ModalTwo>
    );
};

export default DomainModal;
