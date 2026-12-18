import { c } from 'ttag';

import Label from '@proton/components/components/label/Label';
import Info from '@proton/components/components/link/Info';
import type { ESIndexingState } from '@proton/encrypted-search/models/interfaces';

import { useEncryptedSearchContext } from '../../../../containers/EncryptedSearchProvider';
import EncryptedSearchActivateButton from './EncryptedSearchActivateButton';
import EncryptedSearchStatus from './EncryptedSearchStatus';
import EncryptedSearchToggle from './EncryptedSearchToggle';
import { isEncryptedSearchToggleShown } from './encryptedSearchStatusHelpers';

interface Props {
    esIndexingProgressState: ESIndexingState;
}

const EncryptedSearchField = ({ esIndexingProgressState }: Props) => {
    const { esStatus } = useEncryptedSearchContext();

    const esTitle = <span className="mr-2">{c('Action').t`Search message content`}</span>;
    const info = (
        <Info
            questionMark
            title={c('Info').t`Search option that lets you securely search for keywords in the body of email messages.`}
        />
    );
    const esHeader = isEncryptedSearchToggleShown(esStatus) ? (
        <Label htmlFor="es-toggle" className="text-bold p-0 pr-4 flex flex-1 items-center w-full">
            {esTitle}
            {info}
        </Label>
    ) : (
        <div className="text-bold p-0 pr-4 flex flex-1 items-center">
            {esTitle}
            {info}
        </div>
    );

    return (
        <div className="pt-0">
            <div className="flex flex-column">
                <div className="flex flex-nowrap items-center mb-4">
                    {esHeader}
                    {isEncryptedSearchToggleShown(esStatus) ? (
                        <EncryptedSearchToggle id="es-toggle" />
                    ) : (
                        <EncryptedSearchActivateButton />
                    )}
                </div>
            </div>
            <EncryptedSearchStatus esIndexingProgressState={esIndexingProgressState} />
        </div>
    );
};

export default EncryptedSearchField;
