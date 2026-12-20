import { CircleLoader } from '@proton/atoms/CircleLoader/CircleLoader';

import { TranslateLogo } from './TranslateLogo';

import './LoadingScreen.scss';

export const LoadingScreen = () => (
    <div className="translate-loading flex flex-column flex-nowrap items-center justify-center gap-6 h-full">
        <TranslateLogo variant="mark" height={48} />
        <CircleLoader size="small" className="lumo-color-glyph-mid" />
    </div>
);
