import { c } from 'ttag';

import { Banner } from '@proton/atoms/Banner/Banner';
import { BRAND_NAME } from '@proton/shared/lib/constants';

import { EasyTrans } from '../../../../../helpers/easyTrans';
import { MailImportPayloadError } from '../../../../../interface';

interface Props {
    isLabelMapping: boolean;
    errors: MailImportPayloadError[];
    showSizeWarning: boolean;
}

const { FOLDER_NAMES_TOO_LONG, LABEL_NAMES_TOO_LONG, MAX_FOLDERS_LIMIT_REACHED, RESERVED_NAMES, UNAVAILABLE_NAMES } =
    MailImportPayloadError;

const StepPrepareError = ({ isLabelMapping, errors, showSizeWarning }: Props) => {
    const trans = EasyTrans.get(isLabelMapping);

    return (
        <>
            {showSizeWarning && (
                <Banner className="my-4" variant="warning">
                    <div className="mb-4">
                        {c('Warning')
                            .t`This import may exceed the storage capacity currently available in your ${BRAND_NAME} account. Please consider customizing your import.`}
                    </div>
                </Banner>
            )}

            {errors.includes(MAX_FOLDERS_LIMIT_REACHED) && (
                <Banner className="my-4" variant="danger">
                    {c('Error')
                        .t`There are too many folders in your external account. Please customize the import to delete some folders.`}
                </Banner>
            )}

            {(errors.includes(FOLDER_NAMES_TOO_LONG) || errors.includes(LABEL_NAMES_TOO_LONG)) && (
                <Banner className="my-4" variant="danger">
                    {trans.errorItemsLimit()}
                </Banner>
            )}

            {errors.includes(UNAVAILABLE_NAMES) && (
                <Banner className="my-4" variant="danger">
                    {trans.errorUnavailableName()}
                </Banner>
            )}

            {errors.includes(RESERVED_NAMES) && (
                <Banner className="my-4" variant="danger">
                    {trans.errorReservedName()}
                </Banner>
            )}
        </>
    );
};

export default StepPrepareError;
