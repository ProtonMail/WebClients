import { c } from 'ttag';

import { Badge } from '@proton/atoms/Badge/Badge';
import { CircleLoader } from '@proton/atoms/CircleLoader/CircleLoader';
import { Table } from '@proton/atoms/Table/Table';
import { TableBody } from '@proton/atoms/Table/TableBody';
import { TableHeader } from '@proton/atoms/Table/TableHeader';
import { TableRow } from '@proton/atoms/Table/TableRow';

import type { ImportKeyState } from './interface';
import { Status } from './interface';

interface Props {
    keys: ImportKeyState[];
}

const ImportKeysList = ({ keys }: Props) => {
    const list = keys.map(({ importKeyData, status, fingerprint, result }) => {
        const keyStatus = (() => {
            if (status === Status.ERROR) {
                return (
                    <Badge type="error" tooltip={result === 'ok' ? '' : result} tooltipOpenDelay={0}>
                        {c('Title').t`Error`}
                    </Badge>
                );
            }
            if (status === Status.SUCCESS) {
                return <Badge type="success">{c('Title').t`Success`}</Badge>;
            }
            return (
                <div className="p-4" aria-busy="true">
                    <CircleLoader />
                </div>
            );
        })();

        return (
            <TableRow
                key={importKeyData.id}
                cells={[
                    <span key={0} className="max-w-full inline-block text-ellipsis">
                        {fingerprint}
                    </span>,
                    keyStatus,
                ]}
            />
        );
    });
    return (
        <Table>
            <TableHeader
                cells={[c('Title header for keys table').t`Fingerprint`, c('Title header for keys table').t`Status`]}
            />
            <TableBody>{list}</TableBody>
        </Table>
    );
};

export default ImportKeysList;
