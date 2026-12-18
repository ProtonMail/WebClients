import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { Tooltip } from '@proton/atoms/Tooltip/Tooltip';
import Info from '@proton/components/components/link/Info';
import useModalState from '@proton/components/components/modalTwo/useModalState';
import { useIndexedDBSupport } from '@proton/encrypted-search/useIndexedDBSupport';

import { useEncryptedSearchContext } from '../../../../containers/EncryptedSearchProvider';
import EnableEncryptedSearchModal from './EnableEncryptedSearchModal';

/**
 * Starts content search on this device, after the confirmation, when it was never enabled here.
 */
const EncryptedSearchActivateButton = () => {
    const { esStatus } = useEncryptedSearchContext();
    const isActivating = esStatus.isEnablingEncryptedSearch;

    const [enableESModalProps, setEnableESModalOpen, renderEnableESModal] = useModalState();

    /* Perhaps in Lockdown mode, the browser does not support IndexedDB, so we need to check for that */
    const { isSupported: isIndexedDBSupported, error } = useIndexedDBSupport();

    const button = (
        <>
            {error && <Info className="color-danger mr-2" title={error} />}
            <Button
                onClick={() => {
                    setEnableESModalOpen(true);
                }}
                loading={isActivating}
                disabled={!isIndexedDBSupported}
                data-testid="encrypted-search:activate"
            >
                {isActivating ? c('Action').t`Downloading` : c('Action').t`Enable`}
            </Button>
        </>
    );

    return (
        <>
            {isActivating ? (
                <Tooltip title={c('Info').t`The local database is being prepared`}>
                    <span>{button}</span>
                </Tooltip>
            ) : (
                button
            )}
            {renderEnableESModal && <EnableEncryptedSearchModal {...enableESModalProps} />}
        </>
    );
};

export default EncryptedSearchActivateButton;
