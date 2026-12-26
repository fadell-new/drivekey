//! Pure domain / URL validation shared by registration, allowlists, redirects and validation tests.
//!
//! Security rules:
//! - Only `https` by default; `http` only when explicitly allowed.
//! - Reject opaque/dangerous schemes (`javascript:`, `data:`, `file:`, `ftp:`, ...).
//! - Reject URL credentials (`user:pass@host`), IP literals, single-label hosts and local-only names.
//! - Normalize IDNs with UTS-46 (punycode stored; Unicode kept for display only).
//! - Reject likely homograph domains that mix Latin with Cyrillic/Greek.
//! - Allowlist matching is exact hostname equality or strict `*.suffix` label-boundary wildcard.
//!   `example.com.evil.test` never matches `example.com`.

use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use url::{Host, Url};

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NormalizedDomain {
    /// Lowercase ASCII / punycode form used for storage and comparisons.
    pub ascii: String,
    /// Unicode form used for display.
    pub unicode: String,
    pub is_idn: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NormalizedUrl {
    /// Canonical full URL (fragment removed).
    pub url: String,
    /// Canonical origin (`scheme://host[:port]`), lowercase, default port omitted.
    pub origin: String,
    pub scheme: String,
    pub domain: String,
    pub unicode_domain: String,
    pub path: String,
    pub is_idn: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DomainErrorCode {
    Empty,
    InvalidUrl,
    UnsupportedScheme,
    CredentialsInUrl,
    MissingHost,
    IpAddressNotAllowed,
    LocalHostNotAllowed,
    InvalidDomain,
    HomographSuspected,
    HttpsRequired,
    RedirectBlocked,
}

impl DomainErrorCode {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Empty => "url_required",
            Self::InvalidUrl => "invalid_url",
            Self::UnsupportedScheme => "unsupported_scheme",
            Self::CredentialsInUrl => "credentials_in_url",
            Self::MissingHost => "missing_host",
            Self::IpAddressNotAllowed => "ip_address_not_allowed",
            Self::LocalHostNotAllowed => "local_host_not_allowed",
            Self::InvalidDomain => "invalid_domain",
            Self::HomographSuspected => "homograph_suspected",
            Self::HttpsRequired => "https_required",
            Self::RedirectBlocked => "redirect_blocked",
        }
    }

    pub fn message(self) -> &'static str {
        match self {
            Self::Empty => "Enter a website address.",
            Self::InvalidUrl => "This is not a valid website address.",
            Self::UnsupportedScheme => {
                "Only http and https website addresses are supported. Other schemes are blocked."
            }
            Self::CredentialsInUrl => "Remove the username or password from the address.",
            Self::MissingHost => "The address is missing a host name.",
            Self::IpAddressNotAllowed => {
                "IP addresses are not allowed. Register a domain name instead."
            }
            Self::LocalHostNotAllowed => {
                "Local or single-label host names are not allowed. Use a public domain name."
            }
            Self::InvalidDomain => "Enter a valid domain name, for example example.com.",
            Self::HomographSuspected => {
                "This domain mixes scripts that can be confused with other sites (homograph risk)."
            }
            Self::HttpsRequired => "HTTPS is required. Use an https:// address.",
            Self::RedirectBlocked => {
                "The redirect target is outside this website's origin and domain allowlist."
            }
        }
    }
}

fn valid_scheme_chars(scheme: &str) -> bool {
    let mut chars = scheme.chars();
    match chars.next() {
        Some(first) if first.is_ascii_alphabetic() => {}
        _ => return false,
    }
    chars.all(|c| c.is_ascii_alphanumeric() || matches!(c, '+' | '-' | '.'))
}

/// Normalize and validate a bare hostname (used for domains and allowlist entries).
pub fn normalize_domain(raw: &str) -> Result<NormalizedDomain, DomainErrorCode> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err(DomainErrorCode::Empty);
    }
    if trimmed.chars().any(|c| {
        c.is_whitespace()
            || c.is_control()
            || matches!(c, '/' | ':' | '@' | '\\' | '?' | '#' | '%' | '[' | ']')
    }) {
        return Err(DomainErrorCode::InvalidDomain);
    }
    let without_dot = trimmed.strip_suffix('.').unwrap_or(trimmed);
    if without_dot.is_empty() || without_dot.starts_with('.') {
        return Err(DomainErrorCode::InvalidDomain);
    }
    // Convert Unicode domain to ASCII (UTS-46) first.
    let ascii = idna::domain_to_ascii(without_dot).map_err(|_| DomainErrorCode::InvalidDomain)?;
    let ascii = ascii.to_ascii_lowercase();
    if ascii.is_empty() || ascii.len() > 253 {
        return Err(DomainErrorCode::InvalidDomain);
    }
    let labels: Vec<&str> = ascii.split('.').collect();
    if labels.iter().any(|l| l.is_empty()) {
        return Err(DomainErrorCode::InvalidDomain);
    }
    for label in &labels {
        if label.len() > 63 {
            return Err(DomainErrorCode::InvalidDomain);
        }
        if label.starts_with('-') || label.ends_with('-') {
            return Err(DomainErrorCode::InvalidDomain);
        }
        if !label
            .chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
        {
            return Err(DomainErrorCode::InvalidDomain);
        }
    }
    // Single-label hosts and reserved local names are rejected.
    if labels.len() < 2 {
        return Err(DomainErrorCode::LocalHostNotAllowed);
    }
    if ascii == "localhost"
        || ascii.ends_with(".localhost")
        || ascii.ends_with(".local")
        || ascii.ends_with(".internal")
        || ascii.ends_with(".localdomain")
        || ascii.ends_with(".home.arpa")
        || ascii.ends_with(".lan")
    {
        return Err(DomainErrorCode::LocalHostNotAllowed);
    }
    // Public TLD shape: alphabetic (>= 2 chars) or punycode IDN TLD.
    let tld = labels.last().expect("labels non-empty");
    let valid_tld = if let Some(rest) = tld.strip_prefix("xn--") {
        rest.len() >= 2 && rest.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
    } else {
        tld.len() >= 2 && tld.chars().all(|c| c.is_ascii_alphabetic())
    };
    if !valid_tld {
        return Err(DomainErrorCode::InvalidDomain);
    }

    // Unicode display form + punycode sanity check.
    let (unicode, decode_result) = idna::domain_to_unicode(&ascii);
    if decode_result.is_err() {
        return Err(DomainErrorCode::InvalidDomain);
    }
    let unicode = unicode.to_lowercase();
    for (a_label, u_label) in ascii.split('.').zip(unicode.split('.')) {
        if a_label.starts_with("xn--") && a_label == u_label {
            // Invalid punycode that was left undecoded.
            return Err(DomainErrorCode::InvalidDomain);
        }
    }
    let is_idn = ascii != unicode || ascii.split('.').any(|l| l.starts_with("xn--"));
    if is_idn && homograph_suspected(&unicode) {
        return Err(DomainErrorCode::HomographSuspected);
    }
    if homograph_suspected(&unicode) {
        return Err(DomainErrorCode::HomographSuspected);
    }

    Ok(NormalizedDomain {
        ascii,
        unicode,
        is_idn,
    })
}

fn is_local_host_raw(host: &str) -> bool {
    let h = host.trim_end_matches('.').to_ascii_lowercase();
    !h.contains('.')
        || h == "localhost"
        || h.ends_with(".localhost")
        || h.ends_with(".local")
        || h.ends_with(".internal")
        || h.ends_with(".localdomain")
        || h.ends_with(".home.arpa")
        || h.ends_with(".lan")
}

/// Normalize a website URL. If no scheme is given, `https://` is assumed.
pub fn normalize_website_url(
    raw: &str,
    allow_http: bool,
) -> Result<NormalizedUrl, DomainErrorCode> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err(DomainErrorCode::Empty);
    }
    if trimmed
        .chars()
        .any(|c| c.is_whitespace() || c.is_control() || c == '\\')
    {
        return Err(DomainErrorCode::InvalidUrl);
    }

    if trimmed.starts_with("//") {
        // Protocol-relative URLs are not accepted; require an explicit https:// address.
        return Err(DomainErrorCode::InvalidUrl);
    }

    let candidate: String = if let Some(colon) = trimmed.find(':') {
        let head = &trimmed[..colon];
        let rest = &trimmed[colon..];
        if valid_scheme_chars(head) && !head.contains('.') {
            let lower = head.to_ascii_lowercase();
            if lower == "http" || lower == "https" {
                if !rest.starts_with("://") {
                    return Err(DomainErrorCode::InvalidUrl);
                }
                trimmed.to_string()
            } else {
                // javascript:, data:, file:, blob:, vbscript:, mailto:, custom-scheme:// ...
                return Err(DomainErrorCode::UnsupportedScheme);
            }
        } else if rest.starts_with("://") {
            return Err(DomainErrorCode::InvalidUrl);
        } else {
            // host:port form, e.g. example.com:8443/path
            format!("https://{trimmed}")
        }
    } else {
        format!("https://{trimmed}")
    };

    let mut parsed = Url::parse(&candidate).map_err(|_| DomainErrorCode::InvalidUrl)?;
    let scheme = parsed.scheme().to_ascii_lowercase();
    if scheme != "http" && scheme != "https" {
        return Err(DomainErrorCode::UnsupportedScheme);
    }
    if !parsed.username().is_empty() || parsed.password().is_some() {
        return Err(DomainErrorCode::CredentialsInUrl);
    }
    let host = match parsed.host() {
        None => return Err(DomainErrorCode::MissingHost),
        Some(Host::Ipv4(_)) | Some(Host::Ipv6(_)) => {
            return Err(DomainErrorCode::IpAddressNotAllowed)
        }
        Some(Host::Domain(d)) => d.to_string(),
    };
    if is_local_host_raw(&host) {
        return Err(DomainErrorCode::LocalHostNotAllowed);
    }
    let domain = normalize_domain(&host)?;
    if scheme == "http" && !allow_http {
        return Err(DomainErrorCode::HttpsRequired);
    }
    parsed
        .set_host(Some(&domain.ascii))
        .map_err(|_| DomainErrorCode::InvalidDomain)?;
    parsed.set_fragment(None);
    let origin = parsed.origin().ascii_serialization();
    if !origin.starts_with("https://") && !origin.starts_with("http://") {
        return Err(DomainErrorCode::InvalidUrl);
    }
    let path = parsed.path().to_string();
    let url = parsed.to_string();

    Ok(NormalizedUrl {
        url,
        origin,
        scheme,
        domain: domain.ascii,
        unicode_domain: domain.unicode,
        path,
        is_idn: domain.is_idn,
    })
}

// ---------------------------------------------------------------------------
// Homograph (mixed-script) detection
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
enum Script {
    Latin,
    Greek,
    Cyrillic,
    Cherokee,
    Hebrew,
    Arabic,
    Thai,
    Devanagari,
    Han,
    Hiragana,
    Katakana,
    Hangul,
}

fn script_of(c: char) -> Option<Script> {
    let cp = c as u32;
    if c.is_ascii_alphabetic() {
        return Some(Script::Latin);
    }
    match cp {
        0x00C0..=0x024F | 0x1E00..=0x1EFF | 0x2C60..=0x2C7F | 0xA720..=0xA7FF => {
            Some(Script::Latin)
        }
        0x0370..=0x03FF | 0x1F00..=0x1FFF => Some(Script::Greek),
        0x0400..=0x052F | 0x2DE0..=0x2DFF | 0xA640..=0xA69F => Some(Script::Cyrillic),
        0x13A0..=0x13FF | 0xAB70..=0xABBF => Some(Script::Cherokee),
        0x0590..=0x05FF => Some(Script::Hebrew),
        0x0600..=0x06FF | 0x0750..=0x077F | 0x08A0..=0x08FF | 0xFB50..=0xFDFF | 0xFE70..=0xFEFF => {
            Some(Script::Arabic)
        }
        0x0E00..=0x0E7F => Some(Script::Thai),
        0x0900..=0x097F => Some(Script::Devanagari),
        0x3040..=0x309F => Some(Script::Hiragana),
        0x30A0..=0x30FF => Some(Script::Katakana),
        0x4E00..=0x9FFF | 0x3400..=0x4DBF => Some(Script::Han),
        0xAC00..=0xD7AF | 0x1100..=0x11FF | 0x3130..=0x318F => Some(Script::Hangul),
        _ => None,
    }
}

fn scripts_in(text: &str) -> HashSet<Script> {
    text.chars().filter_map(script_of).collect()
}

/// Flags labels that combine Latin with Cyrillic/Greek, and whole domains that
/// mix Latin with Cyrillic/Greek (classic IDN homograph pattern such as
/// Cyrillic "аррӏе.com" or mixed "pаypal.com").
fn homograph_suspected(unicode_domain: &str) -> bool {
    let mut has_latin = false;
    let mut has_cyrillic = false;
    let mut has_greek = false;
    let mut has_cherokee = false;
    for label in unicode_domain.split('.') {
        let set = scripts_in(label);
        let latin = set.contains(&Script::Latin);
        let cyrillic = set.contains(&Script::Cyrillic);
        let greek = set.contains(&Script::Greek);
        let cherokee = set.contains(&Script::Cherokee);
        if (latin && (cyrillic || greek || cherokee)) || (cyrillic && greek) {
            return true;
        }
        has_latin |= latin;
        has_cyrillic |= cyrillic;
        has_greek |= greek;
        has_cherokee |= cherokee;
    }
    (has_latin && (has_cyrillic || has_greek || has_cherokee)) || (has_cyrillic && has_greek)
}

// ---------------------------------------------------------------------------
// Allowlist + redirect validation
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", content = "host", rename_all = "snake_case")]
pub enum AllowlistRule {
    Exact(String),
    Wildcard(String),
}

impl AllowlistRule {
    pub fn canonical(&self) -> String {
        match self {
            Self::Exact(host) => host.clone(),
            Self::Wildcard(base) => format!("*.{base}"),
        }
    }
}

pub fn parse_allowlist_entry(raw: &str) -> Result<AllowlistRule, DomainErrorCode> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err(DomainErrorCode::Empty);
    }
    if let Some(rest) = trimmed.strip_prefix("*.") {
        if rest.contains('*') {
            return Err(DomainErrorCode::InvalidDomain);
        }
        let domain = normalize_domain(rest)?;
        Ok(AllowlistRule::Wildcard(domain.ascii))
    } else {
        if trimmed.contains('*') {
            return Err(DomainErrorCode::InvalidDomain);
        }
        let domain = normalize_domain(trimmed)?;
        Ok(AllowlistRule::Exact(domain.ascii))
    }
}

/// Parse, validate and canonicalize allowlist entries, removing duplicates while preserving order.
pub fn parse_allowlist(entries: &[String]) -> Result<Vec<AllowlistRule>, (usize, DomainErrorCode)> {
    let mut seen = HashSet::new();
    let mut rules = Vec::new();
    for (index, entry) in entries.iter().enumerate() {
        if entry.trim().is_empty() {
            continue;
        }
        let rule = parse_allowlist_entry(entry).map_err(|e| (index, e))?;
        if seen.insert(rule.canonical()) {
            rules.push(rule);
        }
    }
    Ok(rules)
}

pub fn canonical_allowlist(rules: &[AllowlistRule]) -> Vec<String> {
    rules.iter().map(AllowlistRule::canonical).collect()
}

/// Hostname-only matching with strict label boundaries.
pub fn hostname_matches_rule(host: &str, rule: &AllowlistRule) -> bool {
    match rule {
        AllowlistRule::Exact(expected) => host == expected,
        AllowlistRule::Wildcard(base) => {
            host.len() > base.len() + 1
                && host.ends_with(base)
                && host.as_bytes()[host.len() - base.len() - 1] == b'.'
        }
    }
}

/// Exact-origin or allowlisted-host check. Subdomains of the registered domain are NOT
/// implicitly allowed; they must be added to the allowlist.
pub fn is_origin_allowed(
    target: &NormalizedUrl,
    registered_origin: &str,
    allowlist: &[AllowlistRule],
    allow_http: bool,
) -> bool {
    if target.origin.eq_ignore_ascii_case(registered_origin) {
        return target.scheme == "https" || allow_http;
    }
    // Allowlisted hosts (hostname-based; port is not part of allowlist entries) are trusted only
    // over HTTPS, or over HTTP when the registered origin itself is an explicitly opted-in HTTP
    // site. A downgrade of an HTTPS site to HTTP is never allowed, even for allowlisted hosts.
    let transport_ok =
        target.scheme == "https" || (allow_http && registered_origin.starts_with("http://"));
    if !transport_ok {
        return false;
    }
    allowlist
        .iter()
        .any(|rule| hostname_matches_rule(&target.domain, rule))
}

/// Validate a redirect target; blocked targets return `RedirectBlocked` (open redirects,
/// lookalike hosts such as `example.com.evil.test`, non-HTTPS targets and other schemes).
pub fn validate_redirect_target(
    raw_target: &str,
    registered_origin: &str,
    allowlist: &[AllowlistRule],
    allow_http: bool,
) -> Result<NormalizedUrl, DomainErrorCode> {
    let target = normalize_website_url(raw_target, allow_http)?;
    if !is_origin_allowed(&target, registered_origin, allowlist, allow_http) {
        return Err(DomainErrorCode::RedirectBlocked);
    }
    Ok(target)
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

#[cfg(test)]
mod tests {
    use super::*;

    fn rules(entries: &[&str]) -> Vec<AllowlistRule> {
        let owned: Vec<String> = entries.iter().map(|s| s.to_string()).collect();
        parse_allowlist(&owned).expect("valid allowlist")
    }

    #[test]
    fn normalizes_bare_domain_to_https_origin() {
        let url = normalize_website_url("GitHub.com", false).unwrap();
        assert_eq!(url.url, "https://github.com/");
        assert_eq!(url.origin, "https://github.com");
        assert_eq!(url.domain, "github.com");
        assert_eq!(url.scheme, "https");
        assert_eq!(url.path, "/");
    }

    #[test]
    fn normalizes_full_url_and_drops_fragment() {
        let url =
            normalize_website_url("  https://Example.com:443/Login?next=%2Fhome#frag  ", false)
                .unwrap();
        assert_eq!(url.origin, "https://example.com");
        assert_eq!(url.url, "https://example.com/Login?next=%2Fhome");
        assert_eq!(url.path, "/Login");
    }

    #[test]
    fn rejects_empty_url() {
        assert_eq!(
            normalize_website_url("   ", false).unwrap_err(),
            DomainErrorCode::Empty
        );
    }

    #[test]
    fn enforces_https_by_default_and_http_only_when_allowed() {
        assert_eq!(
            normalize_website_url("http://example.com", false).unwrap_err(),
            DomainErrorCode::HttpsRequired
        );
        let url = normalize_website_url("http://example.com/login", true).unwrap();
        assert_eq!(url.origin, "http://example.com");
        assert_eq!(url.url, "http://example.com/login");
    }

    #[test]
    fn rejects_dangerous_and_unsupported_schemes() {
        for raw in [
            "javascript:alert(1)",
            "JavaScript:alert(document.cookie)",
            "data:text/html,<script>alert(1)</script>",
            "file:///C:/Windows/System32/drivers/etc/hosts",
            "ftp://example.com/file",
            "vbscript:msgbox(1)",
            "about:blank",
            "blob:https://example.com/abc",
            "ws://example.com/socket",
            "wss://example.com/socket",
            "mailto:user@example.com",
            "custom-scheme://example.com",
        ] {
            assert_eq!(
                normalize_website_url(raw, true).unwrap_err(),
                DomainErrorCode::UnsupportedScheme,
                "expected unsupported scheme for {raw}"
            );
        }
    }

    #[test]
    fn rejects_url_credentials() {
        assert_eq!(
            normalize_website_url("https://user:pass@example.com", false).unwrap_err(),
            DomainErrorCode::CredentialsInUrl
        );
        assert_eq!(
            normalize_website_url("https://example.com@evil.test", false).unwrap_err(),
            DomainErrorCode::CredentialsInUrl
        );
    }

    #[test]
    fn rejects_ip_literals() {
        for raw in [
            "https://127.0.0.1",
            "https://192.168.1.10/admin",
            "https://10.0.0.1",
            "https://[::1]/",
            "https://[2001:db8::1]/",
        ] {
            assert_eq!(
                normalize_website_url(raw, false).unwrap_err(),
                DomainErrorCode::IpAddressNotAllowed,
                "expected IP rejection for {raw}"
            );
        }
    }

    #[test]
    fn rejects_local_and_single_label_hosts() {
        for raw in [
            "localhost",
            "https://localhost/login",
            "https://intranet",
            "https://printer.local/",
            "https://service.internal/",
            "https://box.home.arpa/",
            "https://localhost.localdomain/",
        ] {
            assert_eq!(
                normalize_website_url(raw, false).unwrap_err(),
                DomainErrorCode::LocalHostNotAllowed,
                "expected local rejection for {raw}"
            );
        }
    }

    #[test]
    fn rejects_malformed_hostnames() {
        for raw in [
            "https://-bad.example.com",
            "https://bad-.example.com",
            "https://exa mple.com",
            "https://example..com",
            "https://example.c",
            "https://example.123",
            "https://example.com:99999",
            "https://example.com/pa th",
            "https://example.com\\@evil.test",
            "//example.com",
            "https://",
        ] {
            assert!(
                normalize_website_url(raw, false).is_err(),
                "expected rejection for {raw}"
            );
        }
    }

    #[test]
    fn accepts_idn_and_stores_punycode() {
        let url = normalize_website_url("https://münich.de/path", false).unwrap();
        assert_eq!(url.domain, "xn--mnich-kva.de");
        assert_eq!(url.unicode_domain, "münich.de");
        assert!(url.is_idn);
        assert_eq!(url.origin, "https://xn--mnich-kva.de");
        // Already-punycode form normalizes to the same identity.
        let puny = normalize_website_url("https://xn--mnich-kva.de", false).unwrap();
        assert_eq!(puny.domain, url.domain);
    }

    #[test]
    fn accepts_non_latin_idn_tlds() {
        let url = normalize_website_url("https://пример.рф", false).unwrap();
        assert_eq!(url.domain, "xn--e1afmkfd.xn--p1ai");
        assert_eq!(url.unicode_domain, "пример.рф");

        let jp = normalize_website_url("https://例え.jp", false).unwrap();
        assert!(jp.is_idn);
        assert_eq!(jp.unicode_domain, "例え.jp");

        let th = normalize_website_url("https://ไทย.com", false).unwrap();
        assert_eq!(th.unicode_domain, "ไทย.com");
    }

    #[test]
    fn rejects_homograph_domains() {
        // Cyrillic "а" + Latin "pple"
        assert_eq!(
            normalize_website_url("https://аpple.com", false).unwrap_err(),
            DomainErrorCode::HomographSuspected
        );
        // Latin "p" + Cyrillic "а" + Latin "ypal"
        assert_eq!(
            normalize_website_url("https://pаypal.com", false).unwrap_err(),
            DomainErrorCode::HomographSuspected
        );
        // Fully Cyrillic lookalike under a Latin TLD
        assert_eq!(
            normalize_website_url("https://аррӏе.com", false).unwrap_err(),
            DomainErrorCode::HomographSuspected
        );
        // Same attack expressed in punycode is caught after Unicode decoding
        let puny = idna::domain_to_ascii("аррӏе.com").unwrap();
        assert_eq!(
            normalize_website_url(&format!("https://{puny}"), false).unwrap_err(),
            DomainErrorCode::HomographSuspected
        );
        // Greek + Latin mix
        assert_eq!(
            normalize_website_url("https://gοοgle.com", false).unwrap_err(),
            DomainErrorCode::HomographSuspected
        );
        // Cherokee + Latin mix (Cherokee letter Ꭺ + Latin "pple")
        assert_eq!(
            normalize_website_url("https://Ꭺpple.com", false).unwrap_err(),
            DomainErrorCode::HomographSuspected
        );
    }

    #[test]
    fn domain_confusion_is_not_equal_to_registered_domain() {
        let target = normalize_website_url("https://example.com.evil.test/login", false).unwrap();
        assert_eq!(target.domain, "example.com.evil.test");
        assert_ne!(target.domain, "example.com");
        assert!(!hostname_matches_rule(
            &target.domain,
            &AllowlistRule::Exact("example.com".into())
        ));
        assert!(!is_origin_allowed(
            &target,
            "https://example.com",
            &[],
            false
        ));
        assert_eq!(
            validate_redirect_target(
                "https://example.com.evil.test/",
                "https://example.com",
                &[],
                false
            )
            .unwrap_err(),
            DomainErrorCode::RedirectBlocked
        );
    }

    #[test]
    fn exact_hostname_allowlist_has_no_suffix_confusion() {
        let rule = AllowlistRule::Exact("example.com".into());
        assert!(hostname_matches_rule("example.com", &rule));
        assert!(!hostname_matches_rule("www.example.com", &rule));
        assert!(!hostname_matches_rule("example.com.evil.test", &rule));
        assert!(!hostname_matches_rule("notexample.com", &rule));
        assert!(!hostname_matches_rule("example.co", &rule));
    }

    #[test]
    fn wildcard_allowlist_requires_label_boundary() {
        let rule = AllowlistRule::Wildcard("example.com".into());
        assert!(hostname_matches_rule("login.example.com", &rule));
        assert!(hostname_matches_rule("a.b.example.com", &rule));
        assert!(!hostname_matches_rule("example.com", &rule));
        assert!(!hostname_matches_rule("badexample.com", &rule));
        assert!(!hostname_matches_rule("example.com.evil.test", &rule));
        assert!(!hostname_matches_rule("evil-example.com", &rule));
    }

    #[test]
    fn allows_exact_origin_and_allowlisted_hosts_only() {
        let allow = rules(&["accounts.google.com", "*.okta.com"]);
        assert!(is_origin_allowed(
            &normalize_website_url("https://app.example.com/home", false).unwrap(),
            "https://app.example.com",
            &allow,
            false
        ));
        assert!(is_origin_allowed(
            &normalize_website_url("https://accounts.google.com/o/oauth2", false).unwrap(),
            "https://app.example.com",
            &allow,
            false
        ));
        assert!(is_origin_allowed(
            &normalize_website_url("https://acme.okta.com/login", false).unwrap(),
            "https://app.example.com",
            &allow,
            false
        ));
        // Subdomain not allowlisted
        assert!(!is_origin_allowed(
            &normalize_website_url("https://evil.app.example.com/", false).unwrap(),
            "https://app.example.com",
            &allow,
            false
        ));
        // Different port is a different origin
        assert!(!is_origin_allowed(
            &normalize_website_url("https://app.example.com:8443/", false).unwrap(),
            "https://app.example.com",
            &allow,
            false
        ));
        // Plain HTTP is never allowed unless explicitly enabled
        assert!(!is_origin_allowed(
            &normalize_website_url("http://app.example.com/", true).unwrap(),
            "https://app.example.com",
            &allow,
            false
        ));
        // ...and even with allow_http=true, an HTTPS site may not be downgraded to HTTP, even
        // for an allowlisted host.
        assert!(!is_origin_allowed(
            &normalize_website_url("http://accounts.google.com/", true).unwrap(),
            "https://app.example.com",
            &allow,
            true
        ));
        // An explicitly opted-in HTTP website may use HTTP allowlisted hosts.
        assert!(is_origin_allowed(
            &normalize_website_url("http://accounts.google.com/", true).unwrap(),
            "http://app.example.com",
            &allow,
            true
        ));
        assert!(!is_origin_allowed(
            &normalize_website_url("http://accounts.google.com/", true).unwrap(),
            "http://app.example.com",
            &allow,
            false
        ));
    }

    #[test]
    fn allowlist_parsing_normalizes_and_deduplicates() {
        let parsed = parse_allowlist(&[
            " Accounts.Google.com ".into(),
            "accounts.google.com".into(),
            "*.OKTA.com".into(),
            "".into(),
        ])
        .unwrap();
        assert_eq!(
            canonical_allowlist(&parsed),
            vec!["accounts.google.com", "*.okta.com"]
        );
    }

    #[test]
    fn allowlist_rejects_bad_entries() {
        for bad in [
            "*",
            "*.",
            "*.*.example.com",
            "example.com/path",
            "https://example.com",
            "bad_host.com",
            "example.com.evil test",
        ] {
            assert!(
                parse_allowlist_entry(bad).is_err(),
                "expected reject for {bad}"
            );
        }
    }

    #[test]
    fn redirect_validation_blocks_open_redirects_and_unsafe_targets() {
        let allow = rules(&["accounts.google.com", "*.okta.com"]);
        let ok = validate_redirect_target(
            "https://accounts.google.com/signin",
            "https://app.example.com",
            &allow,
            false,
        )
        .unwrap();
        assert_eq!(ok.origin, "https://accounts.google.com");

        for bad in [
            "https://evil.test/",
            "https://app.example.com.evil.test/",
            "https://evil.test/?next=https://app.example.com",
            "https://app.example.com@evil.test/",
            "http://app.example.com/",
            "javascript:alert(1)",
            "data:text/html,hi",
            "https://evil.okta.com.evil.test/",
        ] {
            assert_eq!(
                validate_redirect_target(bad, "https://app.example.com", &allow, false)
                    .unwrap_err(),
                if bad == "javascript:alert(1)" || bad == "data:text/html,hi" {
                    DomainErrorCode::UnsupportedScheme
                } else if bad == "https://app.example.com@evil.test/" {
                    DomainErrorCode::CredentialsInUrl
                } else if bad == "http://app.example.com/" {
                    DomainErrorCode::HttpsRequired
                } else {
                    DomainErrorCode::RedirectBlocked
                },
                "unexpected result for {bad}"
            );
        }
    }

    #[test]
    fn trailing_dot_and_uppercase_are_canonicalized() {
        let d = normalize_domain("Example.COM.").unwrap();
        assert_eq!(d.ascii, "example.com");
        let url = normalize_website_url("https://EXAMPLE.com./x", false).unwrap();
        assert_eq!(url.origin, "https://example.com");
    }
}
