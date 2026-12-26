//! Test-only fakes and helpers shared by unit tests. Never compiled into release binaries.

use crate::browser::BrowserLauncher;
use crate::error::AppResult;
use crate::models::BrowserInfo;
use crate::state::{AppState, ClipboardWriter};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

#[derive(Default)]
pub struct FakeBrowserLauncher {
    pub calls: Mutex<Vec<(String, PathBuf)>>,
    pub terminated: Mutex<Vec<u32>>,
    pub fail: AtomicBool,
    pub available: bool,
}

impl FakeBrowserLauncher {
    pub fn available() -> Arc<Self> {
        Arc::new(Self {
            calls: Mutex::new(Vec::new()),
            terminated: Mutex::new(Vec::new()),
            fail: AtomicBool::new(false),
            available: true,
        })
    }

    /// A launcher that mimics "no Chromium browser installed" and never spawns anything.
    pub fn unavailable() -> Arc<Self> {
        Arc::new(Self {
            calls: Mutex::new(Vec::new()),
            terminated: Mutex::new(Vec::new()),
            fail: AtomicBool::new(false),
            available: false,
        })
    }

    pub fn fail_next(&self) {
        self.fail.store(true, Ordering::SeqCst);
    }

    pub fn calls(&self) -> Vec<(String, PathBuf)> {
        self.calls.lock().unwrap().clone()
    }

    pub fn terminated(&self) -> Vec<u32> {
        self.terminated.lock().unwrap().clone()
    }
}

impl BrowserLauncher for FakeBrowserLauncher {
    fn detect(&self) -> BrowserInfo {
        BrowserInfo {
            available: self.available,
            name: if self.available {
                Some("Fake Edge".to_string())
            } else {
                None
            },
            path: if self.available {
                Some("fake-browser".to_string())
            } else {
                None
            },
        }
    }

    fn launch(&self, url: &str, user_data_dir: &Path) -> Result<u32, String> {
        if !self.available {
            return Err("No Chromium-based browser was found.".to_string());
        }
        if self.fail.swap(false, Ordering::SeqCst) {
            return Err("The dedicated browser could not be started.".to_string());
        }
        let mut calls = self.calls.lock().unwrap();
        calls.push((url.to_string(), user_data_dir.to_path_buf()));
        Ok(4242 + calls.len() as u32)
    }

    fn terminate(&self, pid: u32) {
        self.terminated.lock().unwrap().push(pid);
    }
}

#[derive(Default)]
pub struct FakeClipboard {
    pub content: Mutex<Option<String>>,
    pub writes: Mutex<usize>,
    pub clears: Mutex<usize>,
}

impl FakeClipboard {
    pub fn new() -> Arc<Self> {
        Arc::new(Self::default())
    }

    pub fn content(&self) -> Option<String> {
        self.content.lock().unwrap().clone()
    }
}

impl ClipboardWriter for FakeClipboard {
    fn write_text(&self, text: &str) -> Result<(), String> {
        *self.content.lock().unwrap() = Some(text.to_string());
        *self.writes.lock().unwrap() += 1;
        Ok(())
    }

    fn clear_if_matches(&self, expected: &str) -> Result<(), String> {
        let mut guard = self.content.lock().unwrap();
        if guard.as_deref() == Some(expected) {
            *guard = None;
            *self.clears.lock().unwrap() += 1;
        }
        Ok(())
    }
}

pub struct TestHarness {
    pub _dir: tempfile::TempDir,
    pub state: AppState,
    pub browser: Arc<FakeBrowserLauncher>,
    pub clipboard: Arc<FakeClipboard>,
}

pub async fn harness() -> TestHarness {
    let dir = tempfile::tempdir().unwrap();
    let browser = FakeBrowserLauncher::available();
    let clipboard = FakeClipboard::new();
    let state =
        AppState::new_for_tests(dir.path().to_path_buf(), browser.clone(), clipboard.clone())
            .await
            .unwrap();
    TestHarness {
        _dir: dir,
        state,
        browser,
        clipboard,
    }
}

pub async fn init_vault(state: &AppState, password: &str) -> AppResult<()> {
    state
        .vault
        .initialize(&state.pool, password, state.vault_params)
        .await
}

/// Walk a directory and return relative file paths (forward slashes) for tests.
pub fn list_files(root: &Path) -> Vec<String> {
    fn walk(base: &Path, dir: &Path, out: &mut Vec<String>) {
        if let Ok(entries) = std::fs::read_dir(dir) {
            for entry in entries.flatten() {
                let path = entry.path();
                if path.is_dir() {
                    walk(base, &path, out);
                } else if let Ok(rel) = path.strip_prefix(base) {
                    out.push(rel.to_string_lossy().replace('\\', "/"));
                }
            }
        }
    }
    let mut out = Vec::new();
    if root.exists() {
        walk(root, root, &mut out);
    }
    out.sort();
    out
}
