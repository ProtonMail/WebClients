import type { ReactNode } from 'react';
import { useState } from 'react';

import './Morph.scss';

/** Older layers still fading when new ones come quickly. Each can be a large picture. */
const MAX_LAYERS = 4;

interface Props {
    id: unknown;
    children: ReactNode;
    className?: string;
}

export const Morph = ({ id, children, className }: Props) => {
    const [layers, setLayers] = useState([{ id, children, key: 0 }]);
    const latest = layers[layers.length - 1];
    if (latest.id !== id) {
        // The lowest layer is the only one that is sure to be complete: it stays until another one is.
        const [lowest, ...others] = layers;
        setLayers([lowest, ...others.slice(2 - MAX_LAYERS), { id, children, key: latest.key + 1 }]);
    }

    return (
        <div className={`translate-morph ${className ?? ''}`}>
            {layers.map((layer) => (
                <div
                    key={layer.key}
                    className={`translate-morph__layer ${layer.key ? 'translate-morph__layer--new' : ''}`}
                    aria-hidden={layer !== latest}
                    onAnimationEnd={() => setLayers((all) => all.filter(({ key }) => key >= layer.key))}
                >
                    {layer.children}
                </div>
            ))}
        </div>
    );
};
