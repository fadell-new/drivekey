//! Vault cryptography: Argon2id master key derivation + AES-256-GCM authenticated encryption.
//!
//! - The derived key exists only in memory while the Vault is unlocked and is zeroized on lock.
//! - Every sealed value carries its own random 96-bit nonce and a caller-supplied AAD binding it
//!   to its logical owner (website + account + domain + purpose).
//! - No plaintext secret is ever persisted, logged, or returned through IPC.

use crate::error::{AppError, AppResult};
use crate::models::{now_ms, VaultStatusView};
use aes_gcm::aead::{Aead, Payload};
use aes_gcm::{Aes256Gcm, KeyInit, Nonce};
use argon2::{Algorithm, Argon2, Params, Version};
use rand::rngs::OsRng;
use rand::RngCore;
use sqlx::{Row, SqlitePool};
use std::sync::{Arc, Mutex};
use zeroize::Zeroizing;

pub const MIN_MASTER_PASSWORD_CHARS: usize = 10;
pub const MAX_MASTER_PASSWORD_CHARS: usize = 256;
pub const SALT_LEN: usize = 16;
pub const NONCE_LEN: usize = 12;
pub const KEY_LEN: usize = 32;

const VERIFIER_PLAINTEXT: &[u8] = b"usbkey:vault:verifier:v1";
const VERIFIER_AAD: &[u8] = b"usbkey:v1:vault_verifier";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct VaultParams {
    /// Argon2 memory cost in KiB.
    pub m_cost_kib: u32,
    pub t_cost: u32,
    pub p_cost: u32,
}

/// OWASP-aligned baseline (19 MiB, 2 iterations, 1 lane) for interactive desktop unlock.
pub const PRODUCTION_VAULT_PARAMS: VaultParams = VaultParams {
    m_cost_kib: 19_456,
    t_cost: 2,
    p_cost: 1,
};

/// Faster parameters used ONLY by unit tests so the suite remains practical. Never used in production.
pub const TEST_VAULT_PARAMS: VaultParams = VaultParams {
    m_cost_kib: 4_096,
    t_cost: 1,
    p_cost: 1,
};

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Sealed {
    pub nonce: Vec<u8>,
    pub ciphertext: Vec<u8>,
}

#[derive(Clone, Default)]
pub struct VaultService {
    key: Arc<Mutex<Option<Zeroizing<[u8; KEY_LEN]>>>>,
}

impl VaultService {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn is_unlocked(&self) -> bool {
        self.key.lock().map(|g| g.is_some()).unwrap_or(false)
    }

    /// Drop and zeroize the in-memory key. Use after locking, emergency lock or USB removal.
    pub fn lock(&self) {
        if let Ok(mut guard) = self.key.lock() {
            *guard = None;
        }
    }

    fn set_key(&self, key: Zeroizing<[u8; KEY_LEN]>) -> AppResult<()> {
        let mut guard = self.key.lock().map_err(|_| {
            AppError::new("vault_unavailable", "The Vault is temporarily unavailable.")
        })?;
        *guard = Some(key);
        Ok(())
    }

    fn with_key<T>(&self, f: impl FnOnce(&[u8; KEY_LEN]) -> AppResult<T>) -> AppResult<T> {
        let guard = self.key.lock().map_err(|_| {
            AppError::new("vault_unavailable", "The Vault is temporarily unavailable.")
        })?;
        match guard.as_ref() {
            Some(key) => f(key),
            None => Err(vault_locked_error()),
        }
    }

    pub async fn is_initialized(pool: &SqlitePool) -> AppResult<bool> {
        let row = sqlx::query("SELECT 1 FROM vault_meta WHERE id = 1")
            .fetch_optional(pool)
            .await
            .map_err(|_| AppError::database())?;
        Ok(row.is_some())
    }

    /// First-run setup: validate master password, derive key, store KDF metadata + encrypted verifier.
    pub async fn initialize(
        &self,
        pool: &SqlitePool,
        password: &str,
        params: VaultParams,
    ) -> AppResult<()> {
        validate_master_password(password)?;
        if Self::is_initialized(pool).await? {
            return Err(AppError::new(
                "vault_already_initialized",
                "The Vault is already set up. Unlock it with your master password.",
            ));
        }
        let mut salt = [0u8; SALT_LEN];
        let mut rng = OsRng;
        rng.fill_bytes(&mut salt);
        let key = derive_key(password, &salt, params)?;
        let cipher = Aes256Gcm::new_from_slice(key.as_slice())
            .map_err(|_| AppError::new("vault_error", "The Vault could not be initialized."))?;
        let mut nonce_bytes = [0u8; NONCE_LEN];
        rng.fill_bytes(&mut nonce_bytes);
        let verifier_ciphertext = cipher
            .encrypt(
                Nonce::from_slice(&nonce_bytes),
                Payload {
                    msg: VERIFIER_PLAINTEXT,
                    aad: VERIFIER_AAD,
                },
            )
            .map_err(|_| AppError::new("vault_error", "The Vault could not be initialized."))?;

        let insert = sqlx::query(
            "INSERT INTO vault_meta (id, kdf, salt, m_cost, t_cost, p_cost, verifier_nonce, verifier_ciphertext, created_at) \
             VALUES (1, 'argon2id', ?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(&salt[..])
        .bind(params.m_cost_kib as i64)
        .bind(params.t_cost as i64)
        .bind(params.p_cost as i64)
        .bind(&nonce_bytes[..])
        .bind(&verifier_ciphertext)
        .bind(now_ms())
        .execute(pool)
        .await;

        match insert {
            Ok(_) => {
                self.set_key(key)?;
                Ok(())
            }
            Err(e) if crate::db::is_unique_violation(&e) => Err(AppError::new(
                "vault_already_initialized",
                "The Vault is already set up. Unlock it with your master password.",
            )),
            Err(_) => Err(AppError::database()),
        }
    }

    /// Derive the key from the stored salt/params and verify it against the encrypted verifier.
    pub async fn unlock(&self, pool: &SqlitePool, password: &str) -> AppResult<()> {
        let meta = load_meta(pool)
            .await?
            .ok_or_else(vault_not_initialized_error)?;
        let key = derive_key(password, &meta.salt, meta.params)?;
        if !verify_with_key(&key, &meta.verifier_nonce, &meta.verifier_ciphertext) {
            return Err(AppError::new(
                "invalid_master_password",
                "That master password is not correct.",
            ));
        }
        self.set_key(key)
    }

    /// Re-authentication helper: checks the master password without changing the lock state.
    pub async fn verify_password(pool: &SqlitePool, password: &str) -> AppResult<bool> {
        let meta = load_meta(pool)
            .await?
            .ok_or_else(vault_not_initialized_error)?;
        let key = derive_key(password, &meta.salt, meta.params)?;
        Ok(verify_with_key(
            &key,
            &meta.verifier_nonce,
            &meta.verifier_ciphertext,
        ))
    }

    /// Encrypt arbitrary bytes with a fresh random nonce. Requires an unlocked Vault.
    pub fn seal(&self, plaintext: &[u8], aad: &[u8]) -> AppResult<Sealed> {
        self.with_key(|key| {
            let cipher = Aes256Gcm::new_from_slice(key)
                .map_err(|_| AppError::new("vault_error", "The Vault could not encrypt data."))?;
            let mut nonce_bytes = [0u8; NONCE_LEN];
            let mut rng = OsRng;
            rng.fill_bytes(&mut nonce_bytes);
            let ciphertext = cipher
                .encrypt(
                    Nonce::from_slice(&nonce_bytes),
                    Payload {
                        msg: plaintext,
                        aad,
                    },
                )
                .map_err(|_| AppError::new("vault_error", "The Vault could not encrypt data."))?;
            Ok(Sealed {
                nonce: nonce_bytes.to_vec(),
                ciphertext,
            })
        })
    }

    /// Decrypt bytes sealed with the same AAD. Tampering, wrong AAD or wrong key fail closed.
    pub fn open(&self, nonce: &[u8], ciphertext: &[u8], aad: &[u8]) -> AppResult<Vec<u8>> {
        self.with_key(|key| {
            if nonce.len() != NONCE_LEN {
                return Err(recovery_required_error());
            }
            let cipher = Aes256Gcm::new_from_slice(key)
                .map_err(|_| AppError::new("vault_error", "The Vault could not decrypt data."))?;
            cipher
                .decrypt(
                    Nonce::from_slice(nonce),
                    Payload {
                        msg: ciphertext,
                        aad,
                    },
                )
                .map_err(|_| recovery_required_error())
        })
    }

    pub async fn status(
        &self,
        pool: &SqlitePool,
        emergency_locked: bool,
    ) -> AppResult<VaultStatusView> {
        let meta = load_meta(pool).await?;
        let unlocked = self.is_unlocked();
        Ok(VaultStatusView {
            initialized: meta.is_some(),
            unlocked,
            emergency_locked,
            kdf: meta.as_ref().map(|_| "argon2id".to_string()),
            memory_kib: meta.as_ref().map(|m| m.params.m_cost_kib),
            time_cost: meta.as_ref().map(|m| m.params.t_cost),
            parallelism: meta.as_ref().map(|m| m.params.p_cost),
        })
    }
}

pub fn vault_locked_error() -> AppError {
    AppError::new(
        "vault_locked",
        "The Vault is locked. Unlock it with your master password to continue.",
    )
}

fn vault_not_initialized_error() -> AppError {
    AppError::new(
        "vault_not_initialized",
        "The Vault has not been set up yet. Create a master password first.",
    )
}

fn recovery_required_error() -> AppError {
    AppError::new(
        "recovery_required",
        "Stored Vault data could not be decrypted. It may be corrupted or belong to a different account. Re-authenticate to create a new encrypted copy.",
    )
}

pub fn validate_master_password(password: &str) -> AppResult<()> {
    let count = password.chars().count();
    if count < MIN_MASTER_PASSWORD_CHARS {
        return Err(AppError::new(
            "weak_master_password",
            format!("Master password must be at least {MIN_MASTER_PASSWORD_CHARS} characters."),
        ));
    }
    if count > MAX_MASTER_PASSWORD_CHARS {
        return Err(AppError::new(
            "weak_master_password",
            format!("Master password must be {MAX_MASTER_PASSWORD_CHARS} characters or fewer."),
        ));
    }
    Ok(())
}

pub fn derive_key(
    password: &str,
    salt: &[u8],
    params: VaultParams,
) -> AppResult<Zeroizing<[u8; KEY_LEN]>> {
    let argon_params = Params::new(
        params.m_cost_kib,
        params.t_cost,
        params.p_cost,
        Some(KEY_LEN),
    )
    .map_err(|_| AppError::new("vault_error", "Invalid Vault key derivation parameters."))?;
    let argon = Argon2::new(Algorithm::Argon2id, Version::V0x13, argon_params);
    let mut key = Zeroizing::new([0u8; KEY_LEN]);
    argon
        .hash_password_into(password.as_bytes(), salt, &mut *key)
        .map_err(|_| AppError::new("vault_error", "The Vault key could not be derived."))?;
    Ok(key)
}

fn verify_with_key(key: &[u8; KEY_LEN], nonce: &[u8], ciphertext: &[u8]) -> bool {
    if nonce.len() != NONCE_LEN {
        return false;
    }
    let Ok(cipher) = Aes256Gcm::new_from_slice(key) else {
        return false;
    };
    match cipher.decrypt(
        Nonce::from_slice(nonce),
        Payload {
            msg: ciphertext,
            aad: VERIFIER_AAD,
        },
    ) {
        Ok(plaintext) => plaintext == VERIFIER_PLAINTEXT,
        Err(_) => false,
    }
}

struct VaultMeta {
    params: VaultParams,
    salt: Vec<u8>,
    verifier_nonce: Vec<u8>,
    verifier_ciphertext: Vec<u8>,
}

async fn load_meta(pool: &SqlitePool) -> AppResult<Option<VaultMeta>> {
    let row = sqlx::query(
        "SELECT kdf, salt, m_cost, t_cost, p_cost, verifier_nonce, verifier_ciphertext FROM vault_meta WHERE id = 1",
    )
    .fetch_optional(pool)
    .await
    .map_err(|_| AppError::database())?;
    let Some(row) = row else {
        return Ok(None);
    };
    let kdf: String = row.try_get("kdf").map_err(|_| AppError::database())?;
    if kdf != "argon2id" {
        return Err(AppError::new(
            "vault_error",
            "Unsupported Vault key derivation algorithm.",
        ));
    }
    let salt: Vec<u8> = row.try_get("salt").map_err(|_| AppError::database())?;
    let m_cost: i64 = row.try_get("m_cost").map_err(|_| AppError::database())?;
    let t_cost: i64 = row.try_get("t_cost").map_err(|_| AppError::database())?;
    let p_cost: i64 = row.try_get("p_cost").map_err(|_| AppError::database())?;
    // Never trust KDF costs read from a tampered database: clamp before Argon2 allocates.
    if !(1..=262_144).contains(&m_cost)
        || !(1..=16).contains(&t_cost)
        || !(1..=16).contains(&p_cost)
    {
        return Err(AppError::new(
            "vault_error",
            "The Vault key derivation parameters are outside the supported range.",
        ));
    }
    let verifier_nonce: Vec<u8> = row
        .try_get("verifier_nonce")
        .map_err(|_| AppError::database())?;
    let verifier_ciphertext: Vec<u8> = row
        .try_get("verifier_ciphertext")
        .map_err(|_| AppError::database())?;
    Ok(Some(VaultMeta {
        params: VaultParams {
            m_cost_kib: u32::try_from(m_cost).unwrap_or(0),
            t_cost: u32::try_from(t_cost).unwrap_or(0),
            p_cost: u32::try_from(p_cost).unwrap_or(0),
        },
        salt,
        verifier_nonce,
        verifier_ciphertext,
    }))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db;

    async fn setup() -> (tempfile::TempDir, SqlitePool, VaultService) {
        let dir = tempfile::tempdir().unwrap();
        let pool = db::connect(&dir.path().join("vault.db")).await.unwrap();
        let vault = VaultService::new();
        vault
            .initialize(&pool, "correct horse battery", TEST_VAULT_PARAMS)
            .await
            .unwrap();
        (dir, pool, vault)
    }

    #[test]
    fn production_parameters_meet_baseline() {
        const {
            assert!(PRODUCTION_VAULT_PARAMS.m_cost_kib >= 19_456);
            assert!(PRODUCTION_VAULT_PARAMS.t_cost >= 2);
            assert!(PRODUCTION_VAULT_PARAMS.p_cost >= 1);
            assert!(MIN_MASTER_PASSWORD_CHARS >= 10);
        }
        assert_eq!(NONCE_LEN, 12);
        assert_eq!(KEY_LEN, 32);
    }

    #[tokio::test]
    async fn initialize_unlock_lock_lifecycle() {
        let (_dir, pool, vault) = setup().await;
        assert!(VaultService::is_initialized(&pool).await.unwrap());
        assert!(vault.is_unlocked());

        // Re-initialization is refused.
        let again = vault
            .initialize(&pool, "another long password", TEST_VAULT_PARAMS)
            .await
            .unwrap_err();
        assert_eq!(again.code, "vault_already_initialized");

        vault.lock();
        assert!(!vault.is_unlocked());
        assert_eq!(
            vault.seal(b"data", b"aad").unwrap_err().code,
            "vault_locked"
        );
        assert_eq!(
            vault.open(&[0u8; 12], b"ct", b"aad").unwrap_err().code,
            "vault_locked"
        );

        let wrong = vault.unlock(&pool, "wrong password!!").await.unwrap_err();
        assert_eq!(wrong.code, "invalid_master_password");
        assert!(!vault.is_unlocked());

        vault.unlock(&pool, "correct horse battery").await.unwrap();
        assert!(vault.is_unlocked());
    }

    #[tokio::test]
    async fn weak_master_password_is_rejected() {
        let dir = tempfile::tempdir().unwrap();
        let pool = db::connect(&dir.path().join("vault.db")).await.unwrap();
        let vault = VaultService::new();
        let err = vault
            .initialize(&pool, "short", TEST_VAULT_PARAMS)
            .await
            .unwrap_err();
        assert_eq!(err.code, "weak_master_password");
        assert!(!VaultService::is_initialized(&pool).await.unwrap());
        assert!(VaultService::verify_password(&pool, "short").await.is_err());
    }

    #[tokio::test]
    async fn seal_open_roundtrip_and_aad_binding() {
        let (_dir, _pool, vault) = setup().await;
        let sealed_a = vault.seal(b"secret-value", b"account-a").unwrap();
        let sealed_b = vault.seal(b"secret-value", b"account-a").unwrap();
        // Fresh random nonce per seal → ciphertext differs.
        assert_ne!(sealed_a.nonce, sealed_b.nonce);
        assert_ne!(sealed_a.ciphertext, sealed_b.ciphertext);
        assert_eq!(sealed_a.nonce.len(), NONCE_LEN);

        let opened = vault
            .open(&sealed_a.nonce, &sealed_a.ciphertext, b"account-a")
            .unwrap();
        assert_eq!(opened, b"secret-value");

        // Ciphertext moved to a different account/domain (different AAD) must fail.
        let moved = vault
            .open(&sealed_a.nonce, &sealed_a.ciphertext, b"account-b")
            .unwrap_err();
        assert_eq!(moved.code, "recovery_required");

        // Tampered ciphertext must fail.
        let mut tampered = sealed_a.ciphertext.clone();
        tampered[0] ^= 0x01;
        assert_eq!(
            vault
                .open(&sealed_a.nonce, &tampered, b"account-a")
                .unwrap_err()
                .code,
            "recovery_required"
        );

        // Tampered nonce / tag must fail.
        let mut bad_nonce = sealed_a.nonce.clone();
        bad_nonce[11] ^= 0x80;
        assert_eq!(
            vault
                .open(&bad_nonce, &sealed_a.ciphertext, b"account-a")
                .unwrap_err()
                .code,
            "recovery_required"
        );
        assert_eq!(
            vault
                .open(&[1, 2, 3], &sealed_a.ciphertext, b"account-a")
                .unwrap_err()
                .code,
            "recovery_required"
        );

        // Same plaintext under a different key fails.
        vault.lock();
        assert_eq!(
            vault
                .open(&sealed_a.nonce, &sealed_a.ciphertext, b"account-a")
                .unwrap_err()
                .code,
            "vault_locked"
        );
    }

    #[tokio::test]
    async fn verify_password_does_not_unlock_or_leak() {
        let (_dir, pool, vault) = setup().await;
        vault.lock();
        assert!(!VaultService::verify_password(&pool, "nope-nope-nope")
            .await
            .unwrap());
        assert!(
            VaultService::verify_password(&pool, "correct horse battery")
                .await
                .unwrap()
        );
        assert!(!vault.is_unlocked());
    }

    #[tokio::test]
    async fn status_reports_kdf_metadata() {
        let (_dir, pool, vault) = setup().await;
        let status = vault.status(&pool, false).await.unwrap();
        assert!(status.initialized);
        assert!(status.unlocked);
        assert_eq!(status.kdf.as_deref(), Some("argon2id"));
        assert_eq!(status.memory_kib, Some(TEST_VAULT_PARAMS.m_cost_kib));
        assert_eq!(status.time_cost, Some(TEST_VAULT_PARAMS.t_cost));
        assert_eq!(status.parallelism, Some(TEST_VAULT_PARAMS.p_cost));
    }
}
