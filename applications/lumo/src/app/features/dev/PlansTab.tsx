import { useState, useSyncExternalStore } from 'react';

import { c } from 'ttag';

import { useEntitlementCatalogWhen } from '@proton/account/entitlementCatalog/hooks';
import { useGetPlans } from '@proton/account/plans/hooks';

import { useLumoDispatch, useLumoStore } from '../../redux/hooks';
import { PERSONAS, buildPersonaAccountValues } from './planPreview/personas';
import {
    getPlanPreviewPersonaId,
    getRealAccountValues,
    startPlanPreview,
    stopPlanPreview,
    subscribeToPlanPreview,
} from './planPreview/planPreviewState';

const groups = [...new Set(PERSONAS.map(({ group }) => group))];

/** Shows the app as a user on another plan would see it. UI only: the server still applies the real plan. */
export const PlansTab = () => {
    const dispatch = useLumoDispatch();
    const store = useLumoStore();
    const getPlans = useGetPlans();
    const activePersonaId = useSyncExternalStore(subscribeToPlanPreview, getPlanPreviewPersonaId);
    const [selectedId, setSelectedId] = useState(activePersonaId ?? PERSONAS[0].id);
    // The real catalog gives each persona the limits its plans really have.
    const { entitlementCatalog, isLoading } = useEntitlementCatalogWhen(true);
    const activePersona = PERSONAS.find(({ id }) => id === activePersonaId);

    const preview = async () => {
        const persona = PERSONAS.find(({ id }) => id === selectedId);
        if (!persona || !entitlementCatalog) {
            return;
        }
        // Real prices, in the real currency: the preview's subscriptions show what the plans cost.
        const { plans } = await getPlans().catch(() => ({ plans: [] }));
        const state = store.getState();
        const real = getRealAccountValues(state);
        const fake = buildPersonaAccountValues({
            persona,
            realUser: real.user,
            realOrganization: real.organization?.value,
            catalog: entitlementCatalog,
            realPlans: plans,
        });
        startPlanPreview(dispatch, state, { personaId: persona.id, fake });
    };

    return (
        <div className="debug-view-tab-panel">
            <div className="debug-view-header gap-1.5 mb-3 lumo-title-small lumo-color-glyph-brand-text">
                <span className="debug-view-header-icon">🎭</span>
                {c('lumo: Debug View').t`Plan preview`}
            </div>

            <div className="debug-view-row mb-1.5">
                <span className="debug-view-label lumo-color-glyph-mid">{c('lumo: Debug View').t`Showing`}</span>
                <span className="debug-view-value lumo-label-small">
                    {activePersona ? activePersona.label : c('lumo: Debug View').t`Your real plan`}
                </span>
            </div>

            <label className="flex flex-column gap-1 mb-3">
                <span className="debug-view-label lumo-color-glyph-mid">{c('lumo: Debug View').t`Plan`}</span>
                <select
                    className="lumo-body-small p-1.5 radius-8 lumo-border lumo-bg-panel lumo-color-glyph"
                    value={selectedId}
                    onChange={(event) => setSelectedId(event.target.value)}
                >
                    {groups.map((group) => (
                        <optgroup key={group} label={group}>
                            {PERSONAS.filter((persona) => persona.group === group).map(({ id, label }) => (
                                <option key={id} value={id}>
                                    {label}
                                </option>
                            ))}
                        </optgroup>
                    ))}
                </select>
            </label>

            <div className="debug-view-actions gap-2">
                <button
                    type="button"
                    className="debug-view-btn debug-view-btn--primary px-3 py-2 lumo-label-small"
                    disabled={!entitlementCatalog}
                    onClick={preview}
                >
                    {isLoading ? c('lumo: Debug View').t`Loading plans…` : c('lumo: Debug View').t`Preview plan`}
                </button>
                <button
                    type="button"
                    className="debug-view-btn debug-view-btn--secondary px-3 py-2 lumo-label-small"
                    disabled={!activePersona}
                    onClick={() => stopPlanPreview(dispatch)}
                >
                    {c('lumo: Debug View').t`Back to my plan`}
                </button>
            </div>

            <p className="debug-view-hint mt-3 mb-0">
                {c('lumo: Debug View')
                    .t`Only changes what the app shows. Requests still run on your real plan, and reloading the page ends the preview.`}
            </p>
        </div>
    );
};
