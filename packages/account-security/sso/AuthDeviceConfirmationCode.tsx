import { c } from 'ttag';

import { IcCheckmarkCircleFilled } from '@proton/icons/icons/IcCheckmarkCircleFilled';
import clsx from '@proton/utils/clsx';

export const AuthDeviceConfirmationCode = ({ code, approved = false }: { code: string; approved?: boolean }) => {
    return (
        <div
            className={clsx(
                'border rounded flex items-center align-center gap-2 flex-column px-4 py-6',
                approved ? 'border-success' : 'border-primary'
            )}
        >
            {approved ? (
                <div className="color-success text-sm flex items-center gap-1">
                    <IcCheckmarkCircleFilled size={4} />
                    {c('sso').t`Approved`}
                </div>
            ) : (
                <div className="color-primary text-sm">{c('sso').t`Confirmation code`}</div>
            )}
            <div
                data-testid="sso:confirmation-code"
                className="flex gap-2 flex-nowrap text-monospace color-primary text-bold text-lg"
            >
                {code.split('').map((character, index) => {
                    return (
                        <div className="rounded bg-norm-weak px-4 py-4" key={index}>
                            {character}
                        </div>
                    );
                })}
            </div>
        </div>
    );
};
