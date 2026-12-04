import type { MouseEvent, ReactNode } from 'react'

import DropdownMenu from '@proton/components/components/dropdown/DropdownMenu'
import DropdownMenuButton from '@proton/components/components/dropdown/DropdownMenuButton'
import SimpleDropdown from '@proton/components/components/dropdown/SimpleDropdown'
import { IcCheckmark } from '@proton/icons/icons/IcCheckmark'
import { IcChevronRightFilled } from '@proton/icons/icons/IcChevronRightFilled'
import { IcMoon } from '@proton/icons/icons/IcMoon'
import { IcSun } from '@proton/icons/icons/IcSun'
import { IcTv } from '@proton/icons/icons/IcTv'
import type { ThemeChoice } from '@proton/docs-shared/ThemeChoice'
import { c } from 'ttag'

import { useThemeChoice } from '~/utils/editorTheme'

type ThemeOption = {
  choice: ThemeChoice
  label: () => string
  /** Shown on the Theme item while this option is picked. */
  shortLabel: () => string
  icon: (className: string) => ReactNode
}

const THEME_OPTIONS: ThemeOption[] = [
  {
    choice: 'light',
    label: () => c('Theme option').t`Light`,
    shortLabel: () => c('Theme option').t`Light`,
    icon: (className) => <IcSun className={className} />,
  },
  {
    choice: 'dark',
    label: () => c('Theme option').t`Dark`,
    shortLabel: () => c('Theme option').t`Dark`,
    icon: (className) => <IcMoon className={className} />,
  },
  {
    choice: 'system',
    label: () => c('Theme option').t`Sync with system`,
    shortLabel: () => c('Theme option').t`System`,
    icon: (className) => <IcTv className={className} />,
  },
]

export function ThemeMenuRow() {
  const [themeChoice, setThemeChoice] = useThemeChoice('docs')
  const picked = THEME_OPTIONS.find(({ choice }) => choice === themeChoice) ?? THEME_OPTIONS[0]

  return (
    <SimpleDropdown
      as={DropdownMenuButton}
      className="flex items-center text-left"
      data-testid="dropdown-theme"
      content={
        <>
          {picked.icon('color-weak mr-2')}
          {c('Label').t`Theme`}
          <span className="ml-auto pl-2 text-[--text-hint]">{picked.shortLabel()}</span>
          <IcChevronRightFilled className="ml-2" />
        </>
      }
      hasCaret={false}
      onClick={keepMenuOpen}
      originalPlacement="right-start"
      contentProps={{
        offset: 0,
      }}
    >
      <DropdownMenu>
        {THEME_OPTIONS.map(({ choice, label, icon }) => (
          <DropdownMenuButton
            key={choice}
            role="menuitemradio"
            aria-checked={choice === themeChoice}
            className="flex items-center text-left"
            onClick={() => setThemeChoice(choice)}
            data-testid={`dropdown-theme-${choice}`}
          >
            {icon('color-weak mr-2')}
            {label()}
            {choice === themeChoice && (
              <span className="ml-auto flex pl-4">
                <IcCheckmark />
              </span>
            )}
          </DropdownMenuButton>
        ))}
      </DropdownMenu>
    </SimpleDropdown>
  )
}

/** The menu closes on any click inside it: opening the submenu mustn't. */
function keepMenuOpen(event: MouseEvent) {
  event.preventDefault()
  event.stopPropagation()
}
