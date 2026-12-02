import { c } from 'ttag';

import { DashboardGrid, DashboardGridSectionHeader } from '@proton/atoms/DashboardGrid/DashboardGrid';
import { Href } from '@proton/atoms/Href/Href';
import { BRAND_NAME, MAIL_APP_NAME } from '@proton/shared/lib/constants';
import { getKnowledgeBaseUrl } from '@proton/shared/lib/helpers/url';

import AddressesProvider from './AddressesProvider';
import MyAddresses from './MyAddresses';

const AddressesSection = () => (
    <DashboardGrid as="div">
        <DashboardGridSectionHeader
            title={c('Title').t`My addresses`}
            subtitle={
                <>
                    {c('Info')
                        .t`Use multiple email addresses with ${MAIL_APP_NAME}. Add a new ${BRAND_NAME} address or connect another email account to manage everything from one inbox.`}{' '}
                    <Href href={getKnowledgeBaseUrl('/addresses-and-aliases')}>{c('Link').t`Learn more`}</Href>
                </>
            }
        />
        <AddressesProvider>
            <MyAddresses />
        </AddressesProvider>
    </DashboardGrid>
);

export default AddressesSection;
