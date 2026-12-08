import { useState } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import ModalTwo from '@proton/components/components/modalTwo/Modal';
import ModalTwoContent from '@proton/components/components/modalTwo/ModalContent';
import ModalTwoFooter from '@proton/components/components/modalTwo/ModalFooter';
import ModalTwoHeader from '@proton/components/components/modalTwo/ModalHeader';
import { Tabs } from '@proton/components/components/tabs/Tabs';
import { useFlag } from '@proton/unleash/useFlag';

import type { CompanyFormData, MspCompany } from '../../types';
import GeneralSettings from './GeneralSettings';
import ManagersSettings from './ManagersSettings';
import { CompanyModalProvider, useCompanyModalContext } from './context';

import '../MspCompaniesSection.scss';

export type CompanyModalTab = 'general' | 'managers';

interface Props {
    mode: 'add' | 'edit';
    initial?: MspCompany;
    initialTab?: CompanyModalTab;
    canManageManagers: boolean;
    onSave: (data: CompanyFormData) => Promise<void>;
    onClose: () => void;
}

interface ContentProps {
    company?: MspCompany;
    initialTab: CompanyModalTab;
    canManageManagers: boolean;
    onClose: () => void;
}

const getTitle = (isEditing: boolean, isMspV2: boolean) => {
    if (isEditing) {
        return c('Title').t`Edit company`;
    }
    return isMspV2 ? c('Title').t`Add new company` : c('Title').t`Add company`;
};

const CompanyModalContent = ({ company, initialTab, canManageManagers, onClose }: ContentProps) => {
    const { isEditing, name, isSubmitting, handleSubmit } = useCompanyModalContext();
    const isMspV2 = useFlag('MspV2');
    const showManagersTab = isMspV2 && canManageManagers;
    const [tab, setTab] = useState<CompanyModalTab>(company && showManagersTab ? initialTab : 'general');

    const tabIds: CompanyModalTab[] = showManagersTab ? ['general', 'managers'] : ['general'];

    return (
        <ModalTwo open onClose={onClose}>
            <ModalTwoHeader title={getTitle(isEditing, isMspV2)} />
            <ModalTwoContent>
                {isMspV2 ? (
                    <Tabs
                        value={tabIds.indexOf(tab)}
                        onChange={(index) => setTab(tabIds[index])}
                        tabs={[
                            { title: c('Title').t`General`, content: <GeneralSettings /> },
                            ...(showManagersTab
                                ? [
                                      {
                                          title: c('Title').t`Managers`,
                                          disabled: !company,
                                          content: company && <ManagersSettings company={company} />,
                                      },
                                  ]
                                : []),
                        ]}
                    />
                ) : (
                    <GeneralSettings />
                )}
            </ModalTwoContent>
            <ModalTwoFooter>
                <Button onClick={onClose} disabled={isSubmitting}>{c('Action').t`Cancel`}</Button>
                <Button
                    color="norm"
                    onClick={handleSubmit}
                    loading={isSubmitting}
                    disabled={isSubmitting || !name.trim()}
                >
                    {isEditing || isMspV2 ? c('Action').t`Save` : c('Action').t`Add`}
                </Button>
            </ModalTwoFooter>
        </ModalTwo>
    );
};

const CompanyModal = ({ mode, initial, initialTab = 'general', canManageManagers, onSave, onClose }: Props) => (
    <CompanyModalProvider mode={mode} initial={initial} onSave={onSave}>
        <CompanyModalContent
            company={mode === 'edit' ? initial : undefined}
            initialTab={initialTab}
            canManageManagers={canManageManagers}
            onClose={onClose}
        />
    </CompanyModalProvider>
);

export default CompanyModal;
