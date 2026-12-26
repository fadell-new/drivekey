-- USB KEY Identity Vault — initial schema
-- Secrets are never stored here in plaintext. Sensitive rows live only in
-- vault_secrets / vault_blobs as AES-256-GCM ciphertext sealed by the Vault.

CREATE TABLE IF NOT EXISTS websites (
    id                TEXT PRIMARY KEY NOT NULL,
    name              TEXT NOT NULL CHECK (length(name) BETWEEN 2 AND 80),
    url               TEXT NOT NULL,
    normalized_origin TEXT NOT NULL,
    domain            TEXT NOT NULL,
    category          TEXT NOT NULL CHECK (category IN (
        'productivity','developer','finance','social','shopping',
        'entertainment','education','government','healthcare','other'
    )),
    description       TEXT,
    icon_url          TEXT,
    created_at        INTEGER NOT NULL,
    updated_at        INTEGER NOT NULL,
    UNIQUE (domain),
    CHECK (domain = lower(domain))
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_websites_origin ON websites (normalized_origin);
CREATE INDEX IF NOT EXISTS idx_websites_domain ON websites (domain);

CREATE TABLE IF NOT EXISTS website_settings (
    website_id                  TEXT PRIMARY KEY NOT NULL REFERENCES websites (id) ON DELETE CASCADE,
    auto_open                   INTEGER NOT NULL DEFAULT 0 CHECK (auto_open IN (0, 1)),
    require_unlock              INTEGER NOT NULL DEFAULT 1 CHECK (require_unlock IN (0, 1)),
    require_auth_before_autofill INTEGER NOT NULL DEFAULT 1 CHECK (require_auth_before_autofill IN (0, 1)),
    enforce_https               INTEGER NOT NULL DEFAULT 1 CHECK (enforce_https IN (0, 1)),
    disable_autofill            INTEGER NOT NULL DEFAULT 0 CHECK (disable_autofill IN (0, 1)),
    clear_workspace_on_exit     INTEGER NOT NULL DEFAULT 1 CHECK (clear_workspace_on_exit IN (0, 1)),
    reauth_notification         INTEGER NOT NULL DEFAULT 1 CHECK (reauth_notification IN (0, 1)),
    session_persistence         INTEGER NOT NULL DEFAULT 1 CHECK (session_persistence IN (0, 1)),
    domain_allowlist            TEXT NOT NULL DEFAULT '[]',
    updated_at                  INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS accounts (
    id                  TEXT PRIMARY KEY NOT NULL,
    website_id          TEXT NOT NULL REFERENCES websites (id) ON DELETE CASCADE,
    display_name        TEXT NOT NULL CHECK (length(display_name) BETWEEN 2 AND 60),
    username_label      TEXT NOT NULL,
    description         TEXT,
    color               TEXT NOT NULL,
    icon                TEXT NOT NULL,
    authentication_type TEXT NOT NULL CHECK (authentication_type IN (
        'browser_session','credential_manager','passkey','manual'
    )),
    profile_id          TEXT,
    created_at          INTEGER NOT NULL,
    updated_at          INTEGER NOT NULL,
    UNIQUE (website_id, id),
    CHECK (authentication_type IN ('browser_session','credential_manager','passkey','manual'))
);

CREATE INDEX IF NOT EXISTS idx_accounts_website ON accounts (website_id);
CREATE INDEX IF NOT EXISTS idx_accounts_website_created ON accounts (website_id, created_at, id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_accounts_identity
    ON accounts (website_id, lower(username_label), authentication_type);

CREATE TABLE IF NOT EXISTS session_metadata (
    id                    TEXT PRIMARY KEY NOT NULL,
    account_id            TEXT NOT NULL UNIQUE REFERENCES accounts (id) ON DELETE CASCADE,
    profile_id            TEXT,
    availability          TEXT NOT NULL DEFAULT 'unknown' CHECK (availability IN (
        'unknown','pending','available','unavailable','expired'
    )),
    last_authenticated_at INTEGER,
    last_checked_at       INTEGER,
    updated_at            INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_session_account ON session_metadata (account_id);

CREATE TABLE IF NOT EXISTS vault_meta (
    id                INTEGER PRIMARY KEY CHECK (id = 1),
    kdf               TEXT NOT NULL CHECK (kdf = 'argon2id'),
    salt              BLOB NOT NULL,
    m_cost            INTEGER NOT NULL CHECK (m_cost > 0),
    t_cost            INTEGER NOT NULL CHECK (t_cost > 0),
    p_cost            INTEGER NOT NULL CHECK (p_cost > 0),
    verifier_nonce    BLOB NOT NULL,
    verifier_ciphertext BLOB NOT NULL,
    created_at        INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS vault_secrets (
    id         TEXT PRIMARY KEY NOT NULL,
    website_id TEXT NOT NULL,
    account_id TEXT NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
    kind       TEXT NOT NULL CHECK (kind IN ('password')),
    nonce      BLOB NOT NULL,
    ciphertext BLOB NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    UNIQUE (account_id, kind),
    FOREIGN KEY (website_id, account_id) REFERENCES accounts (website_id, id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_vault_secrets_account ON vault_secrets (account_id);
CREATE INDEX IF NOT EXISTS idx_vault_secrets_website ON vault_secrets (website_id);

CREATE TABLE IF NOT EXISTS vault_blobs (
    id         TEXT PRIMARY KEY NOT NULL,
    website_id TEXT NOT NULL,
    account_id TEXT NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
    kind       TEXT NOT NULL CHECK (kind IN ('browser_profile')),
    nonce      BLOB NOT NULL,
    ciphertext BLOB NOT NULL,
    size_bytes INTEGER NOT NULL CHECK (size_bytes > 0),
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    UNIQUE (account_id, kind),
    FOREIGN KEY (website_id, account_id) REFERENCES accounts (website_id, id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_vault_blobs_account ON vault_blobs (account_id);
CREATE INDEX IF NOT EXISTS idx_vault_blobs_website ON vault_blobs (website_id);

-- Invariants enforced even if application code races:
-- 1. Encrypted material is AAD-bound to (website, account, domain); once any secret or profile
--    blob exists, the website's domain/origin cannot change.
CREATE TRIGGER IF NOT EXISTS trg_websites_domain_locked
BEFORE UPDATE OF domain, normalized_origin ON websites
WHEN (NEW.domain <> OLD.domain OR NEW.normalized_origin <> OLD.normalized_origin)
 AND (
    EXISTS (SELECT 1 FROM vault_secrets WHERE website_id = OLD.id)
    OR EXISTS (SELECT 1 FROM vault_blobs WHERE website_id = OLD.id)
 )
BEGIN
    SELECT RAISE(ABORT, 'domain_locked');
END;

-- 2. A website must always keep at least one account. Direct account deletion of the last
--    account is refused; deleting the website itself (FK cascade) is allowed.
CREATE TRIGGER IF NOT EXISTS trg_accounts_keep_last
BEFORE DELETE ON accounts
WHEN (SELECT COUNT(*) FROM accounts WHERE website_id = OLD.website_id) <= 1
 AND EXISTS (SELECT 1 FROM websites WHERE id = OLD.website_id)
BEGIN
    SELECT RAISE(ABORT, 'last_account');
END;
