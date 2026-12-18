import { c } from 'ttag';

import { Tooltip } from '@proton/atoms/Tooltip/Tooltip';
import Info from '@proton/components/components/link/Info';
import useModalState from '@proton/components/components/modalTwo/useModalState';
import Toggle from '@proton/components/components/toggle/Toggle';
import { useIndexedDBSupport } from '@proton/encrypted-search/useIndexedDBSupport';
import clsx from '@proton/utils/clsx';

import { useEncryptedSearchContext } from '../../../../containers/EncryptedSearchProvider';
import EnableEncryptedSearchModal from './EnableEncryptedSearchModal';
import { isEncryptedSearchProgressShown, isEncryptedSearchToggleShown } from './encryptedSearchStatusHelpers';

interface Props {
    id: string;
}

/**
 * Turns content search on or off on this device. The first time, turning it on asks for the
 * confirmation and starts the download; once downloaded, it only switches the local index on or off.
 */
const EncryptedSearchToggle = ({ id }: Props) => {
    const { esStatus, toggleEncryptedSearch, isContentSearchV2Active } = useEncryptedSearchContext();
    const {
        isEnablingContentSearch,
        esEnabled,
        isEnablingEncryptedSearch,
        contentIndexingDone,
        isContentIndexingPaused,
    } = esStatus;

    const [enableESModalProps, setEnableESModalOpen, renderEnableESModal] = useModalState();

    /* Perhaps in Lockdown mode, the browser does not support IndexedDB, so we need to check for that */
    const { isSupported: isIndexedDBSupported, error } = useIndexedDBSupport();

    const isActivated = isEncryptedSearchToggleShown(esStatus);
    // While the first download runs, content search is on. Content search v2 can be turned off meanwhile, which stops
    // the download and keeps what it got: turning it on again resumes. A download paused before shows as off.
    const isOn = isContentSearchV2Active
        ? isEnablingContentSearch || (contentIndexingDone && esEnabled)
        : isEnablingContentSearch || isContentIndexingPaused || (contentIndexingDone && esEnabled);
    // Lighter, like a disabled toggle, while the download runs, though it can be turned off
    const isDownloading = isContentSearchV2Active && isEnablingContentSearch;
    const isLocked = isContentSearchV2Active
        ? contentIndexingDone && esStatus.isRefreshing
        : isEncryptedSearchProgressShown(esStatus);

    const getTooltip = () => {
        if (isEnablingEncryptedSearch) {
            return c('Info').t`The local database is being prepared`;
        }
        // No tooltip once the download has finished
        if (isActivated && (!contentIndexingDone || isEnablingContentSearch)) {
            return c('Info').t`Activation in progress`;
        }
        return undefined;
    };

    const handleChange = () => {
        if (isActivated) {
            void toggleEncryptedSearch();
        } else {
            setEnableESModalOpen(true);
        }
    };

    return (
        <>
            {error && <Info className="color-danger mr-2" title={error} />}
            <Tooltip title={getTooltip()}>
                <span className={clsx(isDownloading && 'opacity-50')}>
                    <Toggle
                        id={id}
                        className="ml-auto shrink-0"
                        checked={isActivated ? isOn : isEnablingEncryptedSearch}
                        loading={isEnablingEncryptedSearch}
                        onChange={handleChange}
                        disabled={isActivated ? isLocked : isEnablingEncryptedSearch || !isIndexedDBSupported}
                    />
                </span>
            </Tooltip>
            {renderEnableESModal && <EnableEncryptedSearchModal {...enableESModalProps} />}
        </>
    );
};

export default EncryptedSearchToggle;
