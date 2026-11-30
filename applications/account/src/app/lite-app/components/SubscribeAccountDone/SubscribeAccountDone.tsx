import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { replaceUrl } from '@proton/shared/lib/helpers/browser';

import { SubscribeType } from '../../types/SubscribeType';
import updateSuccess from './updateSuccess.svg';

const SubscribeAccountDone = ({ type, continueUrl }: { type: SubscribeType; continueUrl?: string }) => {
    return (
        <div className="py-14 text-center">
            {type === SubscribeType.Subscribed && (
                <>
                    <img src={updateSuccess} alt="" />
                    <h1 className="text-bold text-2xl my-2">
                        {c('Info').t`Your account has been successfully updated.`}
                    </h1>
                </>
            )}
            {type === SubscribeType.Subscribed && continueUrl ? (
                <Button color="norm" size="large" className="mt-6" onClick={() => replaceUrl(continueUrl)}>
                    {c('Action').t`Continue signing in`}
                </Button>
            ) : (
                <div>{c('Info').t`You can now close this window.`}</div>
            )}
        </div>
    );
};

export default SubscribeAccountDone;
