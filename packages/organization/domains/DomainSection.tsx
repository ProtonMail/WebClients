import { c } from 'ttag';

import type { SupportedProvider } from '@proton/activation/src/oles/providers';
import { Href } from '@proton/atoms/Href/Href';
import Alert from '@proton/components/components/alert/Alert';
import Option from '@proton/components/components/option/Option';
import SelectTwo from '@proton/components/components/selectTwo/SelectTwo';
import { InputField as InputFieldTwo } from '@proton/components/components/v2/field/InputField';
import { BRAND_NAME, MAIL_APP_NAME } from '@proton/shared/lib/constants';
import { getZoneManagerOptions } from '@proton/shared/lib/domains/zoneManagerDetails';
import { requiredValidator } from '@proton/shared/lib/helpers/formValidators';
import { getKnowledgeBaseUrl } from '@proton/shared/lib/helpers/url';
import type { Domain } from '@proton/shared/lib/interfaces/Domain';
import { DOMAIN_TYPE } from '@proton/shared/lib/interfaces/Domain';

import DomainEasySwitchFeature from './DomainEasySwitchFeature';
import type { DomainProvider } from './domainProvider';
import { UnlistedDomainProvider } from './domainProvider';

interface Props {
    domain: Domain | undefined;
    domainName: string;
    onValue: (domainName: string) => void;
    validator: (validations: string[]) => string;
    isLookupEnabled: boolean;
    isLookupPending: boolean;
    provider: DomainProvider;
    onProviderChange: (provider: DomainProvider) => void;
    olesProvider: SupportedProvider | undefined;
}

const DomainSection = ({
    domain,
    domainName,
    onValue,
    validator,
    isLookupEnabled,
    isLookupPending,
    provider,
    onProviderChange,
    olesProvider,
}: Props) => {
    // A Proton subdomain is not a domain the organization owns, so it did not go through "add a domain you own".
    const isProtonSubdomain = domain?.Type === DOMAIN_TYPE.PROTON_SUB;

    return (
        <>
            <Alert className="mb-4">
                {isProtonSubdomain ? (
                    c('Label for a Proton subdomain')
                        .t`This subdomain is provided by ${BRAND_NAME}, and its DNS records are managed for you.`
                ) : (
                    <>
                        {c('Label for adding a new custom domain')
                            .t`Add a domain that you own to your ${MAIL_APP_NAME} account.`}
                        <div>
                            <Href href={getKnowledgeBaseUrl('/custom-domain')}>{c('Link').t`Learn more`}</Href>
                        </div>
                    </>
                )}
            </Alert>
            {domain?.ID ? (
                <InputFieldTwo label={c('Label').t`Domain name`} as="div">
                    {domainName}
                </InputFieldTwo>
            ) : (
                <InputFieldTwo
                    id="domainName"
                    rootClassName="max-w-custom"
                    rootStyle={{ '--max-w-custom': '18em' }}
                    label={c('Label').t`Domain name`}
                    error={validator([requiredValidator(domainName)])}
                    autoFocus
                    value={domainName}
                    onValue={onValue}
                    placeholder={c('Placeholder').t`yourdomain.com`}
                />
            )}
            {!domain?.ID && domainName.toLowerCase().startsWith('www.') ? (
                <Alert className="mb-4" type="warning">{c('Domain modal')
                    .t`'www' subdomains are typically not used for email. Are you sure you want to use this domain value?`}</Alert>
            ) : null}
            {isLookupEnabled && domain?.ID && !isProtonSubdomain ? (
                <div className="max-w-custom" style={{ '--max-w-custom': '32em' }}>
                    {olesProvider ? (
                        <div className="mb-4">
                            <DomainEasySwitchFeature provider={olesProvider} />
                        </div>
                    ) : null}
                    <InputFieldTwo
                        id="domainProvider"
                        as={SelectTwo<DomainProvider>}
                        label={c('Title').t`Domain provider`}
                        assistiveText={c('Info').t`Not detected correctly? Choose your provider from the list.`}
                        loading={isLookupPending}
                        disabled={isLookupPending}
                        value={provider}
                        onValue={onProviderChange}
                    >
                        {[
                            ...getZoneManagerOptions().map(({ zoneManager, name }) => {
                                return <Option key={zoneManager} value={zoneManager} title={name} />;
                            }),
                            <Option
                                key={UnlistedDomainProvider.OTHER}
                                value={UnlistedDomainProvider.OTHER}
                                title={c('Provider option').t`Other`}
                            />,
                            <Option
                                key={UnlistedDomainProvider.UNKNOWN}
                                value={UnlistedDomainProvider.UNKNOWN}
                                title={c('Provider option').t`Unknown`}
                            />,
                        ]}
                    </InputFieldTwo>
                </div>
            ) : null}
        </>
    );
};

export default DomainSection;
