import { useEffect } from 'react';

import { useMachine } from '@xstate/react';
import { c } from 'ttag';

import { useSilentApi } from '@proton/app-context/useSilentApi';
import useErrorHandler from '@proton/components/hooks/useErrorHandler';
import { getUIDApi } from '@proton/shared/lib/api/helpers/customConfig';
import { getToAppName } from '@proton/shared/lib/authentication/apps';
import { BRAND_NAME, MAIL_APP_NAME } from '@proton/shared/lib/constants';

import SwitchAccountDropdown from '../components/SwitchAccountDropdown';
import { useGetAccountKTActivation } from '../hooks/useGetAccountKTActivation';
import Content from '../layout/Content';
import Header from '../layout/Header';
import Layout from '../layout/Layout';
import Main from '../layout/Main';
import Text from '../layout/Text';
import { usePublicAppAuth } from '../publicAppAuth';
import { PublicAppContext } from '../state-machine/PublicAppContext';
import { runLoginRequest } from '../state-machine/runLogin';
import { getGenerateAddressTitle } from './GenerateAddressContent';
import GenerateAddressSkeleton from './GenerateAddressSkeleton';
import GenerateAddressStep from './GenerateAddressStep';
import { createSetupAddressActors } from './setupAddressActors';
import { type SetupAddressInput, selectSubmitting, setupAddressStateMachine } from './setupAddressStateMachine';

interface Props {
    state: SetupAddressInput;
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
    const [snapshot, send, actorRef] = useMachine(
        setupAddressStateMachine.provide({
            actors: createSetupAddressActors({
                api,
                preSubmit: onPreSubmit,
                getKtActivation,
                complete: (created) => runLoginRequest(publicApp, { type: 'address.created', session: created }),
            }),
        }),
        { input: { session, app } }
    );
    const { generation, errorMessage } = snapshot.context;

    useEffect(() => {
        const subscription = actorRef.on('error', ({ error }) => errorHandler(error));
        return () => subscription.unsubscribe();
    }, [actorRef, errorHandler]);

    const content = (() => {
        if (snapshot.matches('requiresAdmin')) {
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
                loading={selectSubmitting(snapshot)}
                onSubmit={(payload) => send({ type: 'address.submitted', payload })}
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
