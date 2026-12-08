import { useEffect, useRef, useState } from 'react';

import { c } from 'ttag';

import { useSilentApi } from '@proton/app-context/useSilentApi';
import useErrorHandler from '@proton/components/hooks/useErrorHandler';
import { getUIDApi } from '@proton/shared/lib/api/helpers/customConfig';
import { getToAppName } from '@proton/shared/lib/authentication/apps';
import { type APP_NAMES, BRAND_NAME, MAIL_APP_NAME } from '@proton/shared/lib/constants';
import { getNonEmptyErrorMessage } from '@proton/shared/lib/helpers/error';
import { getRequiresProtonAddressFromAdmin } from '@proton/shared/lib/keys/setupAddress';

import type { AuthSession } from '../authSession';
import SwitchAccountDropdown from '../components/SwitchAccountDropdown';
import { useGetAccountKTActivation } from '../hooks/useGetAccountKTActivation';
import Content from '../layout/Content';
import Header from '../layout/Header';
import Layout from '../layout/Layout';
import Main from '../layout/Main';
import Text from '../layout/Text';
import { usePublicAppAuth } from '../publicAppAuth';
import { PublicAppContext } from '../state-machine/PublicAppContext';
import { runLogin } from '../state-machine/runLogin';
import { getGenerateAddressTitle } from './GenerateAddressContent';
import GenerateAddressSkeleton from './GenerateAddressSkeleton';
import GenerateAddressStep from './GenerateAddressStep';
import { type AddressGeneration, getAddressGenerationSetup } from './addressGeneration';
import { createAddress } from './createAddress';

interface Props {
    state: { session: AuthSession; app: APP_NAMES };
}

/** The Proton address the sign-in's app needs, created before the sign-in goes on to it. */
const SetupAddressContainer = ({ state: { session, app } }: Props) => {
    const { onPreSubmit } = usePublicAppAuth();
    const publicApp = PublicAppContext.useActorRef();
    const onSwitch = () => publicApp.send({ type: 'switch.requested' });
    const errorHandler = useErrorHandler();
    const getKtActivation = useGetAccountKTActivation();
    const { UID, User } = session.data;
    const api = getUIDApi(UID, useSilentApi());
    const toAppName = getToAppName(app);
    const requiresAdmin = getRequiresProtonAddressFromAdmin(app, User);
    const [generation, setGeneration] = useState<AddressGeneration>();
    const [errorMessage, setErrorMessage] = useState<string>();
    const createdSessionRef = useRef<AuthSession>(undefined);

    useEffect(() => {
        if (requiresAdmin) {
            return;
        }
        getAddressGenerationSetup({
            user: User,
            api,
            loginPassword: session.loginPassword,
            keyPassword: session.data.keyPassword,
        })
            .then((result) => {
                // Its password prompt needs the private app's user. A session without keys confirms its password in the
                // reauth first, which keeps it, so only one that re-authenticated with its identity provider, or whose
                // reauth was kept across an upgrade, gets here
                if (result.setup.mode === 'ask') {
                    throw new Error(c('Error').t`Sign in again to create your address`);
                }
                setGeneration(result);
            })
            .catch((error) => {
                errorHandler(error);
                setErrorMessage(getNonEmptyErrorMessage(error));
            });
    }, []);

    const content = (() => {
        if (requiresAdmin) {
            return (
                <>
                    <Header title={c('Title').t`You need a ${BRAND_NAME} address`} onBack={onSwitch} />
                    <Content>
                        <Text>
                            {c('Info')
                                .t`To use ${toAppName}, you need a ${MAIL_APP_NAME} address. An administrator of your organization can create one for you.`}
                        </Text>
                    </Content>
                </>
            );
        }
        if (errorMessage) {
            return (
                <>
                    <Header title={getGenerateAddressTitle()} onBack={onSwitch} />
                    <Content>
                        <Text>{errorMessage}</Text>
                    </Content>
                </>
            );
        }
        if (!generation) {
            return (
                <>
                    <Header title={getGenerateAddressTitle()} onBack={onSwitch} />
                    <Content>
                        <GenerateAddressSkeleton />
                    </Content>
                </>
            );
        }
        return (
            <GenerateAddressStep
                onBack={onSwitch}
                api={api}
                toAppName={toAppName}
                data={generation}
                onSubmit={async (payload) => {
                    try {
                        await onPreSubmit();
                        // The address exists after a failed sign-in, so a retry only signs in again
                        createdSessionRef.current ??= await createAddress({
                            api,
                            session,
                            app,
                            payload,
                            ktActivation: await getKtActivation(),
                        });
                        await runLogin(publicApp, createdSessionRef.current);
                    } catch (error) {
                        errorHandler(error);
                    }
                }}
            />
        );
    })();

    return (
        <Layout toApp={app} topRight={<SwitchAccountDropdown User={User} onSwitch={onSwitch} />} hasDecoration={false}>
            <Main>{content}</Main>
        </Layout>
    );
};

export default SetupAddressContainer;
