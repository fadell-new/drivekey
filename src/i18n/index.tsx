import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

export const en = {
  'app.name': 'USB KEY',
  'app.tagline': 'Identity Vault',

  'nav.aria': 'Primary navigation',
  'nav.dashboard': 'Overview',
  'nav.addWebsite': 'Add website',
  'nav.registry': 'Website registry',
  'nav.sessions': 'Sessions',
  'nav.vault': 'Vault',
  'nav.security': 'Security',
  'nav.groupWorkspace': 'Workspace',
  'nav.groupVault': 'Vault',

  'topbar.emergency': 'Emergency lock',
  'topbar.language': 'Switch language',
  'topbar.themeToLight': 'Switch to light theme',
  'topbar.themeToDark': 'Switch to dark theme',
  'topbar.menu': 'Open navigation',
  'topbar.skipToMain': 'Skip to main content',

  'status.usb': 'USB key',
  'status.connected': 'Connected',
  'status.disconnected': 'Disconnected',
  'status.vault': 'Vault',
  'status.locked': 'Locked',
  'status.unlocked': 'Unlocked',
  'status.notSetUp': 'Not set up',
  'status.emergencyLocked': 'Emergency locked',
  'status.browser': 'Dedicated browser',
  'status.browserReady': '{name} ready',
  'status.browserMissing': 'No browser found',
  'status.unlockCta': 'Unlock',
  'status.setUpCta': 'Set up',

  'common.cancel': 'Cancel',
  'common.save': 'Save',
  'common.saving': 'Saving…',
  'common.back': 'Back',
  'common.retry': 'Try again',
  'common.close': 'Close',
  'common.edit': 'Edit',
  'common.delete': 'Delete',
  'common.launch': 'Launch',
  'common.loading': 'Loading…',
  'common.optional': 'Optional',
  'common.required': 'Required',
  'common.dismiss': 'Dismiss',
  'common.confirm': 'Confirm',
  'common.never': 'Never',
  'common.notAvailable': '—',
  'common.showPassword': 'Show password',
  'common.hidePassword': 'Hide password',
  'common.copy': 'Copy',

  'runtime.title': 'Desktop runtime required',
  'runtime.body':
    'Open USB KEY through the Tauri desktop app. This browser view has no access to the Vault or the local database.',

  'banner.usbTitle': 'USB key disconnected',
  'banner.usbBody':
    'The Vault was locked and temporary workspaces were cleared. Reconnect the USB key to continue.',
  'banner.emergencyTitle': 'Emergency lock engaged',
  'banner.emergencyBody':
    'The Vault is locked and decrypted workspaces were removed. Unlock with your master password to resume.',
  'banner.desktopTitle': 'No vault backend connected',
  'banner.desktopBody':
    'Commands cannot reach the Rust backend in this view. Run the Tauri app for real Vault operations.',
  'banner.previewTitle': 'Development preview data',
  'banner.previewBody':
    'This is the browser UI harness with simulated responses. It is not connected to a real Vault.',
  'banner.statusErrorTitle': 'Vault status unavailable',

  'vault.passwordLabel': 'Master password',
  'vault.newPasswordLabel': 'Create master password',
  'vault.confirmLabel': 'Confirm master password',
  'vault.show': 'Show password',
  'vault.hide': 'Hide password',
  'vault.unlock': 'Unlock Vault',
  'vault.unlocking': 'Unlocking…',
  'vault.create': 'Create Vault',
  'vault.creating': 'Creating…',
  'vault.unlockTitle': 'Unlock the Vault',
  'vault.unlockSubtitle':
    'Your master password derives the encryption key in memory. It is never stored.',
  'vault.unlockReason': 'Enter your master password to continue.',
  'vault.setupTitle': 'Create your Vault',
  'vault.setupSubtitle':
    'Choose a master password of at least 10 characters. There is no recovery backdoor — if you forget it, encrypted data cannot be recovered.',
  'vault.mismatch': 'The passwords do not match.',
  'vault.tooShort': 'Use at least {n} characters.',
  'vault.strengthLabel': 'Password strength',
  'vault.strength.weak': 'Weak',
  'vault.strength.fair': 'Fair',
  'vault.strength.good': 'Good',
  'vault.strength.strong': 'Strong',
  'vault.emergencyNotice':
    'Emergency lock is active. All temporary workspaces were removed. Unlock with your master password to continue.',
  'vault.working': 'Working…',
  'vault.unlockedToast': 'Vault unlocked.',
  'vault.initializedToast': 'Vault created and unlocked.',
  'vault.lockedToast': 'Vault locked. In-memory key zeroized.',
  'vault.emergencyToast': 'Emergency lock engaged. Workspaces cleared.',
  'vault.title': 'Identity Vault',
  'vault.subtitle':
    'Encrypted storage for credentials and saved browser profiles on this USB key.',
  'vault.setupHeading': 'Set up the Vault',
  'vault.setupBody':
    'Create a master password to start. It derives the encryption key with Argon2id and is never stored anywhere. Losing it means losing access to encrypted credentials and profiles.',
  'vault.unlockHeading': 'Vault is locked',
  'vault.unlockBody':
    'Enter your master password to derive the key in memory. The key is zeroized when you lock, when the USB key is removed, or when USB KEY exits.',
  'vault.emergencyHeading': 'Emergency lock is active',
  'vault.emergencyBody':
    'The Vault is locked and every decrypted browser workspace has been removed. Unlock with your master password to resume.',
  'vault.stats.credentials': 'Stored credentials',
  'vault.stats.profiles': 'Saved profiles',
  'vault.stats.websites': 'Websites',
  'vault.stats.accounts': 'Accounts',
  'vault.crypto.title': 'Cryptography',
  'vault.crypto.kdf': 'Key derivation',
  'vault.crypto.kdfValue': 'Argon2id · {memory} KiB memory · {t} iterations · p={p}',
  'vault.crypto.cipher': 'Encryption',
  'vault.crypto.cipherValue': 'AES-256-GCM · 96-bit random nonce per record · AAD bound to website, account and domain',
  'vault.crypto.key': 'Key handling',
  'vault.crypto.keyValue':
    'Held only in memory while unlocked; zeroized on lock, emergency lock, USB removal and exit. Never written to disk or returned over IPC.',
  'vault.actions.title': 'Vault actions',
  'vault.actions.lock': 'Lock Vault',
  'vault.actions.emergency': 'Emergency lock',
  'vault.actions.emergencyDesc':
    'Locks the Vault, cancels pending authentication and removes every decrypted browser workspace immediately.',
  'vault.actions.clearWorkspaces': 'Clear temporary workspaces',
  'vault.actions.clearWorkspacesDesc':
    'Removes decrypted browser profile files from disk. Encrypted copies in the Vault are kept.',
  'vault.actions.cleared': 'Cleared {count} temporary workspace(s).',
  'vault.actions.locked': 'Vault locked. In-memory key zeroized.',
  'vault.actions.emergencyDone': 'Emergency lock engaged. All workspaces removed.',
  'vault.recovery.title': 'Re-authentication & recovery',
  'vault.recovery.body':
    'If a saved profile is reported unavailable or a stored record cannot be decrypted, re-authenticate in the dedicated browser to create a fresh encrypted profile. A forgotten master password cannot be recovered.',
  'vault.emergencyConfirmTitle': 'Engage emergency lock?',
  'vault.emergencyConfirmBody':
    'This immediately zeroizes the Vault key, cancels pending authentication, closes USB KEY browser windows and removes decrypted workspaces. You will need your master password to unlock again.',
  'vault.emergencyConfirm': 'Engage emergency lock',
  'vault.clearConfirmTitle': 'Clear temporary workspaces?',
  'vault.clearConfirmBody':
    'Decrypted browser profiles are removed from disk and open USB KEY browser windows are closed. Encrypted profiles in the Vault are kept.',
  'vault.clearConfirm': 'Clear workspaces',
  'vault.limits.title': 'What is protected — and what is not',
  'vault.limits.item1':
    'Protected at rest: passwords and browser profile archives, encrypted with AES-256-GCM and bound to their website, account and domain.',
  'vault.limits.item2':
    'Not encrypted: website names, URLs, account labels and session timestamps in the local database.',
  'vault.limits.item3':
    'In use: the dedicated browser needs a plaintext working copy of its profile while open. Workspaces are removed on lock, USB removal, emergency lock and by default on exit.',
  'vault.limits.item4':
    'Clipboard: credential hand-off copies a password to the system clipboard for manual pasting; it is cleared after {seconds} seconds if unchanged.',

  'add.title': 'Add a website',
  'add.editTitle': 'Edit website',
  'add.subtitle':
    'Register a site, choose how you sign in, and store only what the Vault needs.',
  'add.editSubtitle':
    'Update this website’s details, session behaviour and security guardrails.',
  'add.section.website.title': 'Website',
  'add.section.website.desc': 'What you are registering and where it lives.',
  'add.section.account.title': 'Account',
  'add.section.account.desc':
    'Which identity you use on this site and how USB KEY should handle sign-in.',
  'add.section.session.title': 'Session',
  'add.section.session.desc': 'How the dedicated browser profile behaves between visits.',
  'add.section.security.title': 'Security',
  'add.section.security.desc':
    'Guardrails applied before credentials or profiles can be used.',

  'add.field.name': 'Website name',
  'add.field.namePlaceholder': 'e.g. GitHub — Work',
  'add.field.url': 'Website URL',
  'add.field.urlPlaceholder': 'github.com or https://github.com/login',
  'add.field.urlHint':
    'HTTPS is assumed when no scheme is given. Only http and https addresses are accepted.',
  'add.field.inspect': 'Inspect',
  'add.field.inspecting': 'Inspecting…',
  'add.field.domain': 'Domain',
  'add.field.domainHint':
    'Derived from the address. Editing the domain rewrites the URL to that host.',
  'add.field.domainLocked':
    'The domain is locked because credentials or a saved profile exist for this website.',
  'add.field.category': 'Category',
  'add.field.iconUrl': 'Website icon / favicon URL',
  'add.field.iconUrlPlaceholder': 'https://example.com/favicon.ico',
  'add.field.iconUrlHint':
    'Optional HTTPS icon URL. Left empty, USB KEY draws a letter tile from the domain.',
  'add.field.useSuggestedFavicon': 'Use detected favicon',
  'add.field.description': 'Description',
  'add.field.descriptionPlaceholder': 'What this website is used for (optional)',
  'add.inspect.recognized':
    'Recognized in the built-in directory. Suggestions only — a name or favicon is not proof of identity.',
  'add.inspect.notRecognized':
    'Valid address. No directory match, so details were derived from the domain. Check they are right.',
  'add.inspect.normalized': 'Normalized address',
  'add.inspect.idn':
    'Internationalized domain: stored as {punycode}. Confirm it matches the site you expect.',
  'add.inspect.http': 'This address uses plain HTTP and is not encrypted in transit.',

  'add.account.displayName': 'Account display name',
  'add.account.displayNamePlaceholder': 'e.g. Personal or Work account',
  'add.account.username': 'Username or email',
  'add.account.usernamePlaceholder': 'you@example.com',
  'add.account.usernameHint': 'Shown as a label only — this is not a secret.',
  'add.account.description': 'Account description',
  'add.account.descriptionPlaceholder': 'Optional note, e.g. billing owner',
  'add.account.color': 'Account color',
  'add.account.icon': 'Account icon',
  'add.account.color.blue': 'Blue',
  'add.account.color.violet': 'Violet',
  'add.account.color.emerald': 'Emerald',
  'add.account.color.amber': 'Amber',
  'add.account.color.rose': 'Rose',
  'add.account.color.slate': 'Slate',
  'add.account.icon.letter': 'Initial',
  'add.account.icon.user': 'Person',
  'add.account.icon.shield': 'Shield',
  'add.account.icon.star': 'Star',
  'add.account.icon.key': 'Key',
  'add.account.icon.globe': 'Globe',

  'add.auth.legend': 'Authentication method',
  'add.authLockedEdit':
    'Authentication method is fixed after the website is created. Remove the website to choose a different method.',
  'add.auth.browser_session': 'Browser session',
  'add.auth.browser_session.desc':
    'Sign in through USB KEY’s dedicated browser and save the encrypted profile.',
  'add.auth.credential_manager': 'Credential manager',
  'add.auth.credential_manager.desc':
    'Store the password encrypted in the Vault, handed off only on request.',
  'add.auth.passkey': 'Passkey / WebAuthn',
  'add.auth.passkey.desc':
    'Use the platform or hardware authenticator inside the dedicated browser.',
  'add.auth.manual': 'Manual',
  'add.auth.manual.desc':
    'Open the site and sign in yourself each time. No secret is stored.',
  'add.auth.browser_session.panelTitle': 'Dedicated browser session',
  'add.auth.browser_session.panelBody':
    'USB KEY opens the site in a separate dedicated browser profile, using the bundled Firefox Portable runtime when present and falling back to a Chromium-based browser otherwise. You sign in directly with the provider — USB KEY never sees the password, never extracts cookies from other browsers, and never bypasses MFA or device trust.',
  'add.auth.browser_session.point1': 'Dedicated profile per account, separate from your everyday browser',
  'add.auth.browser_session.point2': 'Saved as an AES-256-GCM encrypted archive in the Vault',
  'add.auth.browser_session.point3':
    'Provider session rules still apply on other computers: a saved Firefox profile may keep you signed in where the provider allows it, but the provider may still ask you to verify.',
  'add.auth.credential_manager.panelTitle': 'Encrypted credential',
  'add.auth.credential_manager.panelBody':
    'The password is write-only from this form and is sealed in the Vault. It is never returned to the interface, logged, or submitted automatically.',
  'add.auth.credential_manager.point1': 'Stored only as AES-256-GCM ciphertext bound to this website, account and domain',
  'add.auth.credential_manager.point2': 'Hand-off is an explicit clipboard copy — never silent autofill or auto-submit',
  'add.auth.credential_manager.point3': 'Exact-origin check before any hand-off; allowlisted hosts do not qualify',
  'add.auth.passkey.panelTitle': 'Passkey stays with your authenticator',
  'add.auth.passkey.panelBody':
    'USB KEY does not create, export or copy passkeys. When you open the site, the provider asks your operating system (Windows Hello, Touch ID) or a FIDO2 security key. Compatibility depends on the other computer’s browser, OS and hardware.',
  'add.auth.passkey.point1': 'Nothing secret is stored in the Vault for this method',
  'add.auth.passkey.point2': 'Non-exportable private keys never leave the authenticator',
  'add.auth.passkey.point3': 'Requires a compatible OS, browser and hardware key on each computer',
  'add.auth.manual.panelTitle': 'Manual sign-in',
  'add.auth.manual.panelBody':
    'Useful for sites that do not keep sessions or where you prefer to type credentials yourself. No password is stored and the site still opens in the dedicated browser.',

  'add.credential.password': 'Password',
  'add.credential.newPassword': 'New password',
  'add.credential.placeholder': 'Enter the password to store',
  'add.credential.replacePlaceholder': 'Leave blank to keep the stored password',
  'add.credential.hint': 'Write-only. Encrypted in the Vault only while it is unlocked.',
  'add.credential.keepStored': 'A password is already stored. Enter a new one only to replace it.',
  'add.credential.unlockNeeded': 'The Vault is locked. Unlock it before saving this credential.',
  'add.credential.unlockNow': 'Unlock Vault',
  'add.credential.ready': 'Vault unlocked — the password will be encrypted when you save.',
  'add.credential.strength.weak': 'Weak',
  'add.credential.strength.fair': 'Fair',
  'add.credential.strength.good': 'Good',
  'add.credential.strength.strong': 'Strong',

  'add.session.autoOpen': 'Auto-open website',
  'add.session.autoOpenDesc': 'Show this website in Quick launch on the overview.',
  'add.session.availability': 'Session availability',
  'add.session.availabilityDesc':
    'What USB KEY knows locally. The provider’s remote session validity is unknown.',
  'add.session.availability.unknown': 'Unknown',
  'add.session.availability.pending': 'Authentication pending',
  'add.session.availability.available': 'Profile saved locally',
  'add.session.availability.unavailable': 'Unavailable',
  'add.session.availability.expired': 'Expired',
  'add.session.lastAuth': 'Last authentication',
  'add.session.lastAuthDesc': 'Recorded when a browser profile is saved to the Vault.',
  'add.session.lastAuthNone': 'Not yet authenticated through USB KEY',
  'add.session.profile': 'Browser profile association',
  'add.session.profileDesc': 'The encrypted profile created when authentication completes.',
  'add.session.profileNone': 'Not created yet — created when authentication completes',
  'add.session.profileExisting': 'Associated profile {id}…',
  'add.session.persistence': 'Save browser profile in the Vault',
  'add.session.persistenceDesc':
    'Keeps an encrypted copy of the dedicated profile so it can be restored on compatible computers. The provider may still ask you to sign in again.',
  'add.session.reauth': 'Re-authentication reminder',
  'add.session.reauthDesc':
    'Remind you when a saved profile is reported unavailable. USB KEY cannot detect provider-side expiry.',
  'add.session.note':
    'Local profile persistence is not the same as an active session at the provider. USB KEY never invents expiry timestamps.',

  'add.security.requireUnlock': 'Require Vault unlock',
  'add.security.requireUnlockDesc':
    'The Vault must be unlocked before this website can launch — even without a stored profile.',
  'add.security.requireAuth': 'Require authentication before autofill',
  'add.security.requireAuthDesc':
    'Re-enter your master password each time a stored credential is handed off.',
  'add.security.allowlist': 'Domain allowlist',
  'add.security.allowlistDesc':
    'Extra hostnames USB KEY’s validation layer trusts for sign-in redirects, for example accounts.google.com or *.okta.com. The policy is stored here and applied by USB KEY’s redirect validator; the external dedicated browser performs its own navigation. This site’s own origin is always allowed; other subdomains are not implicit.',
  'add.security.allowlistPlaceholder': 'hostname or *.domain.com',
  'add.security.allowlistAdd': 'Add',
  'add.security.allowlistEmpty': 'No extra domains. Only the registered origin is allowed.',
  'add.security.allowlistRemove': 'Remove {domain}',
  'add.security.allowlistHint': 'Press Enter or comma to add. Wildcards must look like *.domain.com.',
  'add.security.allowlistLimit': '{count}/{max} entries',
  'add.security.https': 'Enforce HTTPS',
  'add.security.httpsDesc':
    'Reject plain HTTP for this website. Only turn this off for a legacy site that cannot use TLS.',
  'add.security.httpsWarning':
    'HTTPS enforcement is off. Traffic and future profile data for this site rely on an insecure connection.',
  'add.security.disableAutofill': 'Disable credential autofill',
  'add.security.disableAutofillDesc':
    'Blocks credential hand-off for this website even if a password is stored.',
  'add.security.clearWorkspace': 'Clear temporary workspace on exit',
  'add.security.clearWorkspaceDesc':
    'Remove the decrypted browser workspace when USB KEY closes or locks.',

  'preview.title': 'Live preview',
  'preview.live': 'Live',
  'preview.normalizedUrl': 'Normalized URL',
  'preview.domain': 'Domain',
  'preview.account': 'Account',
  'preview.authentication': 'Authentication',
  'preview.security': 'Security',
  'preview.httpWarning': 'HTTP — not secure',
  'preview.notSet': 'Not set',
  'preview.accountPlaceholder': 'Account name',
  'preview.invalidUrl': 'Enter a valid URL to see it normalized',
  'preview.posture': 'Security posture',
  'preview.check.https': 'HTTPS enforced',
  'preview.check.httpsOff': 'HTTPS not enforced',
  'preview.check.unlock': 'Vault unlock required',
  'preview.check.unlockOff': 'Vault unlock optional',
  'preview.check.allowlistOne': '{count} allowlisted domain',
  'preview.check.allowlistOther': '{count} allowlisted domains',
  'preview.check.autofillDisabled': 'Credential hand-off disabled',
  'preview.check.autofillRestricted': 'Hand-off needs master password',
  'preview.check.clearWorkspace': 'Workspace cleared on exit',
  'preview.check.persistence': 'Profile saved in Vault',
  'preview.check.persistenceOff': 'Profile not persisted',
  'preview.disclaimer':
    'Preview only. A name, favicon or domain is not proof of identity — check the normalized origin.',
  'preview.vault': 'Vault',
  'preview.vaultUnlocked': 'Unlocked — secrets can be sealed',
  'preview.vaultLocked': 'Locked — unlock before saving a password',
  'preview.vaultNotSet': 'Not set up — create a master password first',
  'preview.openVault': 'Open Vault',

  'add.save': 'Save website',
  'add.saveEdit': 'Save changes',
  'add.saving': 'Saving…',
  'add.cancel': 'Cancel',
  'add.actionsNote':
    'Secrets go straight to the encrypted Vault; ordinary metadata stays in the local registry.',
  'add.success.title': 'Website saved',
  'add.success.body': '{name} is now registered in your Website Registry.',
  'add.success.editBody': 'Your changes to {name} were saved.',
  'add.success.addAnother': 'Add another website',
  'add.success.viewRegistry': 'View in registry',
  'add.success.launchNow': 'Launch now',
  'add.success.nextBrowser':
    'Next: open the site and sign in through the dedicated browser. When you finish, save the encrypted profile from Sessions.',
  'add.success.nextOther':
    'You can launch the site any time from the registry or the overview.',
  'add.error.title': 'Could not save the website',
  'add.error.retry': 'Try again',
  'add.vaultBanner': 'The Vault is locked. Unlock it to store the password securely.',
  'add.vaultBannerAction': 'Unlock Vault',
  'add.usbBanner': 'USB key disconnected. Reconnect it to continue.',
  'add.status.issues': '{count} field issue(s)',
  'add.status.ready': 'Ready to save',
  'add.status.saving': 'Saving…',
  'add.validationSummary': 'Fix the highlighted fields and try again.',
  'add.editPasswordStored': 'Credential stored in the Vault.',

  'category.productivity': 'Productivity',
  'category.developer': 'Developer',
  'category.finance': 'Finance',
  'category.social': 'Social',
  'category.shopping': 'Shopping',
  'category.entertainment': 'Entertainment',
  'category.education': 'Education',
  'category.government': 'Government',
  'category.healthcare': 'Healthcare',
  'category.other': 'Other',

  'auth.short.browser_session': 'Browser session',
  'auth.short.credential_manager': 'Credential',
  'auth.short.passkey': 'Passkey',
  'auth.short.manual': 'Manual',

  'registry.title': 'Website Registry',
  'registry.subtitle':
    'Every registered website, its accounts and the last known local profile state.',
  'registry.add': 'Add website',
  'registry.searchLabel': 'Search websites',
  'registry.searchPlaceholder': 'Search name, domain or account…',
  'registry.filterLabel': 'Filter by category',
  'registry.filterAll': 'All categories',
  'registry.emptyTitle': 'No websites registered yet',
  'registry.emptyBody':
    'Add your first website to choose how USB KEY handles its sign-in and browser profile.',
  'registry.emptyAction': 'Add a website',
  'registry.noResults': 'No websites match your search.',
  'registry.accountCountOne': '{count} account',
  'registry.accountCountOther': '{count} accounts',
  'registry.profileSaved': 'Profile saved',
  'registry.noProfile': 'No saved profile',
  'registry.noAccount': 'No account',
  'registry.launch': 'Launch',
  'registry.reauth': 'Sign in / re-auth',
  'registry.saveProfile': 'Save profile',
  'registry.edit': 'Edit',
  'registry.delete': 'Delete',
  'registry.deleteTitle': 'Delete {name}?',
  'registry.deleteBody':
    'This removes the website, its accounts, any stored credential and any saved browser profiles. This cannot be undone.',
  'registry.deleteConfirm': 'Delete website',
  'registry.deleting': 'Deleting…',
  'registry.launching': 'Opening…',
  'registry.countLabel': '{count} of {total} websites',
  'registry.launchedToast': 'Opened {name} in the dedicated browser.',
  'registry.authStartedToast':
    'Dedicated browser opened. Sign in, close the window, then save the profile from Sessions.',
  'registry.profileSavedToast': 'Encrypted profile saved for {name}.',
  'registry.deletedToast': 'Deleted {name}.',
  'registry.vaultLockedHint': 'Unlock the Vault to use a saved profile or hand off credentials.',

  'sessions.title': 'Sessions',
  'sessions.subtitle':
    'Local profile state for each account. A saved profile does not guarantee the provider session is still valid on another computer.',
  'sessions.disclaimer':
    'USB KEY cannot see the provider’s session expiry. “Profile saved locally” means an encrypted browser profile exists in the Vault; the provider may still ask you to sign in again.',
  'sessions.emptyTitle': 'No accounts yet',
  'sessions.emptyBody': 'Accounts appear here once you add a website.',
  'sessions.emptyAction': 'Add a website',
  'sessions.colAccount': 'Account',
  'sessions.colAvailability': 'Availability',
  'sessions.colLastAuth': 'Last authenticated',
  'sessions.colLastChecked': 'Last checked',
  'sessions.colProfile': 'Profile',
  'sessions.colActions': 'Actions',
  'sessions.profileNone': 'None',
  'sessions.profileValue': 'Profile {id}',
  'sessions.providerUnknown': 'Provider expiry unknown',
  'sessions.copyPassword': 'Copy password',
  'sessions.copyTitle': 'Copy password to clipboard',
  'sessions.copyBody':
    'The password for {account} will be copied for the exact origin {origin}. Paste it yourself — USB KEY never fills or submits forms. The clipboard is cleared after 30 seconds if unchanged.',
  'sessions.copySubmit': 'Copy password',
  'sessions.copySuccess':
    'Password copied to the clipboard. Paste it into the sign-in page; it clears in 30 seconds if unchanged.',
  'sessions.launch': 'Launch',
  'sessions.reauth': 'Re-authenticate',
  'sessions.saveProfile': 'Save profile',
  'sessions.markUnavailable': 'Mark unavailable',
  'sessions.working': 'Working…',
  'sessions.savedToast': 'Profile saved and encrypted for {name}.',
  'sessions.reauthToast': 'Dedicated browser opened for {name}.',
  'sessions.launchedToast': 'Opened {name} in the dedicated browser.',
  'sessions.markedToast': 'Marked {name} as unavailable. Re-authenticate to refresh the profile.',
  'sessions.lockedToast': 'Unlock the Vault to launch or save a browser profile.',
  'sessions.saveHint':
    'Sign in in the dedicated browser, close its window, then save the profile here.',
  'sessions.pendingBanner':
    '{name}: browser session pending — finish signing in, close the browser window, then save the profile.',
  'sessions.availability.unknown': 'Unknown',
  'sessions.availability.pending': 'Pending',
  'sessions.availability.available': 'Profile saved locally',
  'sessions.availability.unavailable': 'Unavailable',
  'sessions.availability.expired': 'Expired',
  'sessions.availabilityDesc.unknown': 'Not checked yet',
  'sessions.availabilityDesc.pending': 'Dedicated browser opened — save the profile when done',
  'sessions.availabilityDesc.available': 'Encrypted profile saved; provider session unknown',
  'sessions.availabilityDesc.unavailable': 'Reported unavailable — re-authenticate to refresh',
  'sessions.availabilityDesc.expired': 'Reported expired — re-authenticate to refresh',

  'dashboard.title': 'Overview',
  'dashboard.subtitle':
    'Website identities, saved profiles and the state of your Vault on this USB key.',
  'dashboard.metric.websites': 'Websites',
  'dashboard.metric.accounts': 'Accounts',
  'dashboard.metric.profiles': 'Saved profiles',
  'dashboard.metric.profilesHint': 'encrypted locally in the Vault',
  'dashboard.metric.vault': 'Vault',
  'dashboard.metric.vaultUnlocked': 'Unlocked',
  'dashboard.metric.vaultLocked': 'Locked',
  'dashboard.metric.vaultNotSet': 'Not set up',
  'dashboard.metric.vaultEmergency': 'Emergency locked',
  'dashboard.quick.title': 'Quick launch',
  'dashboard.quick.subtitle': 'Websites with “Auto-open website” enabled.',
  'dashboard.quick.empty':
    'Nothing here yet. Turn on “Auto-open website” for a site, or open the Website Registry.',
  'dashboard.quick.launch': 'Launch',
  'dashboard.attention.title': 'Needs attention',
  'dashboard.attention.allGood': 'Everything needed to launch and protect sites looks ready.',
  'dashboard.attention.vaultLocked':
    'The Vault is locked — unlock it to use saved profiles and credential hand-off.',
  'dashboard.attention.vaultNotSet':
    'The Vault is not set up — create a master password to store credentials or save browser profiles.',
  'dashboard.attention.usb':
    'USB key disconnected — protected data stays locked until the volume returns.',
  'dashboard.attention.emergency':
    'Emergency lock is active — unlock with your master password to resume.',
  'dashboard.attention.browser':
    'No Firefox Portable or Chromium-based browser detected — the dedicated browser cannot launch.',
  'dashboard.attention.unavailable':
    '{count} saved profile(s) were reported unavailable and need re-authentication.',
  'dashboard.recent.title': 'Registered websites',
  'dashboard.recent.empty': 'No websites yet. Start by adding the first one.',
  'dashboard.recent.viewAll': 'Open Website Registry',
  'dashboard.addFirst': 'Add your first website',
  'dashboard.unlock': 'Unlock Vault',

  'security.title': 'Security',
  'security.subtitle': 'How USB KEY constrains this feature — and where its limits are.',
  'security.posture.title': 'Registered website posture',
  'security.posture.subtitle': 'How many registered websites use each guardrail.',
  'security.posture.https': 'HTTPS enforced',
  'security.posture.unlock': 'Vault unlock required to launch',
  'security.posture.authBefore': 'Re-auth before credential hand-off',
  'security.posture.autofillDisabled': 'Credential hand-off disabled',
  'security.posture.allowlists': 'Sites with allowlisted redirect hosts',
  'security.posture.persistence': 'Profile persistence enabled',
  'security.posture.of': '{count} of {total}',
  'security.posture.empty': 'No websites registered yet — posture appears once you add one.',
  'security.browser.title': 'Dedicated browser',
  'security.browser.available':
    '{name} was found. USB KEY launches it with a separate profile directory per account.',
  'security.browser.missing':
    'No Firefox Portable or Chromium-based browser found. Set up Firefox Portable in the browsers/firefox folder next to usb-key.exe, install Edge, Chrome, Brave or Chromium, or set USBKEY_BROWSER_PATH.',
  'security.threats.title': 'Threat model & limitations',
  'security.threats.item1':
    'No MFA bypass: USB KEY opens the real website; the provider’s MFA and device-trust checks still apply.',
  'security.threats.item2':
    'No cookie extraction: cookies come only from USB KEY’s own dedicated browser workspace, never from your everyday browser.',
  'security.threats.item3':
    'No silent autofill or auto-submit: credentials are never sent to a page automatically. Hand-off is an explicit clipboard copy after exact-origin validation and re-authentication.',
  'security.threats.item4':
    'Phishing and homographs: exact-origin matching, strict hostname allowlists with label boundaries, IP/local-host rejection, and rejection of domains mixing Latin with Cyrillic or Greek.',
  'security.threats.item5':
    'Passkeys are never exported or copied by USB KEY; non-exportable keys stay with the OS or hardware authenticator.',
  'security.threats.item6':
    'Remote session validity is unknown: a saved profile may still be rejected or expire at the provider, and USB KEY never invents expiry dates.',
  'security.threats.item7':
    'Compromised host: malware, keyloggers or a modified OS can capture passwords, clipboard contents or decrypted workspace files while the Vault is unlocked. This protects data at rest, not a compromised computer.',
  'security.threats.item8':
    'No recovery backdoor: a forgotten master password means encrypted credentials and profiles cannot be recovered.',

  'errors.url_required': 'Enter a website address.',
  'errors.invalid_url': 'This is not a valid website address.',
  'errors.unsupported_scheme':
    'Only http and https addresses are supported. javascript:, data:, file: and other schemes are blocked.',
  'errors.credentials_in_url': 'Remove the username or password from the address.',
  'errors.missing_host': 'The address is missing a host name.',
  'errors.ip_address_not_allowed':
    'IP addresses are not allowed. Register a domain name instead.',
  'errors.local_host_not_allowed':
    'Local or single-label host names are not allowed. Use a public domain name.',
  'errors.invalid_domain': 'Enter a valid domain name, for example example.com.',
  'errors.homograph_suspected':
    'This domain mixes scripts that can be confused with other sites (homograph risk).',
  'errors.https_required': 'HTTPS is required. Use an https:// address.',
  'errors.redirect_blocked':
    'The redirect target is outside this website’s origin and domain allowlist.',
  'errors.name_required': 'Enter a website name.',
  'errors.name_length': 'Website name must be between 2 and 80 characters.',
  'errors.description_too_long': 'Description must be 280 characters or fewer.',
  'errors.description_invalid': 'Description contains unsupported characters.',
  'errors.icon_url_too_long': 'Icon URL is too long.',
  'errors.allowlist_too_long': 'Domain allowlist can contain at most 50 entries.',
  'errors.invalid_allowlist_entry': 'An allowlist entry is not a valid hostname.',
  'errors.duplicate_website': 'This website is already registered.',
  'errors.validation_failed': 'Some details need your attention before saving.',
  'errors.duplicate_account':
    'An account with this username and authentication method already exists for this website.',
  'errors.domain_locked':
    'The website address cannot be changed while encrypted credentials or a saved profile exist for it.',
  'errors.account_name_required': 'Enter an account display name.',
  'errors.account_name_length': 'Account display name must be between 2 and 60 characters.',
  'errors.username_required': 'Enter the username or email used for this account.',
  'errors.username_too_long': 'Username or email must be 254 characters or fewer.',
  'errors.username_invalid': 'Username contains unsupported characters.',
  'errors.account_description_too_long': 'Account description must be 160 characters or fewer.',
  'errors.account_description_invalid': 'Account description contains unsupported characters.',
  'errors.invalid_account_color': 'Choose a supported account color.',
  'errors.invalid_account_icon': 'Choose a supported account icon.',
  'errors.credential_required': 'Enter the password to store in the encrypted Vault.',
  'errors.credential_unexpected':
    'A stored password is only supported for Credential Manager accounts.',
  'errors.credential_too_long': 'Password must be 512 characters or fewer.',
  'errors.vault_locked': 'The Vault is locked. Unlock it with your master password to continue.',
  'errors.vault_not_initialized': 'The Vault has not been set up yet.',
  'errors.vault_already_initialized': 'The Vault is already set up. Unlock it instead.',
  'errors.invalid_master_password': 'That master password is not correct.',
  'errors.weak_master_password': 'Master password must be at least 10 characters.',
  'errors.recovery_required':
    'Stored Vault data could not be used. It may be corrupted, belong to another account, or be a browser profile created by a different browser. Re-authenticate to create a new encrypted copy.',
  'errors.usb_disconnected':
    'The USB key has been disconnected. Reconnect it and unlock the Vault.',
  'errors.browser_unavailable':
    'No dedicated browser was found. Set up Firefox Portable in the browsers/firefox folder next to usb-key.exe, install Edge, Chrome, Brave or Chromium, or set USBKEY_BROWSER_PATH.',
  'errors.launch_failed': 'The dedicated browser could not be started.',
  'errors.authentication_required':
    'Start authentication in the dedicated browser first, then close it and save the profile.',
  'errors.profile_empty':
    'The dedicated browser workspace has no profile data yet. Sign in first, close the browser window, then save again.',
  'errors.profile_in_use':
    'The dedicated browser is still using a profile file. Close its window, then save the profile again.',
  'errors.profile_too_large': 'The browser profile exceeds the 512 MB / 20,000 file Vault limit.',
  'errors.profile_read_failed':
    'The browser profile could not be read. Close the dedicated browser window and try again.',
  'errors.profile_restore_failed':
    'The saved browser profile could not be written to the workspace. Close the dedicated browser window and try again.',
  'errors.session_persistence_disabled':
    'Session persistence is disabled for this website. Enable it before saving a profile.',
  'errors.unsupported_auth_type': 'This action is not available for this authentication method.',
  'errors.autofill_disabled':
    'Credential hand-off is disabled for this website in its security settings.',
  'errors.credential_not_applicable': 'This account does not use the Credential Manager.',
  'errors.origin_mismatch':
    'Credentials can only be handed off on the exact registered website origin.',
  'errors.reauth_required':
    'Re-enter your master password to authorise this credential hand-off.',
  'errors.credential_missing': 'No password is stored for this account.',
  'errors.clipboard_unavailable':
    'The system clipboard is not available, so the credential could not be handed off.',
  'errors.website_not_found': 'That website is no longer registered.',
  'errors.account_not_found': 'That account no longer exists.',
  'errors.last_account':
    'A website must keep at least one account. Remove the whole website instead.',
  'errors.database_error': 'The local vault database could not complete the request.',
  'errors.storage_unavailable':
    'The local vault data could not be opened on this volume. Check the USB key or permissions.',
  'errors.vault_error': 'The Vault could not complete a cryptographic operation.',
  'errors.vault_unavailable': 'The Vault is temporarily unavailable. Try again.',
  'errors.workspace_error': 'The dedicated browser workspace could not be prepared.',
  'errors.invalid_input': 'Some input is not valid. Check the form and try again.',
  'errors.name_invalid': 'Website name contains unsupported characters.',
  'errors.account_name_invalid': 'Account display name contains unsupported characters.',
  'errors.icon_domain_mismatch': "Icon URL must be hosted on this website's own domain.",
  'errors.insecure_origin':
    'Credential hand-off is disabled for websites that do not use HTTPS.',
  'errors.wipe_failed':
    'Temporary browser workspaces could not be removed. Close any open USB KEY browser windows and try again.',
  'errors.profile_encode_failed':
    'The browser profile contains entries that cannot be stored portably in the Vault.',
  'errors.unknown': 'Something went wrong. Please try again.',
} as const;

export type I18nKey = keyof typeof en;

export const th: Record<I18nKey, string> = {
  'app.name': 'USB KEY',
  'app.tagline': 'คลังข้อมูลตัวตน',

  'nav.aria': 'เมนูหลัก',
  'nav.dashboard': 'ภาพรวม',
  'nav.addWebsite': 'เพิ่มเว็บไซต์',
  'nav.registry': 'ทะเบียนเว็บไซต์',
  'nav.sessions': 'เซสชัน',
  'nav.vault': 'ห้องนิรภัย',
  'nav.security': 'ความปลอดภัย',
  'nav.groupWorkspace': 'พื้นที่ทำงาน',
  'nav.groupVault': 'ห้องนิรภัย',

  'topbar.emergency': 'ล็อกฉุกเฉิน',
  'topbar.language': 'สลับภาษา',
  'topbar.themeToLight': 'สลับเป็นธีมสว่าง',
  'topbar.themeToDark': 'สลับเป็นธีมมืด',
  'topbar.menu': 'เปิดเมนูนำทาง',
  'topbar.skipToMain': 'ข้ามไปยังเนื้อหาหลัก',

  'status.usb': 'แฟลชไดรฟ์',
  'status.connected': 'เชื่อมต่ออยู่',
  'status.disconnected': 'ตัดการเชื่อมต่อ',
  'status.vault': 'ห้องนิรภัย',
  'status.locked': 'ล็อกอยู่',
  'status.unlocked': 'ปลดล็อกแล้ว',
  'status.notSetUp': 'ยังไม่ได้ตั้งค่า',
  'status.emergencyLocked': 'ล็อกฉุกเฉิน',
  'status.browser': 'เบราว์เซอร์เฉพาะ',
  'status.browserReady': '{name} พร้อมใช้งาน',
  'status.browserMissing': 'ไม่พบเบราว์เซอร์',
  'status.unlockCta': 'ปลดล็อก',
  'status.setUpCta': 'ตั้งค่า',

  'common.cancel': 'ยกเลิก',
  'common.save': 'บันทึก',
  'common.saving': 'กำลังบันทึก…',
  'common.back': 'ย้อนกลับ',
  'common.retry': 'ลองอีกครั้ง',
  'common.close': 'ปิด',
  'common.edit': 'แก้ไข',
  'common.delete': 'ลบ',
  'common.launch': 'เปิดใช้งาน',
  'common.loading': 'กำลังโหลด…',
  'common.optional': 'ไม่บังคับ',
  'common.required': 'จำเป็น',
  'common.dismiss': 'ปิดข้อความ',
  'common.confirm': 'ยืนยัน',
  'common.never': 'ไม่เคย',
  'common.notAvailable': '—',
  'common.showPassword': 'แสดงรหัสผ่าน',
  'common.hidePassword': 'ซ่อนรหัสผ่าน',
  'common.copy': 'คัดลอก',

  'runtime.title': 'ต้องใช้งานผ่านแอปเดสก์ท็อป',
  'runtime.body':
    'เปิด USB KEY ผ่านแอป Tauri บนเดสก์ท็อป หน้าต่างเบราว์เซอร์นี้ไม่สามารถเข้าถึงห้องนิรภัยหรือฐานข้อมูลในเครื่องได้',

  'banner.usbTitle': 'แฟลชไดรฟ์ถูกถอดออก',
  'banner.usbBody':
    'ห้องนิรภัยถูกล็อกและล้างพื้นที่ทำงานชั่วคราวแล้ว เชื่อมต่อแฟลชไดรฟ์อีกครั้งเพื่อใช้งานต่อ',
  'banner.emergencyTitle': 'เปิดโหมดล็อกฉุกเฉินแล้ว',
  'banner.emergencyBody':
    'ห้องนิรภัยถูกล็อกและลบไฟล์ทำงานที่ถอดรหัสแล้วทั้งหมด ปลดล็อกด้วยรหัสผ่านหลักเพื่อใช้งานต่อ',
  'banner.desktopTitle': 'ไม่ได้เชื่อมต่อระบบหลังบ้านของห้องนิรภัย',
  'banner.desktopBody':
    'คำสั่งไม่สามารถไปถึง Rust backend ได้ในมุมมองนี้ กรุณาเรียกใช้แอป Tauri สำหรับการทำงานกับห้องนิรภัยจริง',
  'banner.previewTitle': 'ข้อมูลตัวอย่างสำหรับนักพัฒนา',
  'banner.previewBody':
    'นี่คือหน้าจอทดสอบในเบราว์เซอร์ที่จำลองผลลัพธ์ ไม่ได้เชื่อมต่อกับห้องนิรภัยจริง',
  'banner.statusErrorTitle': 'ไม่สามารถอ่านสถานะห้องนิรภัยได้',

  'vault.passwordLabel': 'รหัสผ่านหลัก',
  'vault.newPasswordLabel': 'สร้างรหัสผ่านหลัก',
  'vault.confirmLabel': 'ยืนยันรหัสผ่านหลัก',
  'vault.show': 'แสดงรหัสผ่าน',
  'vault.hide': 'ซ่อนรหัสผ่าน',
  'vault.unlock': 'ปลดล็อกห้องนิรภัย',
  'vault.unlocking': 'กำลังปลดล็อก…',
  'vault.create': 'สร้างห้องนิรภัย',
  'vault.creating': 'กำลังสร้าง…',
  'vault.unlockTitle': 'ปลดล็อกห้องนิรภัย',
  'vault.unlockSubtitle':
    'รหัสผ่านหลักจะใช้สร้างกุญแจเข้ารหัสในหน่วยความจำเท่านั้น ไม่มีการบันทึกไว้ที่ใด',
  'vault.unlockReason': 'กรอกรหัสผ่านหลักเพื่อดำเนินการต่อ',
  'vault.setupTitle': 'สร้างห้องนิรภัยของคุณ',
  'vault.setupSubtitle':
    'ตั้งรหัสผ่านหลักอย่างน้อย 10 ตัวอักษร ไม่มีช่องทางกู้คืน — หากลืมรหัสผ่าน ข้อมูลที่เข้ารหัสจะกู้คืนไม่ได้',
  'vault.mismatch': 'รหัสผ่านทั้งสองช่องไม่ตรงกัน',
  'vault.tooShort': 'ใช้อย่างน้อย {n} ตัวอักษร',
  'vault.strengthLabel': 'ความแข็งแรงของรหัสผ่าน',
  'vault.strength.weak': 'อ่อน',
  'vault.strength.fair': 'พอใช้',
  'vault.strength.good': 'ดี',
  'vault.strength.strong': 'แข็งแรง',
  'vault.emergencyNotice':
    'โหมดล็อกฉุกเฉินทำงานอยู่และลบพื้นที่ทำงานชั่วคราวทั้งหมดแล้ว ปลดล็อกด้วยรหัสผ่านหลักเพื่อดำเนินการต่อ',
  'vault.working': 'กำลังทำงาน…',
  'vault.unlockedToast': 'ปลดล็อกห้องนิรภัยแล้ว',
  'vault.initializedToast': 'สร้างและปลดล็อกห้องนิรภัยแล้ว',
  'vault.lockedToast': 'ล็อกห้องนิรภัยแล้ว ล้างกุญแจในหน่วยความจำเรียบร้อย',
  'vault.emergencyToast': 'เปิดโหมดล็อกฉุกเฉินแล้ว ล้างพื้นที่ทำงานเรียบร้อย',
  'vault.title': 'คลังข้อมูลตัวตน',
  'vault.subtitle':
    'พื้นที่เข้ารหัสสำหรับรหัสผ่านและโปรไฟล์เบราว์เซอร์ที่บันทึกไว้บนแฟลชไดรฟ์นี้',
  'vault.setupHeading': 'ตั้งค่าห้องนิรภัย',
  'vault.setupBody':
    'สร้างรหัสผ่านหลักเพื่อเริ่มต้น ระบบจะสร้างกุญแจด้วย Argon2id และไม่บันทึกรหัสผ่านไว้ที่ใด หากลืมรหัสผ่านจะไม่สามารถเข้าถึงข้อมูลที่เข้ารหัสได้',
  'vault.unlockHeading': 'ห้องนิรภัยถูกล็อกอยู่',
  'vault.unlockBody':
    'กรอกรหัสผ่านหลักเพื่อสร้างกุญแจในหน่วยความจำ กุญแจจะถูกล้างเมื่อล็อก ถอดแฟลชไดรฟ์ หรือปิดโปรแกรม',
  'vault.emergencyHeading': 'โหมดล็อกฉุกเฉินทำงานอยู่',
  'vault.emergencyBody':
    'ห้องนิรภัยถูกล็อกและลบพื้นที่ทำงานของเบราว์เซอร์ที่ถอดรหัสแล้วทั้งหมด ปลดล็อกด้วยรหัสผ่านหลักเพื่อใช้งานต่อ',
  'vault.stats.credentials': 'รหัสผ่านที่เก็บไว้',
  'vault.stats.profiles': 'โปรไฟล์ที่บันทึกไว้',
  'vault.stats.websites': 'เว็บไซต์',
  'vault.stats.accounts': 'บัญชี',
  'vault.crypto.title': 'วิทยาการเข้ารหัส',
  'vault.crypto.kdf': 'การสร้างกุญแจ',
  'vault.crypto.kdfValue': 'Argon2id · หน่วยความจำ {memory} KiB · วน {t} รอบ · p={p}',
  'vault.crypto.cipher': 'การเข้ารหัส',
  'vault.crypto.cipherValue':
    'AES-256-GCM · nonce สุ่ม 96 บิตต่อรายการ · ผูก AAD กับเว็บไซต์ บัญชี และโดเมน',
  'vault.crypto.key': 'การจัดการกุญแจ',
  'vault.crypto.keyValue':
    'เก็บในหน่วยความจำเฉพาะตอนปลดล็อก และล้างทิ้งเมื่อล็อก ล็อกฉุกเฉิน ถอดแฟลชไดรฟ์ หรือปิดโปรแกรม ไม่เคยเขียนลงดิสก์หรือส่งกลับผ่าน IPC',
  'vault.actions.title': 'จัดการห้องนิรภัย',
  'vault.actions.lock': 'ล็อกห้องนิรภัย',
  'vault.actions.emergency': 'ล็อกฉุกเฉิน',
  'vault.actions.emergencyDesc':
    'ล็อกห้องนิรภัย ยกเลิกการยืนยันตัวตนที่ค้างอยู่ และลบพื้นที่ทำงานของเบราว์เซอร์ที่ถอดรหัสแล้วทันที',
  'vault.actions.clearWorkspaces': 'ล้างพื้นที่ทำงานชั่วคราว',
  'vault.actions.clearWorkspacesDesc':
    'ลบไฟล์โปรไฟล์เบราว์เซอร์ที่ถอดรหัสแล้วออกจากดิสก์ โดยยังเก็บสำเนาที่เข้ารหัสในห้องนิรภัยไว้',
  'vault.actions.cleared': 'ล้างพื้นที่ทำงานชั่วคราวแล้ว {count} แห่ง',
  'vault.actions.locked': 'ล็อกห้องนิรภัยและล้างกุญแจในหน่วยความจำแล้ว',
  'vault.actions.emergencyDone': 'เปิดโหมดล็อกฉุกเฉินและลบพื้นที่ทำงานทั้งหมดแล้ว',
  'vault.recovery.title': 'การยืนยันตัวตนใหม่และการกู้คืน',
  'vault.recovery.body':
    'หากโปรไฟล์ที่บันทึกไว้ถูกระบุว่าใช้งานไม่ได้ หรือไม่สามารถถอดรหัสข้อมูลที่เก็บไว้ได้ ให้ยืนยันตัวตนใหม่ในเบราว์เซอร์เฉพาะเพื่อสร้างโปรไฟล์ที่เข้ารหัสใหม่ รหัสผ่านหลักที่ลืมแล้วไม่สามารถกู้คืนได้',
  'vault.emergencyConfirmTitle': 'เปิดโหมดล็อกฉุกเฉินหรือไม่?',
  'vault.emergencyConfirmBody':
    'การดำเนินการนี้จะล้างกุญแจในห้องนิรภัยทันที ยกเลิกการยืนยันตัวตนที่ค้างอยู่ ปิดหน้าต่างเบราว์เซอร์ของ USB KEY และลบพื้นที่ทำงานที่ถอดรหัสแล้ว คุณจะต้องใช้รหัสผ่านหลักเพื่อปลดล็อกอีกครั้ง',
  'vault.emergencyConfirm': 'เปิดโหมดล็อกฉุกเฉิน',
  'vault.clearConfirmTitle': 'ล้างพื้นที่ทำงานชั่วคราวหรือไม่?',
  'vault.clearConfirmBody':
    'โปรไฟล์เบราว์เซอร์ที่ถอดรหัสแล้วจะถูกลบออกจากดิสก์ และหน้าต่างเบราว์เซอร์ของ USB KEY ที่เปิดอยู่จะถูกปิด โปรไฟล์ที่เข้ารหัสในห้องนิรภัยยังคงอยู่',
  'vault.clearConfirm': 'ล้างพื้นที่ทำงาน',
  'vault.limits.title': 'สิ่งที่ได้รับการปกป้อง — และสิ่งที่ไม่ได้',
  'vault.limits.item1':
    'ป้องกันขณะเก็บ: รหัสผ่านและไฟล์โปรไฟล์เบราว์เซอร์เข้ารหัสด้วย AES-256-GCM ผูกกับเว็บไซต์ บัญชี และโดเมน',
  'vault.limits.item2':
    'ไม่ได้เข้ารหัส: ชื่อเว็บไซต์ URL ชื่อบัญชี และเวลาเซสชันในฐานข้อมูลท้องถิ่น',
  'vault.limits.item3':
    'ขณะใช้งาน: เบราว์เซอร์เฉพาะต้องใช้ไฟล์โปรไฟล์แบบถอดรหัสระหว่างเปิดอยู่ ระบบจะลบพื้นที่ทำงานเมื่อล็อก ถอดแฟลชไดรฟ์ ล็อกฉุกเฉิน และเมื่อปิดโปรแกรมตามค่าเริ่มต้น',
  'vault.limits.item4':
    'คลิปบอร์ด: การส่งต่อรหัสผ่านจะคัดลอกไปยังคลิปบอร์ดของระบบเพื่อวางเอง และจะล้างให้หลัง {seconds} วินาทีหากยังไม่เปลี่ยน',

  'add.title': 'เพิ่มเว็บไซต์',
  'add.editTitle': 'แก้ไขเว็บไซต์',
  'add.subtitle':
    'ลงทะเบียนเว็บไซต์ เลือกวิธีเข้าสู่ระบบ และเก็บเฉพาะสิ่งที่ห้องนิรภัยต้องใช้',
  'add.editSubtitle': 'อัปเดตรายละเอียดเว็บไซต์ พฤติกรรมเซสชัน และมาตรการความปลอดภัย',
  'add.section.website.title': 'เว็บไซต์',
  'add.section.website.desc': 'สิ่งที่คุณกำลังลงทะเบียนและที่อยู่ของมัน',
  'add.section.account.title': 'บัญชี',
  'add.section.account.desc':
    'ตัวตนที่คุณใช้บนเว็บนี้ และวิธีที่ USB KEY ควรจัดการการเข้าสู่ระบบ',
  'add.section.session.title': 'เซสชัน',
  'add.section.session.desc': 'พฤติกรรมของโปรไฟล์เบราว์เซอร์เฉพาะระหว่างการใช้งาน',
  'add.section.security.title': 'ความปลอดภัย',
  'add.section.security.desc':
    'มาตรการที่บังคับใช้ก่อนมีการใช้รหัสผ่านหรือโปรไฟล์',

  'add.field.name': 'ชื่อเว็บไซต์',
  'add.field.namePlaceholder': 'เช่น GitHub — งาน',
  'add.field.url': 'URL ของเว็บไซต์',
  'add.field.urlPlaceholder': 'github.com หรือ https://github.com/login',
  'add.field.urlHint':
    'ระบบจะเติม https:// ให้หากไม่ได้ระบุโปรโตคอล รองรับเฉพาะ http และ https เท่านั้น',
  'add.field.inspect': 'ตรวจสอบ',
  'add.field.inspecting': 'กำลังตรวจสอบ…',
  'add.field.domain': 'โดเมน',
  'add.field.domainHint':
    'ได้มาจาก URL การแก้ไขโดเมนจะเขียน URL ใหม่ให้ชี้ไปที่โฮสต์นั้น',
  'add.field.domainLocked':
    'โดเมนถูกล็อกเพราะมีรหัสผ่านหรือโปรไฟล์ที่บันทึกไว้สำหรับเว็บไซต์นี้แล้ว',
  'add.field.category': 'หมวดหมู่',
  'add.field.iconUrl': 'URL ไอคอน / favicon ของเว็บไซต์',
  'add.field.iconUrlPlaceholder': 'https://example.com/favicon.ico',
  'add.field.iconUrlHint':
    'ไม่บังคับ ต้องเป็น HTTPS หากเว้นว่าง USB KEY จะสร้างไทล์ตัวอักษรจากโดเมนให้',
  'add.field.useSuggestedFavicon': 'ใช้ favicon ที่ตรวจพบ',
  'add.field.description': 'คำอธิบาย',
  'add.field.descriptionPlaceholder': 'เว็บไซต์นี้ใช้ทำอะไร (ไม่บังคับ)',
  'add.inspect.recognized':
    'พบในรายชื่อในตัวของระบบ ข้อมูลนี้เป็นเพียงคำแนะนำ — ชื่อหรือ favicon ไม่ใช่หลักฐานยืนยันตัวตน',
  'add.inspect.notRecognized':
    'ที่อยู่ถูกต้อง ไม่พบในรายชื่อ ระบบจึงอนุมานรายละเอียดจากโดเมน โปรดตรวจสอบความถูกต้อง',
  'add.inspect.normalized': 'ที่อยู่ที่ปรับรูปแบบแล้ว',
  'add.inspect.idn':
    'โดเมนสากล: ระบบจัดเก็บเป็น {punycode} โปรดยืนยันว่าตรงกับเว็บไซต์ที่คุณต้องการ',
  'add.inspect.http': 'ที่อยู่นี้ใช้ HTTP แบบไม่เข้ารหัสระหว่างส่งข้อมูล',

  'add.account.displayName': 'ชื่อที่แสดงของบัญชี',
  'add.account.displayNamePlaceholder': 'เช่น บัญชีส่วนตัว หรือ บัญชีงาน',
  'add.account.username': 'ชื่อผู้ใช้หรืออีเมล',
  'add.account.usernamePlaceholder': 'you@example.com',
  'add.account.usernameHint': 'แสดงเป็นป้ายกำกับเท่านั้น ไม่ใช่ข้อมูลลับ',
  'add.account.description': 'คำอธิบายบัญชี',
  'add.account.descriptionPlaceholder': 'บันทึกเพิ่มเติม เช่น ผู้รับผิดชอบการชำระเงิน',
  'add.account.color': 'สีของบัญชี',
  'add.account.icon': 'ไอคอนของบัญชี',
  'add.account.color.blue': 'น้ำเงิน',
  'add.account.color.violet': 'ม่วง',
  'add.account.color.emerald': 'เขียวมรกต',
  'add.account.color.amber': 'อำพัน',
  'add.account.color.rose': 'กุหลาบ',
  'add.account.color.slate': 'เทาหิน',
  'add.account.icon.letter': 'ตัวอักษรแรก',
  'add.account.icon.user': 'บุคคล',
  'add.account.icon.shield': 'โล่',
  'add.account.icon.star': 'ดาว',
  'add.account.icon.key': 'กุญแจ',
  'add.account.icon.globe': 'ลูกโลก',

  'add.auth.legend': 'วิธีเข้าสู่ระบบ',
  'add.authLockedEdit':
    'วิธีเข้าสู่ระบบถูกกำหนดตายตัวหลังจากสร้างเว็บไซต์แล้ว หากต้องการเปลี่ยนให้ลบเว็บไซต์นี้และเพิ่มใหม่',
  'add.auth.browser_session': 'เซสชันเบราว์เซอร์',
  'add.auth.browser_session.desc':
    'เข้าสู่ระบบผ่านเบราว์เซอร์เฉพาะของ USB KEY แล้วบันทึกโปรไฟล์ที่เข้ารหัสไว้',
  'add.auth.credential_manager': 'ผู้จัดการรหัสผ่าน',
  'add.auth.credential_manager.desc':
    'เก็บรหัสผ่านแบบเข้ารหัสในห้องนิรภัย และส่งต่อเมื่อคุณสั่งเท่านั้น',
  'add.auth.passkey': 'พาสคีย์ / WebAuthn',
  'add.auth.passkey.desc':
    'ใช้อุปกรณ์ยืนยันตัวตนของระบบหรือฮาร์ดแวร์ผ่านเบราว์เซอร์เฉพาะ',
  'add.auth.manual': 'กรอกเอง',
  'add.auth.manual.desc': 'เปิดเว็บและเข้าสู่ระบบเองทุกครั้ง ไม่มีการเก็บข้อมูลลับ',
  'add.auth.browser_session.panelTitle': 'เซสชันในเบราว์เซอร์เฉพาะ',
  'add.auth.browser_session.panelBody':
    'USB KEY จะเปิดเว็บไซต์ในโปรไฟล์เบราว์เซอร์เฉพาะแยกต่างหาก โดยใช้ Firefox Portable ที่มาพร้อมแอปเมื่อมี และจะใช้เบราว์เซอร์แบบ Chromium แทนเมื่อไม่มี คุณเข้าสู่ระบบกับผู้ให้บริการโดยตรง USB KEY ไม่เคยเห็นรหัสผ่าน ไม่ดึงคุกกี้จากเบราว์เซอร์อื่น และไม่ข้าม MFA หรือการตรวจสอบอุปกรณ์',
  'add.auth.browser_session.point1':
    'โปรไฟล์แยกต่อบัญชี ไม่ปะปนกับเบราว์เซอร์ประจำวันของคุณ',
  'add.auth.browser_session.point2': 'บันทึกเป็นไฟล์เข้ารหัส AES-256-GCM ในห้องนิรภัย',
  'add.auth.browser_session.point3':
    'กฎเซสชันของผู้ให้บริการยังมีผลบนคอมพิวเตอร์เครื่องอื่น: โปรไฟล์ Firefox ที่บันทึกไว้อาจทำให้ยังล็อกอินอยู่ได้หากผู้ให้บริการยอมรับ แต่ผู้ให้บริการอาจยังขอให้ยืนยันตัวตน',
  'add.auth.credential_manager.panelTitle': 'รหัสผ่านแบบเข้ารหัส',
  'add.auth.credential_manager.panelBody':
    'รหัสผ่านในฟอร์มนี้เป็นแบบเขียนครั้งเดียวและถูกผนึกในห้องนิรภัย ไม่มีการส่งกลับมายังอินเทอร์เฟซ ไม่บันทึกล็อก และไม่ส่งอัตโนมัติ',
  'add.auth.credential_manager.point1':
    'เก็บเป็นข้อความเข้ารหัส AES-256-GCM ผูกกับเว็บไซต์ บัญชี และโดเมนนี้เท่านั้น',
  'add.auth.credential_manager.point2':
    'การส่งต่อคือการคัดลอกไปคลิปบอร์ดตามคำสั่ง — ไม่มีการกรอกหรือส่งอัตโนมัติ',
  'add.auth.credential_manager.point3':
    'ตรวจสอบต้นทางตรงทุกครั้งก่อนส่งต่อ โดยโฮสต์ใน allowlist ไม่มีสิทธิ์',
  'add.auth.passkey.panelTitle': 'พาสคีย์อยู่ในอุปกรณ์ยืนยันตัวตนของคุณ',
  'add.auth.passkey.panelBody':
    'USB KEY ไม่สร้าง ส่งออก หรือคัดลอกพาสคีย์ เมื่อคุณเปิดเว็บ ผู้ให้บริการจะเรียกใช้ระบบปฏิบัติการ (Windows Hello, Touch ID) หรือคีย์ FIDO2 ความเข้ากันได้ขึ้นอยู่กับเบราว์เซอร์ ระบบปฏิบัติการ และฮาร์ดแวร์ของคอมพิวเตอร์เครื่องนั้น',
  'add.auth.passkey.point1': 'ไม่มีข้อมูลลับใดถูกเก็บในห้องนิรภัยสำหรับวิธีนี้',
  'add.auth.passkey.point2': 'คีย์ส่วนตัวแบบส่งออกไม่ได้จะไม่ออกจากอุปกรณ์ยืนยันตัวตน',
  'add.auth.passkey.point3': 'ต้องมีระบบปฏิบัติการ เบราว์เซอร์ และฮาร์ดแวร์ที่รองรับในแต่ละเครื่อง',
  'add.auth.manual.panelTitle': 'เข้าสู่ระบบด้วยตนเอง',
  'add.auth.manual.panelBody':
    'เหมาะกับเว็บที่ไม่เก็บเซสชัน หรือเมื่อคุณต้องการกรอกรหัสผ่านเอง ไม่มีการเก็บรหัสผ่าน และเว็บยังเปิดในเบราว์เซอร์เฉพาะ',

  'add.credential.password': 'รหัสผ่าน',
  'add.credential.newPassword': 'รหัสผ่านใหม่',
  'add.credential.placeholder': 'กรอกรหัสผ่านที่ต้องการเก็บ',
  'add.credential.replacePlaceholder': 'เว้นว่างไว้เพื่อใช้รหัสผ่านเดิม',
  'add.credential.hint': 'เขียนครั้งเดียว จะถูกเข้ารหัสในห้องนิรภัยเฉพาะเมื่อปลดล็อกอยู่',
  'add.credential.keepStored': 'มีรหัสผ่านบันทึกไว้แล้ว กรอกใหม่เฉพาะเมื่อต้องการเปลี่ยน',
  'add.credential.unlockNeeded': 'ห้องนิรภัยถูกล็อก ปลดล็อกก่อนบันทึกรหัสผ่านนี้',
  'add.credential.unlockNow': 'ปลดล็อกห้องนิรภัย',
  'add.credential.ready': 'ปลดล็อกห้องนิรภัยแล้ว — รหัสผ่านจะถูกเข้ารหัสเมื่อบันทึก',
  'add.credential.strength.weak': 'อ่อน',
  'add.credential.strength.fair': 'พอใช้',
  'add.credential.strength.good': 'ดี',
  'add.credential.strength.strong': 'แข็งแรง',

  'add.session.autoOpen': 'เปิดเว็บไซต์อัตโนมัติ',
  'add.session.autoOpenDesc': 'แสดงเว็บไซต์นี้ในรายการเปิดด่วนบนหน้าภาพรวม',
  'add.session.availability': 'สถานะเซสชัน',
  'add.session.availabilityDesc':
    'สิ่งที่ USB KEY รู้ในเครื่องนี้ ความถูกต้องของเซสชันฝั่งผู้ให้บริการนั้นไม่ทราบ',
  'add.session.availability.unknown': 'ไม่ทราบ',
  'add.session.availability.pending': 'รอการยืนยันตัวตน',
  'add.session.availability.available': 'บันทึกโปรไฟล์ในเครื่องแล้ว',
  'add.session.availability.unavailable': 'ใช้งานไม่ได้',
  'add.session.availability.expired': 'หมดอายุ',
  'add.session.lastAuth': 'ยืนยันตัวตนล่าสุด',
  'add.session.lastAuthDesc': 'บันทึกเมื่อมีการบันทึกโปรไฟล์เบราว์เซอร์ลงห้องนิรภัย',
  'add.session.lastAuthNone': 'ยังไม่เคยยืนยันตัวตนผ่าน USB KEY',
  'add.session.profile': 'โปรไฟล์เบราว์เซอร์ที่เชื่อมโยง',
  'add.session.profileDesc': 'โปรไฟล์ที่เข้ารหัสซึ่งจะสร้างเมื่อการยืนยันตัวตนเสร็จสิ้น',
  'add.session.profileNone': 'ยังไม่มี — จะสร้างเมื่อการยืนยันตัวตนเสร็จสิ้น',
  'add.session.profileExisting': 'เชื่อมโยงกับโปรไฟล์ {id}…',
  'add.session.persistence': 'บันทึกโปรไฟล์เบราว์เซอร์ในห้องนิรภัย',
  'add.session.persistenceDesc':
    'เก็บสำเนาโปรไฟล์เฉพาะแบบเข้ารหัสเพื่อเรียกคืนบนคอมพิวเตอร์ที่เข้ากันได้ ผู้ให้บริการอาจยังขอให้เข้าสู่ระบบอีกครั้ง',
  'add.session.reauth': 'แจ้งเตือนการยืนยันตัวตนใหม่',
  'add.session.reauthDesc':
    'แสดงการแจ้งเตือนเมื่อโปรไฟล์ที่บันทึกไว้ถูกระบุว่าใช้งานไม่ได้ USB KEY ตรวจสอบการหมดอายุฝั่งผู้ให้บริการไม่ได้',
  'add.session.note':
    'การเก็บโปรไฟล์ในเครื่องไม่เหมือนกับเซสชันที่ยังใช้งานได้กับผู้ให้บริการ USB KEY ไม่สร้างเวลาหมดอายุขึ้นเอง',

  'add.security.requireUnlock': 'ต้องปลดล็อกห้องนิรภัย',
  'add.security.requireUnlockDesc':
    'ต้องปลดล็อกห้องนิรภัยก่อนเปิดเว็บไซต์นี้ แม้จะไม่มีโปรไฟล์ที่บันทึกไว้',
  'add.security.requireAuth': 'ต้องยืนยันตัวตนก่อนส่งต่อรหัสผ่าน',
  'add.security.requireAuthDesc':
    'กรอกรหัสผ่านหลักซ้ำทุกครั้งที่มีการส่งต่อรหัสผ่านที่เก็บไว้',
  'add.security.allowlist': 'รายการโดเมนที่อนุญาต',
  'add.security.allowlistDesc':
    'โฮสต์เพิ่มเติมที่ชั้นตรวจสอบของ USB KEY ไว้ใจสำหรับการเปลี่ยนเส้นทางการเข้าสู่ระบบ เช่น accounts.google.com หรือ *.okta.com นโยบายนี้ถูกจัดเก็บและใช้โดยตัวตรวจสอบการเปลี่ยนเส้นทางของ USB KEY ส่วนเบราว์เซอร์เฉพาะภายนอกจะจัดการการนำทางด้วยตนเอง ต้นทางของเว็บนี้ได้รับอนุญาตเสมอ แต่ซับโดเมนอื่นไม่ได้รับโดยอัตโนมัติ',
  'add.security.allowlistPlaceholder': 'hostname หรือ *.domain.com',
  'add.security.allowlistAdd': 'เพิ่ม',
  'add.security.allowlistEmpty': 'ไม่มีโดเมนเพิ่มเติม อนุญาตเฉพาะต้นทางที่ลงทะเบียนไว้',
  'add.security.allowlistRemove': 'ลบ {domain}',
  'add.security.allowlistHint':
    'กด Enter หรือเครื่องหมายจุลภาคเพื่อเพิ่ม ไวลด์การ์ดต้องอยู่ในรูป *.domain.com',
  'add.security.allowlistLimit': '{count}/{max} รายการ',
  'add.security.https': 'บังคับใช้ HTTPS',
  'add.security.httpsDesc':
    'ปฏิเสธ HTTP แบบไม่เข้ารหัสสำหรับเว็บไซต์นี้ ปิดเฉพาะเว็บเก่าที่ไม่รองรับ TLS เท่านั้น',
  'add.security.httpsWarning':
    'ปิดการบังคับใช้ HTTPS อยู่ การรับส่งข้อมูลและโปรไฟล์ของเว็บนี้จะใช้อุปกรณ์เชื่อมต่อที่ไม่ปลอดภัย',
  'add.security.disableAutofill': 'ปิดการใช้รหัสผ่านอัตโนมัติ',
  'add.security.disableAutofillDesc':
    'บล็อกการส่งต่อรหัสผ่านสำหรับเว็บไซต์นี้ แม้จะมีรหัสผ่านเก็บไว้ก็ตาม',
  'add.security.clearWorkspace': 'ล้างพื้นที่ทำงานชั่วคราวเมื่อออก',
  'add.security.clearWorkspaceDesc':
    'ลบพื้นที่ทำงานของเบราว์เซอร์ที่ถอดรหัสแล้วเมื่อ USB KEY ปิดหรือล็อก',

  'preview.title': 'ตัวอย่างสด',
  'preview.live': 'สด',
  'preview.normalizedUrl': 'URL ที่ปรับรูปแบบแล้ว',
  'preview.domain': 'โดเมน',
  'preview.account': 'บัญชี',
  'preview.authentication': 'การยืนยันตัวตน',
  'preview.security': 'ความปลอดภัย',
  'preview.httpWarning': 'HTTP — ไม่ปลอดภัย',
  'preview.notSet': 'ยังไม่ได้ระบุ',
  'preview.accountPlaceholder': 'ชื่อบัญชี',
  'preview.invalidUrl': 'กรอก URL ที่ถูกต้องเพื่อดูรูปแบบที่ปรับแล้ว',
  'preview.posture': 'สถานะความปลอดภัย',
  'preview.check.https': 'บังคับใช้ HTTPS',
  'preview.check.httpsOff': 'ไม่ได้บังคับใช้ HTTPS',
  'preview.check.unlock': 'ต้องปลดล็อกห้องนิรภัย',
  'preview.check.unlockOff': 'ไม่บังคับปลดล็อกห้องนิรภัย',
  'preview.check.allowlistOne': 'อนุญาตเพิ่ม {count} โดเมน',
  'preview.check.allowlistOther': 'อนุญาตเพิ่ม {count} โดเมน',
  'preview.check.autofillDisabled': 'ปิดการส่งต่อรหัสผ่าน',
  'preview.check.autofillRestricted': 'ต้องใช้รหัสผ่านหลักก่อนส่งต่อ',
  'preview.check.clearWorkspace': 'ล้างพื้นที่ทำงานเมื่อออก',
  'preview.check.persistence': 'บันทึกโปรไฟล์ในห้องนิรภัย',
  'preview.check.persistenceOff': 'ไม่บันทึกโปรไฟล์',
  'preview.disclaimer':
    'เป็นเพียงตัวอย่าง ชื่อ favicon หรือโดเมนไม่ใช่หลักฐานยืนยันตัวตน — โปรดตรวจสอบต้นทางที่ปรับรูปแบบแล้ว',
  'preview.vault': 'ห้องนิรภัย',
  'preview.vaultUnlocked': 'ปลดล็อกแล้ว — ผนึกข้อมูลลับได้',
  'preview.vaultLocked': 'ล็อกอยู่ — ปลดล็อกก่อนบันทึกรหัสผ่าน',
  'preview.vaultNotSet': 'ยังไม่ได้ตั้งค่า — สร้างรหัสผ่านหลักก่อน',
  'preview.openVault': 'เปิดห้องนิรภัย',

  'add.save': 'บันทึกเว็บไซต์',
  'add.saveEdit': 'บันทึกการเปลี่ยนแปลง',
  'add.saving': 'กำลังบันทึก…',
  'add.cancel': 'ยกเลิก',
  'add.actionsNote':
    'ข้อมูลลับจะถูกส่งไปยังห้องนิรภัยที่เข้ารหัสโดยตรง ข้อมูลทั่วไปจะอยู่ในทะเบียนในเครื่อง',
  'add.success.title': 'บันทึกเว็บไซต์แล้ว',
  'add.success.body': 'ลงทะเบียน {name} ไว้ในทะเบียนเว็บไซต์เรียบร้อยแล้ว',
  'add.success.editBody': 'บันทึกการเปลี่ยนแปลงของ {name} เรียบร้อยแล้ว',
  'add.success.addAnother': 'เพิ่มเว็บไซต์อีก',
  'add.success.viewRegistry': 'ดูในทะเบียน',
  'add.success.launchNow': 'เปิดใช้งานเลย',
  'add.success.nextBrowser':
    'ขั้นต่อไป: เปิดเว็บและเข้าสู่ระบบผ่านเบราว์เซอร์เฉพาะ เมื่อเสร็จแล้วให้บันทึกโปรไฟล์ที่เข้ารหัสจากหน้าเซสชัน',
  'add.success.nextOther':
    'คุณเปิดเว็บนี้ได้ทุกเมื่อจากทะเบียนเว็บไซต์หรือหน้าภาพรวม',
  'add.error.title': 'ไม่สามารถบันทึกเว็บไซต์ได้',
  'add.error.retry': 'ลองอีกครั้ง',
  'add.vaultBanner': 'ห้องนิรภัยถูกล็อก ปลดล็อกเพื่อเก็บรหัสผ่านอย่างปลอดภัย',
  'add.vaultBannerAction': 'ปลดล็อกห้องนิรภัย',
  'add.usbBanner': 'แฟลชไดรฟ์ถูกถอดออก เชื่อมต่ออีกครั้งเพื่อดำเนินการต่อ',
  'add.status.issues': 'มีข้อผิดพลาด {count} ช่อง',
  'add.status.ready': 'พร้อมบันทึก',
  'add.status.saving': 'กำลังบันทึก…',
  'add.validationSummary': 'แก้ไขช่องที่ไฮไลต์แล้วลองอีกครั้ง',
  'add.editPasswordStored': 'เก็บรหัสผ่านไว้ในห้องนิรภัยแล้ว',

  'category.productivity': 'ประสิทธิภาพการทำงาน',
  'category.developer': 'นักพัฒนา',
  'category.finance': 'การเงิน',
  'category.social': 'โซเชียล',
  'category.shopping': 'ช้อปปิ้ง',
  'category.entertainment': 'บันเทิง',
  'category.education': 'การศึกษา',
  'category.government': 'ภาครัฐ',
  'category.healthcare': 'สุขภาพ',
  'category.other': 'อื่น ๆ',

  'auth.short.browser_session': 'เซสชันเบราว์เซอร์',
  'auth.short.credential_manager': 'รหัสผ่าน',
  'auth.short.passkey': 'พาสคีย์',
  'auth.short.manual': 'กรอกเอง',

  'registry.title': 'ทะเบียนเว็บไซต์',
  'registry.subtitle':
    'เว็บไซต์ที่ลงทะเบียนไว้ทั้งหมด บัญชีของแต่ละเว็บ และสถานะโปรไฟล์ในเครื่องล่าสุด',
  'registry.add': 'เพิ่มเว็บไซต์',
  'registry.searchLabel': 'ค้นหาเว็บไซต์',
  'registry.searchPlaceholder': 'ค้นหาชื่อ โดเมน หรือบัญชี…',
  'registry.filterLabel': 'กรองตามหมวดหมู่',
  'registry.filterAll': 'ทุกหมวดหมู่',
  'registry.emptyTitle': 'ยังไม่มีเว็บไซต์ที่ลงทะเบียน',
  'registry.emptyBody':
    'เพิ่มเว็บไซต์แรกของคุณเพื่อเลือกวิธีที่ USB KEY จัดการการเข้าสู่ระบบและโปรไฟล์เบราว์เซอร์',
  'registry.emptyAction': 'เพิ่มเว็บไซต์',
  'registry.noResults': 'ไม่พบเว็บไซต์ที่ตรงกับการค้นหา',
  'registry.accountCountOne': '{count} บัญชี',
  'registry.accountCountOther': '{count} บัญชี',
  'registry.profileSaved': 'บันทึกโปรไฟล์แล้ว',
  'registry.noProfile': 'ยังไม่มีโปรไฟล์',
  'registry.noAccount': 'ไม่มีบัญชี',
  'registry.launch': 'เปิดใช้งาน',
  'registry.reauth': 'เข้าสู่ระบบ / ยืนยันใหม่',
  'registry.saveProfile': 'บันทึกโปรไฟล์',
  'registry.edit': 'แก้ไข',
  'registry.delete': 'ลบ',
  'registry.deleteTitle': 'ลบ {name} หรือไม่?',
  'registry.deleteBody':
    'การลบจะลบเว็บไซต์ บัญชีทั้งหมด รหัสผ่านที่เก็บไว้ และโปรไฟล์เบราว์เซอร์ที่บันทึกไว้ทั้งหมด การกระทำนี้ย้อนกลับไม่ได้',
  'registry.deleteConfirm': 'ลบเว็บไซต์',
  'registry.deleting': 'กำลังลบ…',
  'registry.launching': 'กำลังเปิด…',
  'registry.countLabel': '{count} จาก {total} เว็บไซต์',
  'registry.launchedToast': 'เปิด {name} ในเบราว์เซอร์เฉพาะแล้ว',
  'registry.authStartedToast':
    'เปิดเบราว์เซอร์เฉพาะแล้ว เข้าสู่ระบบ ปิดหน้าต่าง แล้วบันทึกโปรไฟล์จากหน้าเซสชัน',
  'registry.profileSavedToast': 'บันทึกโปรไฟล์ที่เข้ารหัสของ {name} แล้ว',
  'registry.deletedToast': 'ลบ {name} แล้ว',
  'registry.vaultLockedHint':
    'ปลดล็อกห้องนิรภัยเพื่อใช้โปรไฟล์ที่บันทึกไว้หรือส่งต่อรหัสผ่าน',

  'sessions.title': 'เซสชัน',
  'sessions.subtitle':
    'สถานะโปรไฟล์ในเครื่องของแต่ละบัญชี การบันทึกโปรไฟล์ไม่ได้ยืนยันว่าเซสชันกับผู้ให้บริการยังใช้ได้บนคอมพิวเตอร์เครื่องอื่น',
  'sessions.disclaimer':
    'USB KEY ไม่สามารถดูวันหมดอายุเซสชันของผู้ให้บริการได้ “บันทึกโปรไฟล์ในเครื่องแล้ว” หมายถึงมีโปรไฟล์เบราว์เซอร์ที่เข้ารหัสอยู่ในห้องนิรภัย ผู้ให้บริการอาจยังขอให้เข้าสู่ระบบอีกครั้ง',
  'sessions.emptyTitle': 'ยังไม่มีบัญชี',
  'sessions.emptyBody': 'บัญชีจะแสดงที่นี่เมื่อคุณเพิ่มเว็บไซต์',
  'sessions.emptyAction': 'เพิ่มเว็บไซต์',
  'sessions.colAccount': 'บัญชี',
  'sessions.colAvailability': 'สถานะ',
  'sessions.colLastAuth': 'ยืนยันตัวตนล่าสุด',
  'sessions.colLastChecked': 'ตรวจสอบล่าสุด',
  'sessions.colProfile': 'โปรไฟล์',
  'sessions.colActions': 'การจัดการ',
  'sessions.profileNone': 'ไม่มี',
  'sessions.profileValue': 'โปรไฟล์ {id}',
  'sessions.providerUnknown': 'ไม่ทราบวันหมดอายุจากผู้ให้บริการ',
  'sessions.copyPassword': 'คัดลอกรหัสผ่าน',
  'sessions.copyTitle': 'คัดลอกรหัสผ่านไปยังคลิปบอร์ด',
  'sessions.copyBody':
    'รหัสผ่านของ {account} จะถูกคัดลอกสำหรับต้นทางที่ตรงกันทุกตัวอักษรเท่านั้น: {origin} คุณต้องนำไปวางเอง — USB KEY ไม่กรอกหรือส่งฟอร์มให้อัตโนมัติ และคลิปบอร์ดจะถูกล้างใน 30 วินาทีหากยังไม่เปลี่ยนแปลง',
  'sessions.copySubmit': 'คัดลอกรหัสผ่าน',
  'sessions.copySuccess':
    'คัดลอกรหัสผ่านไปยังคลิปบอร์ดแล้ว นำไปวางในหน้าเข้าสู่ระบบ ระบบจะล้างคลิปบอร์ดใน 30 วินาทีหากไม่มีการเปลี่ยนแปลง',
  'sessions.launch': 'เปิดใช้งาน',
  'sessions.reauth': 'ยืนยันตัวตนใหม่',
  'sessions.saveProfile': 'บันทึกโปรไฟล์',
  'sessions.markUnavailable': 'ทำเครื่องหมายว่าใช้ไม่ได้',
  'sessions.working': 'กำลังทำงาน…',
  'sessions.savedToast': 'บันทึกและเข้ารหัสโปรไฟล์ของ {name} แล้ว',
  'sessions.reauthToast': 'เปิดเบราว์เซอร์เฉพาะสำหรับ {name} แล้ว',
  'sessions.launchedToast': 'เปิด {name} ในเบราว์เซอร์เฉพาะแล้ว',
  'sessions.markedToast': 'ทำเครื่องหมาย {name} ว่าใช้ไม่ได้แล้ว ยืนยันตัวตนใหม่เพื่อสร้างโปรไฟล์ใหม่',
  'sessions.lockedToast': 'ปลดล็อกห้องนิรภัยเพื่อเปิดใช้งานหรือบันทึกโปรไฟล์เบราว์เซอร์',
  'sessions.saveHint':
    'เข้าสู่ระบบในเบราว์เซอร์เฉพาะ ปิดหน้าต่างนั้น แล้วจึงบันทึกโปรไฟล์ที่นี่',
  'sessions.pendingBanner':
    '{name}: กำลังรอการยืนยันตัวตน — เข้าสู่ระบบให้เสร็จ ปิดหน้าต่างเบราว์เซอร์ แล้วบันทึกโปรไฟล์',
  'sessions.availability.unknown': 'ไม่ทราบ',
  'sessions.availability.pending': 'รอดำเนินการ',
  'sessions.availability.available': 'บันทึกโปรไฟล์ในเครื่องแล้ว',
  'sessions.availability.unavailable': 'ใช้งานไม่ได้',
  'sessions.availability.expired': 'หมดอายุ',
  'sessions.availabilityDesc.unknown': 'ยังไม่ได้ตรวจสอบ',
  'sessions.availabilityDesc.pending': 'เปิดเบราว์เซอร์เฉพาะแล้ว — บันทึกโปรไฟล์เมื่อเสร็จ',
  'sessions.availabilityDesc.available': 'บันทึกโปรไฟล์ที่เข้ารหัสแล้ว สถานะฝั่งผู้ให้บริการไม่ทราบ',
  'sessions.availabilityDesc.unavailable': 'ถูกระบุว่าใช้ไม่ได้ — ยืนยันตัวตนใหม่เพื่ออัปเดต',
  'sessions.availabilityDesc.expired': 'ถูกระบุว่าหมดอายุ — ยืนยันตัวตนใหม่เพื่ออัปเดต',

  'dashboard.title': 'ภาพรวม',
  'dashboard.subtitle':
    'ตัวตนเว็บไซต์ โปรไฟล์ที่บันทึกไว้ และสถานะห้องนิรภัยบนแฟลชไดรฟ์นี้',
  'dashboard.metric.websites': 'เว็บไซต์',
  'dashboard.metric.accounts': 'บัญชี',
  'dashboard.metric.profiles': 'โปรไฟล์ที่บันทึก',
  'dashboard.metric.profilesHint': 'เข้ารหัสไว้ในเครื่องในห้องนิรภัย',
  'dashboard.metric.vault': 'ห้องนิรภัย',
  'dashboard.metric.vaultUnlocked': 'ปลดล็อกแล้ว',
  'dashboard.metric.vaultLocked': 'ล็อกอยู่',
  'dashboard.metric.vaultNotSet': 'ยังไม่ได้ตั้งค่า',
  'dashboard.metric.vaultEmergency': 'ล็อกฉุกเฉิน',
  'dashboard.quick.title': 'เปิดด่วน',
  'dashboard.quick.subtitle': 'เว็บไซต์ที่เปิดใช้ “เปิดเว็บไซต์อัตโนมัติ”',
  'dashboard.quick.empty':
    'ยังไม่มีรายการ เปิด “เปิดเว็บไซต์อัตโนมัติ” ให้เว็บใดเว็บหนึ่ง หรือไปที่ทะเบียนเว็บไซต์',
  'dashboard.quick.launch': 'เปิดใช้งาน',
  'dashboard.attention.title': 'ต้องดำเนินการ',
  'dashboard.attention.allGood': 'ทุกอย่างพร้อมสำหรับการเปิดใช้งานและการปกป้องเว็บไซต์',
  'dashboard.attention.vaultLocked':
    'ห้องนิรภัยถูกล็อก — ปลดล็อกเพื่อใช้โปรไฟล์ที่บันทึกไว้และส่งต่อรหัสผ่าน',
  'dashboard.attention.vaultNotSet':
    'ยังไม่ได้ตั้งค่าห้องนิรภัย — สร้างรหัสผ่านหลักเพื่อเก็บรหัสผ่านหรือบันทึกโปรไฟล์เบราว์เซอร์',
  'dashboard.attention.usb':
    'แฟลชไดรฟ์ถูกถอดออก — ข้อมูลที่ปกป้องไว้จะถูกล็อกจนกว่าไดรฟ์จะกลับมา',
  'dashboard.attention.emergency':
    'โหมดล็อกฉุกเฉินทำงานอยู่ — ปลดล็อกด้วยรหัสผ่านหลักเพื่อใช้งานต่อ',
  'dashboard.attention.browser':
    'ไม่พบ Firefox Portable หรือเบราว์เซอร์แบบ Chromium — ไม่สามารถเปิดเบราว์เซอร์เฉพาะได้',
  'dashboard.attention.unavailable':
    'มีโปรไฟล์ที่บันทึกไว้ {count} รายการถูกระบุว่าใช้ไม่ได้ ต้องยืนยันตัวตนใหม่',
  'dashboard.recent.title': 'เว็บไซต์ที่ลงทะเบียน',
  'dashboard.recent.empty': 'ยังไม่มีเว็บไซต์ เริ่มจากการเพิ่มเว็บไซต์แรก',
  'dashboard.recent.viewAll': 'เปิดทะเบียนเว็บไซต์',
  'dashboard.addFirst': 'เพิ่มเว็บไซต์แรก',
  'dashboard.unlock': 'ปลดล็อกห้องนิรภัย',

  'security.title': 'ความปลอดภัย',
  'security.subtitle': 'ข้อจำกัดที่ USB KEY ใช้กับฟีเจอร์นี้ — และขีดจำกัดที่ยังมีอยู่',
  'security.posture.title': 'สถานะความปลอดภัยของเว็บไซต์ที่ลงทะเบียน',
  'security.posture.subtitle': 'จำนวนเว็บไซต์ที่ใช้มาตรการแต่ละอย่าง',
  'security.posture.https': 'บังคับใช้ HTTPS',
  'security.posture.unlock': 'ต้องปลดล็อกห้องนิรภัยก่อนเปิด',
  'security.posture.authBefore': 'ยืนยันตัวตนซ้ำก่อนส่งต่อรหัสผ่าน',
  'security.posture.autofillDisabled': 'ปิดการส่งต่อรหัสผ่าน',
  'security.posture.allowlists': 'เว็บที่มีรายการโฮสต์เปลี่ยนเส้นทางเพิ่มเติม',
  'security.posture.persistence': 'เปิดใช้การบันทึกโปรไฟล์',
  'security.posture.of': '{count} จาก {total}',
  'security.posture.empty': 'ยังไม่มีเว็บไซต์ที่ลงทะเบียน — สถานะจะแสดงเมื่อคุณเพิ่มเว็บไซต์',
  'security.browser.title': 'เบราว์เซอร์เฉพาะ',
  'security.browser.available':
    'พบ {name} แล้ว USB KEY จะเปิดด้วยโฟลเดอร์โปรไฟล์แยกต่อบัญชี',
  'security.browser.missing':
    'ไม่พบ Firefox Portable หรือเบราว์เซอร์แบบ Chromium วาง Firefox Portable ไว้ในโฟลเดอร์ browsers/firefox ข้าง usb-key.exe ติดตั้ง Edge, Chrome, Brave หรือ Chromium หรือตั้งค่า USBKEY_BROWSER_PATH',
  'security.threats.title': 'แบบจำลองภัยคุกคามและข้อจำกัด',
  'security.threats.item1':
    'ไม่มีการข้าม MFA: USB KEY เปิดเว็บไซต์จริง การตรวจสอบ MFA และความน่าเชื่อถือของอุปกรณ์ของผู้ให้บริการยังมีผลตามเดิม',
  'security.threats.item2':
    'ไม่มีการดึงคุกกี้: คุกกี้มาจากพื้นที่ทำงานของเบราว์เซอร์เฉพาะของ USB KEY เท่านั้น ไม่ใช่จากเบราว์เซอร์ประจำวันของคุณ',
  'security.threats.item3':
    'ไม่มีการกรอกหรือส่งอัตโนมัติ: รหัสผ่านไม่ถูกส่งไปยังหน้าเว็บเอง การส่งต่อคือการคัดลอกไปคลิปบอร์ดตามคำสั่ง หลังตรวจสอบต้นทางตรงและยืนยันตัวตนซ้ำ',
  'security.threats.item4':
    'ฟิชชิงและโฮโมกราฟ: จับคู่ต้นทางตรง รายการโฮสต์ที่อนุญาตเข้มงวดตามขอบเขตป้ายชื่อ ปฏิเสธ IP และโฮสต์ภายใน และปฏิเสธโดเมนที่ผสมอักษรละตินกับซีริลลิกหรือกรีก',
  'security.threats.item5':
    'พาสคีย์ไม่ถูกส่งออกหรือคัดลอกโดย USB KEY คีย์ส่วนตัวแบบส่งออกไม่ได้จะอยู่ในระบบปฏิบัติการหรืออุปกรณ์ยืนยันตัวตนเสมอ',
  'security.threats.item6':
    'ไม่ทราบสถานะเซสชันฝั่งผู้ให้บริการ: โปรไฟล์ที่บันทึกไว้อาจถูกปฏิเสธหรือหมดอายุที่ผู้ให้บริการ และ USB KEY ไม่สร้างวันหมดอายุขึ้นเอง',
  'security.threats.item7':
    'เครื่องที่ถูกบุกรุก: มัลแวร์ คีย์ล็อกเกอร์ หรือระบบปฏิบัติการที่ถูกแก้ไขสามารถดักรหัสผ่าน เนื้อหาคลิปบอร์ด หรือไฟล์พื้นที่ทำงานที่ถอดรหัสแล้วขณะปลดล็อกได้ ฟีเจอร์นี้ปกป้องข้อมูลขณะเก็บ ไม่ได้ปกป้องเครื่องที่ถูกยึดครอง',
  'security.threats.item8':
    'ไม่มีช่องทางกู้คืน: หากลืมรหัสผ่านหลัก จะไม่สามารถกู้คืนรหัสผ่านและโปรไฟล์ที่เข้ารหัสไว้ได้',

  'errors.url_required': 'กรอกที่อยู่เว็บไซต์',
  'errors.invalid_url': 'ที่อยู่เว็บไซต์นี้ไม่ถูกต้อง',
  'errors.unsupported_scheme':
    'รองรับเฉพาะที่อยู่ http และ https เท่านั้น javascript:, data:, file: และโปรโตคอลอื่นถูกบล็อก',
  'errors.credentials_in_url': 'ลบชื่อผู้ใช้หรือรหัสผ่านออกจากที่อยู่',
  'errors.missing_host': 'ที่อยู่ขาดชื่อโฮสต์',
  'errors.ip_address_not_allowed': 'ไม่อนุญาตให้ใช้ที่อยู่ IP กรุณาลงทะเบียนเป็นชื่อโดเมน',
  'errors.local_host_not_allowed':
    'ไม่อนุญาตชื่อโฮสต์ภายในเครื่องหรือชื่อระดับเดียว กรุณาใช้ชื่อโดเมนสาธารณะ',
  'errors.invalid_domain': 'กรอกชื่อโดเมนที่ถูกต้อง เช่น example.com',
  'errors.homograph_suspected':
    'โดเมนนี้ผสมอักษรหลายระบบที่ทำให้สับสนกับเว็บอื่นได้ (เสี่ยงโฮโมกราฟ)',
  'errors.https_required': 'ต้องใช้ HTTPS กรุณาใช้ที่อยู่ https://',
  'errors.redirect_blocked':
    'ปลายทางการเปลี่ยนเส้นทางอยู่นอกต้นทางและรายการโดเมนที่อนุญาตของเว็บไซต์นี้',
  'errors.name_required': 'กรอกชื่อเว็บไซต์',
  'errors.name_length': 'ชื่อเว็บไซต์ต้องยาว 2 ถึง 80 ตัวอักษร',
  'errors.description_too_long': 'คำอธิบายต้องไม่เกิน 280 ตัวอักษร',
  'errors.description_invalid': 'คำอธิบายมีอักขระที่ไม่รองรับ',
  'errors.icon_url_too_long': 'URL ไอคอนยาวเกินไป',
  'errors.allowlist_too_long': 'รายการโดเมนที่อนุญาตมีได้สูงสุด 50 รายการ',
  'errors.invalid_allowlist_entry': 'รายการใน allowlist ไม่ใช่ชื่อโฮสต์ที่ถูกต้อง',
  'errors.duplicate_website': 'เว็บไซต์นี้ถูกลงทะเบียนไว้แล้ว',
  'errors.validation_failed': 'มีบางช่องที่ต้องแก้ไขก่อนบันทึก',
  'errors.duplicate_account':
    'มีบัญชีที่ใช้ชื่อผู้ใช้และวิธียืนยันตัวตนเดียวกันอยู่แล้วในเว็บไซต์นี้',
  'errors.domain_locked':
    'ไม่สามารถเปลี่ยนที่อยู่เว็บไซต์ได้ขณะที่มีรหัสผ่านหรือโปรไฟล์ที่บันทึกไว้อยู่',
  'errors.account_name_required': 'กรอกชื่อที่แสดงของบัญชี',
  'errors.account_name_length': 'ชื่อที่แสดงของบัญชีต้องยาว 2 ถึง 60 ตัวอักษร',
  'errors.username_required': 'กรอกชื่อผู้ใช้หรืออีเมลของบัญชีนี้',
  'errors.username_too_long': 'ชื่อผู้ใช้หรืออีเมลต้องไม่เกิน 254 ตัวอักษร',
  'errors.username_invalid': 'ชื่อผู้ใช้มีอักขระที่ไม่รองรับ',
  'errors.account_description_too_long': 'คำอธิบายบัญชีต้องไม่เกิน 160 ตัวอักษร',
  'errors.account_description_invalid': 'คำอธิบายบัญชีมีอักขระที่ไม่รองรับ',
  'errors.invalid_account_color': 'เลือกสีบัญชีที่รองรับ',
  'errors.invalid_account_icon': 'เลือกไอคอนบัญชีที่รองรับ',
  'errors.credential_required': 'กรอกรหัสผ่านที่ต้องการเก็บในห้องนิรภัย',
  'errors.credential_unexpected':
    'รองรับการเก็บรหัสผ่านเฉพาะบัญชีแบบผู้จัดการรหัสผ่านเท่านั้น',
  'errors.credential_too_long': 'รหัสผ่านต้องไม่เกิน 512 ตัวอักษร',
  'errors.vault_locked': 'ห้องนิรภัยถูกล็อก ปลดล็อกด้วยรหัสผ่านหลักเพื่อดำเนินการต่อ',
  'errors.vault_not_initialized': 'ยังไม่ได้ตั้งค่าห้องนิรภัย',
  'errors.vault_already_initialized': 'ตั้งค่าห้องนิรภัยแล้ว กรุณาปลดล็อกแทน',
  'errors.invalid_master_password': 'รหัสผ่านหลักไม่ถูกต้อง',
  'errors.weak_master_password': 'รหัสผ่านหลักต้องมีอย่างน้อย 10 ตัวอักษร',
  'errors.recovery_required':
    'ไม่สามารถใช้ข้อมูลในห้องนิรภัยได้ ข้อมูลอาจเสียหาย เป็นของบัญชีอื่น หรือเป็นโปรไฟล์ที่สร้างจากเบราว์เซอร์อื่น กรุณายืนยันตัวตนใหม่เพื่อสร้างสำเนาที่เข้ารหัสใหม่',
  'errors.usb_disconnected': 'แฟลชไดรฟ์ถูกถอดออก เชื่อมต่ออีกครั้งและปลดล็อกห้องนิรภัย',
  'errors.browser_unavailable':
    'ไม่พบเบราว์เซอร์เฉพาะ วาง Firefox Portable ไว้ในโฟลเดอร์ browsers/firefox ข้าง usb-key.exe ติดตั้ง Edge, Chrome, Brave หรือ Chromium หรือตั้งค่า USBKEY_BROWSER_PATH',
  'errors.launch_failed': 'ไม่สามารถเริ่มเบราว์เซอร์เฉพาะได้',
  'errors.authentication_required':
    'เริ่มการยืนยันตัวตนในเบราว์เซอร์เฉพาะก่อน ปิดหน้าต่าง แล้วจึงบันทึกโปรไฟล์',
  'errors.profile_empty':
    'พื้นที่ทำงานของเบราว์เซอร์ยังไม่มีข้อมูลโปรไฟล์ เข้าสู่ระบบก่อน ปิดหน้าต่าง แล้วจึงบันทึกอีกครั้ง',
  'errors.profile_in_use':
    'เบราว์เซอร์เฉพาะยังใช้งานไฟล์โปรไฟล์อยู่ ปิดหน้าต่างแล้วบันทึกอีกครั้ง',
  'errors.profile_too_large': 'โปรไฟล์เบราว์เซอร์เกินขีดจำกัด 512 MB หรือ 20,000 ไฟล์ของห้องนิรภัย',
  'errors.profile_read_failed':
    'ไม่สามารถอ่านโปรไฟล์เบราว์เซอร์ได้ ปิดหน้าต่างเบราว์เซอร์เฉพาะแล้วลองอีกครั้ง',
  'errors.profile_restore_failed':
    'ไม่สามารถเขียนโปรไฟล์ที่บันทึกไว้ลงพื้นที่ทำงานได้ ปิดหน้าต่างเบราว์เซอร์เฉพาะแล้วลองอีกครั้ง',
  'errors.session_persistence_disabled':
    'เว็บไซต์นี้ปิดการบันทึกโปรไฟล์ไว้ เปิดใช้ก่อนบันทึกโปรไฟล์',
  'errors.unsupported_auth_type': 'วิธียืนยันตัวตนนี้ไม่รองรับการกระทำดังกล่าว',
  'errors.autofill_disabled': 'เว็บไซต์นี้ปิดการส่งต่อรหัสผ่านไว้ในการตั้งค่าความปลอดภัย',
  'errors.credential_not_applicable': 'บัญชีนี้ไม่ได้ใช้ผู้จัดการรหัสผ่าน',
  'errors.origin_mismatch': 'ส่งต่อรหัสผ่านได้เฉพาะต้นทางของเว็บไซต์ที่ลงทะเบียนไว้ตรงกันเท่านั้น',
  'errors.reauth_required': 'กรอกรหัสผ่านหลักอีกครั้งเพื่ออนุญาตการส่งต่อรหัสผ่าน',
  'errors.credential_missing': 'ไม่มีรหัสผ่านบันทึกไว้สำหรับบัญชีนี้',
  'errors.clipboard_unavailable': 'คลิปบอร์ดของระบบใช้งานไม่ได้ จึงไม่สามารถส่งต่อรหัสผ่านได้',
  'errors.website_not_found': 'ไม่มีเว็บไซต์นี้ในทะเบียนแล้ว',
  'errors.account_not_found': 'ไม่มีบัญชีนี้แล้ว',
  'errors.last_account': 'เว็บไซต์ต้องมีอย่างน้อยหนึ่งบัญชี กรุณาลบทั้งเว็บไซต์แทน',
  'errors.database_error': 'ฐานข้อมูลท้องถิ่นของห้องนิรภัยไม่สามารถทำรายการได้',
  'errors.storage_unavailable': 'ไม่สามารถเปิดข้อมูลห้องนิรภัยบนไดรฟ์นี้ได้ ตรวจสอบแฟลชไดรฟ์หรือสิทธิ์การเข้าถึง',
  'errors.vault_error': 'ห้องนิรภัยไม่สามารถทำการเข้ารหัสได้',
  'errors.vault_unavailable': 'ห้องนิรภัยใช้งานไม่ได้ชั่วคราว กรุณาลองอีกครั้ง',
  'errors.workspace_error': 'ไม่สามารถเตรียมพื้นที่ทำงานของเบราว์เซอร์เฉพาะได้',
  'errors.invalid_input': 'ข้อมูลบางส่วนไม่ถูกต้อง ตรวจสอบฟอร์มแล้วลองอีกครั้ง',
  'errors.name_invalid': 'ชื่อเว็บไซต์มีอักขระที่ไม่รองรับ',
  'errors.account_name_invalid': 'ชื่อที่แสดงของบัญชีมีอักขระที่ไม่รองรับ',
  'errors.icon_domain_mismatch': 'URL ไอคอนต้องโฮสต์อยู่บนโดเมนของเว็บไซต์นี้เท่านั้น',
  'errors.insecure_origin': 'ปิดการส่งต่อรหัสผ่านสำหรับเว็บไซต์ที่ไม่ได้ใช้ HTTPS',
  'errors.wipe_failed':
    'ไม่สามารถลบพื้นที่ทำงานของเบราว์เซอร์ชั่วคราวได้ ปิดหน้าต่างเบราว์เซอร์ของ USB KEY ที่เปิดอยู่แล้วลองอีกครั้ง',
  'errors.profile_encode_failed':
    'โปรไฟล์เบราว์เซอร์มีรายการที่ไม่สามารถจัดเก็บแบบพอร์ตเทเบิลในห้องนิรภัยได้',
  'errors.unknown': 'เกิดข้อผิดพลาด กรุณาลองอีกครั้ง',
};

const STORAGE_KEY = 'usbkey.lang';

export type Lang = 'en' | 'th';

export interface I18nContextValue {
  lang: Lang;
  setLang: (lang: Lang) => void;
  t: (key: I18nKey, vars?: Record<string, string | number>) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

function detectInitialLang(): Lang {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored === 'en' || stored === 'th') return stored;
  } catch {
    // storage unavailable — fall through
  }
  if (typeof navigator !== 'undefined' && navigator.language?.toLowerCase().startsWith('th')) {
    return 'th';
  }
  return 'en';
}

export function translate(
  lang: Lang,
  key: I18nKey,
  vars?: Record<string, string | number>,
): string {
  const dict = lang === 'th' ? th : en;
  const template: string = dict[key] ?? en[key] ?? key;
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (_match, name: string) =>
    name in vars ? String(vars[name]) : `{${name}}`,
  );
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(detectInitialLang);

  useEffect(() => {
    document.documentElement.lang = lang;
    try {
      window.localStorage.setItem(STORAGE_KEY, lang);
    } catch {
      // ignore storage errors
    }
  }, [lang]);

  const setLang = useCallback((next: Lang) => setLangState(next), []);
  const t = useCallback(
    (key: I18nKey, vars?: Record<string, string | number>) => translate(lang, key, vars),
    [lang],
  );
  const value = useMemo(() => ({ lang, setLang, t }), [lang, setLang, t]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used inside I18nProvider');
  return ctx;
}
