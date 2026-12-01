import { useState } from 'react';

import { c } from 'ttag';

import { useUser } from '@proton/account/user/hooks';
import { useGetUserKeys } from '@proton/account/userKeys/hooks';
import { Button } from '@proton/atoms/Button/Button';
import { IcCross } from '@proton/icons/icons/IcCross';

import type { DocLookupResult } from '../../contentSearch/devTools.ts';
import { getIndexByteSize, lookupDoc } from '../../contentSearch/devTools.ts';
import { logger } from '../../contentSearch/utils/logger.ts';

/** Takes the height it is given, with its title pinned and its body scrolling on its own. */
function DocLookupRecord({ title, doc, emptyMessage }: { title: string; doc: unknown; emptyMessage: string }) {
    return (
        <section className="flex flex-column flex-nowrap flex-1 min-h-0">
            <h4 className="shrink-0 m-0 mb-1 text-sm text-bold color-weak">{title}</h4>
            {doc === undefined ? (
                <p className="m-0 color-weak">{emptyMessage}</p>
            ) : (
                <pre className="flex-1 min-h-0 overflow-y-auto text-sm text-pre-wrap m-0 p-2 bg-weak rounded">
                    {JSON.stringify(doc, null, 2)}
                </pre>
            )}
        </section>
    );
}

export function DebugContentSearchView() {
    const [user] = useUser();
    const [lookup, setLookup] = useState<{ result?: DocLookupResult; error?: string } | undefined>(undefined);
    const getUserKeys = useGetUserKeys();

    return (
        <div className="flex flex-column flex-nowrap h-full min-h-0">
            <div className="flex gap-2 my-2">
                <Button
                    size="small"
                    onClick={async () => {
                        const id = prompt(c('Label').t`Document ID`);
                        if (id) {
                            try {
                                const result = await lookupDoc(user, await getUserKeys(), id);
                                logger.log(`document lookup for ${id}: foundation search: ${!!result.indexDoc}`);
                                setLookup({ result });
                            } catch (err) {
                                setLookup({ error: String(err) });
                            }
                        }
                    }}
                >
                    {c('Action').t`Lookup document`}
                </Button>
                <Button
                    size="small"
                    onClick={async () => {
                        const size = await getIndexByteSize(user.ID);
                        logger.log('index size in bytes:', size);
                        alert(size);
                    }}
                >
                    {c('Action').t`Get index size on disk`}
                </Button>
            </div>
            {lookup && (
                <section aria-labelledby="doc-lookup-heading" className="flex flex-column flex-nowrap flex-1 min-h-0">
                    <header className="flex flex-row flex-nowrap items-center gap-2 mt-4 mb-2">
                        <h3 id="doc-lookup-heading" className="flex-1 min-w-0 m-0 text-rg text-bold text-ellipsis">
                            {lookup.result
                                ? c('Info').t`Lookup of document ${lookup.result.docId}`
                                : c('Info').t`Document lookup failed`}
                        </h3>
                        <Button
                            icon
                            size="small"
                            shape="ghost"
                            className="shrink-0"
                            title={c('Action').t`Dismiss`}
                            onClick={() => setLookup(undefined)}
                        >
                            <IcCross alt={c('Action').t`Dismiss`} />
                        </Button>
                    </header>
                    <div className="flex flex-column flex-nowrap flex-1 min-h-0 gap-2">
                        {lookup.error !== undefined && <p className="m-0 color-danger">{lookup.error}</p>}
                        {lookup.result && (
                            <DocLookupRecord
                                title={c('Info').t`Document in foundation-search index`}
                                doc={lookup.result.indexDoc}
                                emptyMessage={c('Info').t`Not found in the foundation-search index.`}
                            />
                        )}
                    </div>
                </section>
            )}
        </div>
    );
}
