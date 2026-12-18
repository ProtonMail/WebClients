import { c } from 'ttag';

import QuickSettingsSectionRow from '@proton/components/components/drawer/views/quickSettings/QuickSettingsSectionRow';
import DrawerAppSection from '@proton/components/components/drawer/views/shared/DrawerAppSection';
import Info from '@proton/components/components/link/Info';
import { isMobile } from '@proton/shared/lib/helpers/browser';
import { useIsNgc } from '@proton/theme/NgcThemeProvider';
import { useFlag } from '@proton/unleash/useFlag';

import { useEncryptedSearchContext } from '../../containers/EncryptedSearchProvider';
import EncryptedSearchStatus from '../header/search/AdvancedSearchFields/EncryptedSearchStatus';
import EncryptedSearchToggle from '../header/search/AdvancedSearchFields/EncryptedSearchToggle';
import { isEncryptedSearchStatusShown } from '../header/search/AdvancedSearchFields/encryptedSearchStatusHelpers';

const ContentSearchQuickSettings = () => {
    const { esIndexingProgressState, esStatus, isContentSearchV2Active } = useEncryptedSearchContext();
    const isNgc = useIsNgc();
    // Without the search dialog, the search dropdown still has this setting
    const isSearchDialogEnabled = useFlag('MailWebSearchDialog');

    if (!isSearchDialogEnabled || isMobile()) {
        return null;
    }

    return (
        <DrawerAppSection>
            <QuickSettingsSectionRow
                label={c('Label').t`Search 2.0`}
                isNgc={isNgc}
                hasBottomBorder={false}
                labelInfo={
                    <Info
                        title={c('Info')
                            .t`Search option that lets you securely search for keywords in the body of email messages.`}
                    />
                }
                labelProps={{ htmlFor: 'toggle-content-search' }}
                action={<EncryptedSearchToggle id="toggle-content-search" />}
                ellipsisOnText={false}
            />
            {isEncryptedSearchStatusShown(esStatus) && (
                <div>
                    <EncryptedSearchStatus
                        esIndexingProgressState={esIndexingProgressState}
                        // Content search v2 stops its download when turned off
                        canPause={!isContentSearchV2Active}
                    />
                </div>
            )}
        </DrawerAppSection>
    );
};

export default ContentSearchQuickSettings;
