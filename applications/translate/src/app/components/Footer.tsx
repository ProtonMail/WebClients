import { c } from 'ttag';

import { LUMO_APP_NAME } from '@proton/shared/lib/constants';
import lumoCat from '@proton/styles/assets/img/lumo/lumo-cat-logo-v5.svg';
import lumoWordmark from '@proton/styles/assets/img/lumo/lumo-logo-v4.svg';

import type { NavItem } from '../lib/navigation';
import { getFooterItems } from '../lib/navigation';

import './Footer.scss';

/** Lumo's link shows its logo without "AI": the cat is decoration, and the name's hidden text completes "Powered by". */
const renderContent = (item: NavItem) =>
    item.key === 'lumo' ? (
        <>
            {
                // translator: followed by the Lumo logo, e.g. "Powered by [Lumo]"
                c('Info').t`Powered by`
            }
            <span className="flex flex-nowrap items-center gap-1 user-select-none">
                <img
                    src={lumoCat}
                    width={15}
                    height={20}
                    alt=""
                    className="translate-footer__lumo-cat"
                    draggable={false}
                />
                {/* A mask, so the name has the links' text colour */}
                <span
                    aria-hidden="true"
                    className="translate-footer__lumo-name"
                    style={{ maskImage: `url(${lumoWordmark})` }}
                />
                <span className="sr-only">{LUMO_APP_NAME}</span>
            </span>
        </>
    ) : (
        item.label
    );

interface Props {
    onPrivacy: () => void;
}

export const Footer = ({ onPrivacy }: Props) => {
    return (
        <footer className="translate-footer items-center gap-4 lumo-body-small">
            {getFooterItems({ onPrivacy }).map((item) => {
                const className = `translate-footer__link translate-footer__${item.key} flex flex-nowrap items-center text-no-decoration`;
                if ('onClick' in item) {
                    return (
                        <button key={item.key} type="button" className={className} onClick={item.onClick}>
                            {renderContent(item)}
                        </button>
                    );
                }
                if ('href' in item) {
                    return (
                        <a
                            key={item.key}
                            href={item.href}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={className}
                        >
                            {renderContent(item)}
                        </a>
                    );
                }
                return null;
            })}
        </footer>
    );
};
