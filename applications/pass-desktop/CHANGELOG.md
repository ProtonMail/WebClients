### Version 1.46.0

- Support macOS AutoFill for logins and passkeys
- Support sharing with an expiration date (behind feature flag)
- Support sharing logins with the password hidden from viewers (behind feature flag)
- Show your organization's logo (behind feature flag)
- Show compromised passwords in the organization's Pass Monitor report (behind feature flag)
- Suggest your account email when filling in a login's email
- Import all identity fields from 1Password, LastPass and NordPass
- Sort search results by relevance by default
- Ask less often to set up offline access
- Upgrade without signing in again (behind feature flag)
- Fix LastPass import keeping only the first line of notes
- Fix macOS repeatedly asking to add a helper tool for the same update
- Fix the sort order resetting after opening Settings
- Fix macOS Secure Input turning on while the app is in the background

### Version 1.45.0

- Support the Pass Basic plan for businesses
- Copy secure links to the clipboard automatically after creating them
- Access tokens can have a different role for each vault
- Strengthen the security of the app's native features
- Fix the lock settings being disabled during onboarding and in settings on small screens
- Fix the order of right-to-left folder names in the sidebar

### Version 1.44.1

- Improve connecting the browser extension to the app for biometric unlock
- Support saving an alias by pressing Enter after entering its title

### Version 1.44.0

- Improve sign-in in the browser with a detached session
- Support signing in to the app from another device
- Strengthen the security of the Windows biometric lock
- Support importing from mSecure
- Improve moving content into folders
- Remember the item type filter and expanded vaults and folders across restarts
- Support organization policies for TOTP and passkey storage
- Allow excluding a single check of an item from Pass Monitor
- Fix aliases not loading in the security center when inside a folder
- Fix connectivity bar flickering

### Version 1.43.0

- Support unlocking the extension with biometrics on Windows and Firefox
- Support importing folders from LastPass, KeePass, NordPass, Keeper, RoboForm and Proton Pass (gradual rollout)
- New download modal with a QR code for mobile apps
- Fix sign-in failing with "Invalid selector" when using a VPN or iCloud Private Relay
- Fix pinned items not opening when outside the selected vault or folder

### Version 1.42.0

- Support importing folders from Bitwarden (gradual rollout)
- Fix being logged out after quitting the app on newer sessions

### Version 1.41.1

- Fix items not appearing when selecting a vault after updating to 1.41.0

### Version 1.41.0

- Support folders inside vaults (gradual rollout)
- SSO sign-in now opens your default browser
- Fix vault and item sometimes not updated until clicking on manual sync

### Version 1.40.2

- Fix being logged out during temporary server issues, keeping offline mode available

### Version 1.40.0

_Some features below are rolling out gradually and may not be available to everyone right away._

- Pass Monitor: check if your passwords have been exposed in a known data breach (behind feature flag)
- Biometric unlock is now available on all plans
- Fix not able to import KeePassXC file if missing the `.xml` extension
- Improve Windows app icon with transparent background for light/dark taskbars
- Improve UI when a filter is active
- Search for people to share a vault/item with now matches substrings, not just the start of a word
- Account setting now links to the Pass dashboard
- Upgrade links now go to the account page instead of sign-up
- Show full note content by default
- Fix stuttering "Read More" animation on read-only text fields
- Prompt to enable offline mode when it isn't already on
- Fix SSH agent not clearing keys when switching to a paid account with no key
- Add SSH instructions for Git on Windows
- Fix Pass window not coming to the foreground on Windows
- Fix CSS for pinned items

### Version 1.39.1

- Fix "Check for updates" button not working for version 1.39 beta on macOS

### Version 1.39.0

- Support SSH agent
- Fix macOS unable to drag window
- Support importing autofill matching rules from Bitwarden
- Show the admin panel link in the sidebar for organization admins
- Access tokens now show a readable expiration date and an easier expiry picker
- Hide the "Edit vault" button for users who only have editor access
- Fix shared vault not showing up after being added to a group
- Faster and more reliable data sync

### Version 1.38.1

- Add "Check for update" button in Settings on macOS/Windows
- Switch installer to .msix, enabling deployment via Intune for organizations on Windows
- Pass Monitor: removed the back button
- Pass Monitor: fixed sharing display for vaults with 100+ members

### Version 1.37.0

- Support unlocking chromium extension with biometrics using Mac desktop app
- Strengthened safeguards against memory dump attacks
- Support access tokens (in settings page)
- Update how public keys are retrieved for group vault access

### Version 1.36.1

- Fix group share manager actions
- Fix group share decryption edge-case
- Improve group sharing UI

### Version 1.36.0

- Custom item fields are now searchable
- Hide biometrics unlock option on Linux
- Lock desktop app when closed
- Improve importers
- Take into account B2B Policy for secure link
- Take into account B2B Policy for email alias
- Group sharing

### Version 1.35.0

- Support for b2b groups (behind feature flag)
- Fix an issue on invites when users have many addresses
- Create a new beta channel for the desktop apps

### Version 1.34.2

- Allow Pass Plus Trial to access all paid features
- Fix minor Pass Plus Trial UI issues

### Version 1.34.1

- Support offline mode for all users
- Support enforcing a single personal vault policy for B2B users
- Fix importing file attachments from 1Password "Document" item
- Improve date format display in multiple languages
- Improve tray icon behavior in macOS

### Version 1.33.5

- Improve connectivity retry logic
- Add autotype feature (behind feature flag)
- Exclude copied values from clipboard history on Linux (Klipper)

### Version 1.33.4

- Fix offline mode check

### Version 1.33.3

- Fix zip.js WASM incorrectly loaded
- Disable inline zip.js web-workers blocked by CSPs

### Version 1.33.2

- Support right click on items (behind feature flag)
- Updated Electron, fixing macOS 26 high GPU usage
- Offline detection fixes

### Version 1.33.0

- Allow offline mode fallback when services are down
- Fine-tune automatic clipboard clearing
- Fix in-app notifications race-condition

### Version 1.32.11

- Improve in-app notifications

### Version 1.32.10

- Fix secure-links shared view not de-duplicating items

### Version 1.32.7

- [Gradual rollout] Support hiding/showing vaults
- [Gradual rollout] Support cloning items
- Fix private key field in SSH key item to allow multiple lines

### Version 1.32.6

- Update Electron for stability and security fixes.

### Version 1.32.5

- Patch WebKit Linux native X25519 crypto bug

### Version 1.32.3

- Fix search query resets during vault switch
- Fix secure link note view on Firefox

### Version 1.32.2

- Fix date fields accounting for TZ offset

### Version 1.32.0

- Add support for custom item types
- Improve note item screen
- Preserve custom item types when importing
- Minor UX improvements
- Support extra fields on alias, credit-cards & note items
- Fix "attached-to-login" alias form validation
- Fix auto-scroll when creating extra-field
- Fix item auto-select conflict with filters after item creation
- Fix destination vault change during item creation with file attachment

### Version 1.31.5

- Set default pass theme to system preference
- Improved in-app onboarding on first login
- Improved i18n/theme hydration on boot
- Fix managers/admins not able to move items to another vault
- Fix electron/os/pass theme conflicts
- Fixed minor UI/UX issues

### Version 1.31.4

- Add support for OpenPGP grammar check

### Version 1.31.3

- Add Proton Anniversary 2025 offer
- Fix extra-password authentication edge-case

### Version 1.31.2

- Improve invite members modal UX
- Improve password prompt text by taking into account second password
- Rename vault/item "admin" to "manager"
- Make app header more easily draggable
- Improve biometrics unlock error reporting

### Version 1.31.1

- File attachments improvements
- Fine-tune click-to-copy mechanism

### Version 1.31.0

- Add file attachments support
- Improve data synchronisation
- Improve exporters & importers

### Version 1.30.1

- Bug fixes and performance improvements

### Version 1.30.0

- Redesign side menu UI
- Allow B2B admins to disable vault creation for members

### Version 1.29.8

- Fix multi-select dropdown blocking unselect action

### Version 1.29.5

- Support coupons from in-app notifications

### Version 1.29.4

- Improve in-app messaging triggers
- Send B2B Pass Monitor reports
- Enforce B2B item sharing policy
- Fine-tune invite recommendations
- Update alias prefix validation error messages
- Preserve history when moving items
- Allow users to edit mailbox addresses from settings
- Block concurrent vault move/delete actions
- Fine-tune PassMonitor UX
- Fix shared counter for vault owners
- Fix all items counter accounting for trashed shared-with-me items
- Fix invite recommendations UX breaking on small screens
- Fix Dark Web Monitoring not suggesting login items with username & email
- Fix wrong error message on extra password request connectivity error
- Fix optimistic items being draggable in bulk mode

### Version 1.29.3

- Re-enable offline support for SSO users
- Re-enable password lock support for SSO users
- Re-enable biometrics lock support for SSO users
- Re-enable exporting capabilities for SSO users

### Version 1.29.2

- Reduce invite creation batch size
- Add ability to redeem lifetime coupon from settings
- Improved feedback UI (moved to settings)
- Disable auto password lock creation for SSO users
- Fix text ellipsis regressions introduced in 1.29.0
- Fix share access management for free users from item's view

### Version 1.29.1

- Fix address validator for organization members

### Version 1.29.0

- Add support for item sharing
- Revamp vault sharing
- Fix SSO specific authentication flow
- Fix advanced alias management copy

### Version 1.28.0

- Improve react app performance
- Improve app navigation and routing
- Improve UI for pending external invitations
- Improve in-app notifications UX
- Wipe search filter on vault change
- Allow searching inside secure links section
- Ensure trashed items do not show up in pinned items bar
- Exclude failed items from showing up in excluded monitoring items
- Fix plan upgrade/downgrade dynamic detection
- Fix passkey item detection in PassMonitor
- Fix theme pre-selection during account switch
- Fix pending share access not auto-closing when invalidated

### Version 1.27.2

- Fix app-crash when detecting item shares

### Version 1.27.1

- Remove Offline Mode feature discovery notification
- Hide unsafe URL items from secure links & item view
- Address CSS injection attack vector
- Fix missing item loading state on bulk action

### Version 1.27.0

- Support SSO on desktop
- Fix app unlock UX for SSO users
- Add new in-app notification system
- Fix alias custom domain management displaying incorrect DNS values
- Improve custom domain error messages during verification
- Enforce password generator policy for B2B users

### Version 1.26.1

- Improve app unlock UX for SSO users

### Version 1.26.0

- Add advanced alias management in the settings
- Show alias contacts, stats, display name & SimpleLogin note (if present) for alias item
- Remember item sort order
- Remember window size

### Version 1.25.0

- Add light theme
- Improved dark theme
- Support drag and drop item(s) to another vault/trash
- Add option to automatically clear clipboard
- Add initial onboarding on first login

### Version 1.24.4

- Display multiple exposed values in Pass Monitor
- Adjust copy in spotlight section

### Version 1.24.3

- Fix alias trash acknowledgment for aliases with related logins
- Fix line-break issues on price tags
- Sync missing translations

### Version 1.24.2

- Show confirmation warning when deleting/trashing aliases
- Added new first-install onboarding screen
- Added new post-login welcome flow
- Respect user in-app notification settings

### Version 1.24.1

- Add SSO device verification support
- Improve offline detection on app launch
- Fix onboarding local state not accounting for multi-account
- Fix locked state edge-case blocking user data revalidation

### Version 1.24.0

- Added in-app account switching capabilities
- Improved biometrics locks for account switching support
- UX improvement: Display current user on the unlock screen
- Improved logging for user reports
- Fixed Dashlane import compatibility due to export format changes
- Fixed Kaspersky TXT import compatibility

### Version 1.23.1

- Fine-tune alias syncing
- Allow silent installer & auto-launch

### Version 1.23.0

- Make social security number hidden by default
- Improve UX during authentication failures
- Improve username/email splitting for login items
- Default to most recent vault when creating new items
- Add background SimpleLogin alias syncing

### Version 1.22.3

- Improve importing identities from other password managers
- Fix Pass Monitor missing details section

### Version 1.22.2

- Support for importing identities from other password managers
- Avoid importing duplicate aliases during Proton Pass import

### Version 1.22.1

- Account for extra-password in password labels/placeholders
- Support B2B force lock setting
- Fix initial settings possibly mutated when account switching
- Force logout on un-install sequence

### Version 1.21.2

- Improve OTP donut rendering performance

### Version 1.21.0

- Add support for identity item management
- Fix "Exclude from monitoring" shown on non-login items
- Fix auto-scroll issues in item views

### Version 1.20.2

- Fine-tune secure-link views & actions
- Prevent local session tampering via integrity check
- Improve OTP donut rendering performance
- Improve settings page UI
- Fix local settings re-applied after account switch
- Fix B2B external user invite sequence

### Version 1.20.1

- Improved authentication system
- Revamped cookie management to preserve SessionUID

### Version 1.20.0

- Add support for secure-links
- Add support for email/username split on login items
- Fix stale invites being cached

### Version 1.19.2

- Improved offline detection
- Fine-tune password unlocking
- Fix auth refresh triggered on too many unlock attempts

### Version 1.19.1

- Add extra password support
- Fix missing 2FA warning for B2B organizations

### Version 1.18.0

- Allow locking pass with account password
- Enable password lock by default for all new logins
- Support username & email as separate fields for login items
- Take into account username & email in importers & exporter
- Revamp vault picker UI
- Improve connectivity detection
- Improve generic CSV importer : all fields are now optional
- Support dashlane CSV import

### Version 1.17.5

- macOS and Linux desktop apps public release
- Add keyboard shortcuts ctrl/cmd+f to focus on searchbar and ctrl/cmd+n to create a new item

### Version 1.17.4

- Fix incorrect password health display after importing 1k+ items to a vault
- Show upgrade screen when enabling Sentinel in Pass Monitor

### Version 1.17.3

- Pass Monitor minor improvements & bug fixes (translations, data breach counter)
- Allow users with edit permissions to use "move all items" button

### Version 1.17.2

- Pass Monitor release: check for password health, missing 2FA, and data breaches
- Fix cmd+c & cmd+v not working on macOS desktop app

### Version 1.16.7

- Fix generic CSV template file being empty when downloaded from desktop app
- Improve Proton Pass CSV export/import to support importing items in multiple vaults
- Improve generic CSV import to support importing items in multiple vaults
- Improve initial settings hydration
- Fix favicons loading/flickering

### Version 1.16.1

- Add passkey support
- Fix note items preview in items list
- Improve credit-card items UX for free users

### Version 1.15.0

- Add item history management
- Make bulk item selection only trigger on Ctrl/Cmd + click
- Fix empty vault placeholder buttons click area
- Improve items list placeholder UX

### Version 1.14.1

- Proton Pass desktop app on Windows available to all users

### Version 1.14.0

- Early access version of Proton Pass desktop app on Windows for paid users only
