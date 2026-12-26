//! Pure validation for website drafts, URL inspection suggestions, account fields and credentials.
//! Backend validation is authoritative; the frontend mirrors only UX hints.

use crate::domain_validator::{
    canonical_allowlist, normalize_website_url, parse_allowlist, DomainErrorCode,
};
use crate::models::{
    AccountFieldsInput, UrlInspection, ValidationIssue, ValidationReport, WebsiteCategory,
    WebsiteDraftInput,
};
use serde::{Deserialize, Serialize};

pub const MAX_NAME_CHARS: usize = 80;
pub const MIN_NAME_CHARS: usize = 2;
pub const MAX_DESCRIPTION_CHARS: usize = 280;
pub const MAX_ICON_URL_CHARS: usize = 2048;
pub const MAX_ALLOWLIST_ENTRIES: usize = 50;
pub const MAX_ACCOUNT_DISPLAY_NAME_CHARS: usize = 60;
pub const MIN_ACCOUNT_DISPLAY_NAME_CHARS: usize = 2;
pub const MAX_USERNAME_CHARS: usize = 254;
pub const MAX_ACCOUNT_DESCRIPTION_CHARS: usize = 160;
pub const MAX_PASSWORD_CHARS: usize = 512;

pub const ACCOUNT_COLORS: &[&str] = &["blue", "violet", "emerald", "amber", "rose", "slate"];
pub const ACCOUNT_ICONS: &[&str] = &["letter", "user", "shield", "star", "key", "globe"];

struct Brand {
    domain: &'static str,
    name: &'static str,
    category: WebsiteCategory,
}

/// Built-in directory used ONLY to suggest a display name/category. It is not proof of identity.
const BRANDS: &[Brand] = &[
    Brand {
        domain: "github.com",
        name: "GitHub",
        category: WebsiteCategory::Developer,
    },
    Brand {
        domain: "gitlab.com",
        name: "GitLab",
        category: WebsiteCategory::Developer,
    },
    Brand {
        domain: "google.com",
        name: "Google",
        category: WebsiteCategory::Productivity,
    },
    Brand {
        domain: "microsoft.com",
        name: "Microsoft",
        category: WebsiteCategory::Productivity,
    },
    Brand {
        domain: "apple.com",
        name: "Apple",
        category: WebsiteCategory::Productivity,
    },
    Brand {
        domain: "amazon.com",
        name: "Amazon",
        category: WebsiteCategory::Shopping,
    },
    Brand {
        domain: "facebook.com",
        name: "Facebook",
        category: WebsiteCategory::Social,
    },
    Brand {
        domain: "instagram.com",
        name: "Instagram",
        category: WebsiteCategory::Social,
    },
    Brand {
        domain: "x.com",
        name: "X",
        category: WebsiteCategory::Social,
    },
    Brand {
        domain: "linkedin.com",
        name: "LinkedIn",
        category: WebsiteCategory::Social,
    },
    Brand {
        domain: "discord.com",
        name: "Discord",
        category: WebsiteCategory::Social,
    },
    Brand {
        domain: "line.me",
        name: "LINE",
        category: WebsiteCategory::Social,
    },
    Brand {
        domain: "netflix.com",
        name: "Netflix",
        category: WebsiteCategory::Entertainment,
    },
    Brand {
        domain: "youtube.com",
        name: "YouTube",
        category: WebsiteCategory::Entertainment,
    },
    Brand {
        domain: "spotify.com",
        name: "Spotify",
        category: WebsiteCategory::Entertainment,
    },
    Brand {
        domain: "dropbox.com",
        name: "Dropbox",
        category: WebsiteCategory::Productivity,
    },
    Brand {
        domain: "notion.so",
        name: "Notion",
        category: WebsiteCategory::Productivity,
    },
    Brand {
        domain: "figma.com",
        name: "Figma",
        category: WebsiteCategory::Productivity,
    },
    Brand {
        domain: "openai.com",
        name: "OpenAI",
        category: WebsiteCategory::Developer,
    },
    Brand {
        domain: "chatgpt.com",
        name: "ChatGPT",
        category: WebsiteCategory::Productivity,
    },
    Brand {
        domain: "canva.com",
        name: "Canva",
        category: WebsiteCategory::Productivity,
    },
    Brand {
        domain: "shopee.co.th",
        name: "Shopee",
        category: WebsiteCategory::Shopping,
    },
    Brand {
        domain: "lazada.co.th",
        name: "Lazada",
        category: WebsiteCategory::Shopping,
    },
    Brand {
        domain: "kasikornbank.com",
        name: "Kasikornbank",
        category: WebsiteCategory::Finance,
    },
    Brand {
        domain: "scb.co.th",
        name: "SCB",
        category: WebsiteCategory::Finance,
    },
    Brand {
        domain: "bangkokbank.com",
        name: "Bangkok Bank",
        category: WebsiteCategory::Finance,
    },
    Brand {
        domain: "krungsri.com",
        name: "Krungsri",
        category: WebsiteCategory::Finance,
    },
    Brand {
        domain: "ttb.co.th",
        name: "ttb",
        category: WebsiteCategory::Finance,
    },
    Brand {
        domain: "steamcommunity.com",
        name: "Steam Community",
        category: WebsiteCategory::Entertainment,
    },
    Brand {
        domain: "tiktok.com",
        name: "TikTok",
        category: WebsiteCategory::Entertainment,
    },
    Brand {
        domain: "grab.com",
        name: "Grab",
        category: WebsiteCategory::Productivity,
    },
];

pub fn collapse_whitespace(input: &str) -> String {
    input.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// Reject control characters and Unicode bidirectional overrides that can visually spoof names
/// or labels in the registry and preview.
pub fn has_unsafe_text_chars(input: &str) -> bool {
    input.chars().any(|c| {
        c.is_control()
            || matches!(
                c,
                '\u{061C}'
                    | '\u{200E}'
                    | '\u{200F}'
                    | '\u{202A}'..='\u{202E}'
                    | '\u{2066}'..='\u{2069}'
            )
    })
}

fn prettify_label(label: &str) -> String {
    let cleaned = label.replace(['-', '_'], " ");
    let mut out = String::new();
    for (index, word) in cleaned.split_whitespace().enumerate() {
        if index > 0 {
            out.push(' ');
        }
        let mut chars = word.chars();
        if let Some(first) = chars.next() {
            out.extend(first.to_uppercase());
            out.push_str(chars.as_str());
        }
    }
    out
}

/// Inspect a user-entered URL: normalize it and derive non-authoritative suggestions.
pub fn inspect_url(raw_url: &str, allow_http: bool) -> Result<UrlInspection, DomainErrorCode> {
    let normalized = normalize_website_url(raw_url, allow_http)?;
    let bare_ascii = normalized
        .domain
        .strip_prefix("www.")
        .unwrap_or(&normalized.domain)
        .to_string();
    let bare_unicode = normalized
        .unicode_domain
        .strip_prefix("www.")
        .unwrap_or(&normalized.unicode_domain)
        .to_string();

    let brand = BRANDS.iter().find(|b| b.domain == bare_ascii);
    let (suggested_name, suggested_category) = match brand {
        Some(b) => (b.name.to_string(), b.category),
        None => {
            let first_label = bare_unicode.split('.').next().unwrap_or(&bare_unicode);
            let pretty = prettify_label(first_label);
            let name = if pretty.is_empty() {
                "New Website".to_string()
            } else if pretty.chars().count() > 48 {
                pretty.chars().take(48).collect()
            } else {
                pretty
            };
            (name, WebsiteCategory::Other)
        }
    };

    let mut warnings = Vec::new();
    if normalized.scheme == "http" {
        warnings.push("insecure_http".to_string());
    }
    if normalized.is_idn {
        warnings.push("idn_domain".to_string());
    }

    let suggested_icon_url = format!("https://{}/favicon.ico", normalized.domain);

    Ok(UrlInspection {
        input: raw_url.to_string(),
        url: normalized.url,
        origin: normalized.origin,
        domain: normalized.domain,
        unicode_domain: normalized.unicode_domain,
        scheme: normalized.scheme,
        is_idn: normalized.is_idn,
        suggested_name,
        suggested_icon_url,
        suggested_category,
        recognized_brand: brand.is_some(),
        warnings,
    })
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ExistingWebsiteKey {
    pub id: String,
    pub domain: String,
}

/// Validate a full website draft and normalize every field. Duplicate detection uses the
/// canonical ASCII (punycode) hostname, case-insensitively.
pub fn validate_website_draft(
    draft: &WebsiteDraftInput,
    existing: &[ExistingWebsiteKey],
) -> ValidationReport {
    let mut issues: Vec<ValidationIssue> = Vec::new();
    let mut duplicate_of = None;

    let name = collapse_whitespace(&draft.name);
    let name_len = name.chars().count();
    if name.is_empty() {
        issues.push(ValidationIssue {
            field: "name".into(),
            code: "name_required".into(),
            message: "Enter a website name.".into(),
        });
    } else if !(MIN_NAME_CHARS..=MAX_NAME_CHARS).contains(&name_len) {
        issues.push(ValidationIssue {
            field: "name".into(),
            code: "name_length".into(),
            message: format!("Website name must be {MIN_NAME_CHARS}–{MAX_NAME_CHARS} characters."),
        });
    }
    if has_unsafe_text_chars(&name) {
        issues.push(ValidationIssue {
            field: "name".into(),
            code: "name_invalid".into(),
            message: "Website name contains unsupported characters.".into(),
        });
    }

    let description = draft
        .description
        .as_deref()
        .map(collapse_whitespace)
        .filter(|d| !d.is_empty());
    if let Some(d) = &description {
        if d.chars().count() > MAX_DESCRIPTION_CHARS {
            issues.push(ValidationIssue {
                field: "description".into(),
                code: "description_too_long".into(),
                message: format!(
                    "Description must be {MAX_DESCRIPTION_CHARS} characters or fewer."
                ),
            });
        }
        if has_unsafe_text_chars(d) {
            issues.push(ValidationIssue {
                field: "description".into(),
                code: "description_invalid".into(),
                message: "Description contains unsupported characters.".into(),
            });
        }
    }

    let mut icon_url: Option<String> = None;
    if let Some(raw_icon) = draft
        .icon_url
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        if raw_icon.chars().count() > MAX_ICON_URL_CHARS {
            issues.push(ValidationIssue {
                field: "icon_url".into(),
                code: "icon_url_too_long".into(),
                message: "Icon URL is too long.".into(),
            });
        } else {
            // Icons must be HTTPS with a public hostname; no credentials, no IPs.
            match normalize_website_url(raw_icon, false) {
                Ok(n) if n.scheme == "https" => icon_url = Some(n.url),
                Ok(_) => issues.push(ValidationIssue {
                    field: "icon_url".into(),
                    code: "https_required".into(),
                    message: "Icon URL must use HTTPS.".into(),
                }),
                Err(e) => issues.push(ValidationIssue {
                    field: "icon_url".into(),
                    code: e.as_str().into(),
                    message: format!("Icon URL is invalid: {}", e.message()),
                }),
            }
        }
    }

    let mut normalized_url = None;
    match normalize_website_url(&draft.url, !draft.enforce_https) {
        Ok(n) => normalized_url = Some(n),
        Err(e) => issues.push(ValidationIssue {
            field: "url".into(),
            code: e.as_str().into(),
            message: e.message().into(),
        }),
    }

    // Icons must be hosted on the website's own domain (or a subdomain) so the preview and any
    // future consumer never load third-party tracking pixels under the guise of a site icon.
    if let (Some(n), Some(icon)) = (&normalized_url, icon_url.as_deref()) {
        let icon_host = url::Url::parse(icon)
            .ok()
            .and_then(|parsed| parsed.host_str().map(|h| h.to_ascii_lowercase()));
        let same_site = icon_host
            .as_deref()
            .map(|host| host == n.domain || host.ends_with(&format!(".{}", n.domain)))
            .unwrap_or(false);
        if !same_site {
            issues.push(ValidationIssue {
                field: "icon_url".into(),
                code: "icon_domain_mismatch".into(),
                message: "Icon URL must be hosted on this website's own domain.".into(),
            });
        }
    }

    let mut normalized_allowlist: Vec<String> = Vec::new();
    if draft.domain_allowlist.len() > MAX_ALLOWLIST_ENTRIES {
        issues.push(ValidationIssue {
            field: "domain_allowlist".into(),
            code: "allowlist_too_long".into(),
            message: format!(
                "Domain allowlist can contain at most {MAX_ALLOWLIST_ENTRIES} entries."
            ),
        });
    } else {
        match parse_allowlist(&draft.domain_allowlist) {
            Ok(rules) => normalized_allowlist = canonical_allowlist(&rules),
            Err((index, e)) => {
                let entry = draft
                    .domain_allowlist
                    .get(index)
                    .map(|s| s.trim())
                    .unwrap_or("");
                let display: String = entry.chars().take(80).collect();
                issues.push(ValidationIssue {
                    field: "domain_allowlist".into(),
                    code: "invalid_allowlist_entry".into(),
                    message: format!("Allowlist entry “{display}” is not valid: {}", e.message()),
                });
            }
        }
    }

    if let Some(n) = &normalized_url {
        if let Some(existing_match) = existing
            .iter()
            .find(|e| e.domain.eq_ignore_ascii_case(&n.domain))
        {
            duplicate_of = Some(existing_match.id.clone());
            issues.push(ValidationIssue {
                field: "url".into(),
                code: "duplicate_website".into(),
                message: "This website is already registered.".into(),
            });
        }
    }

    let only_duplicate_issue = issues
        .iter()
        .all(|i| i.field == "url" && i.code == "duplicate_website");
    let normalized = match &normalized_url {
        Some(n) if only_duplicate_issue => Some(crate::models::NormalizedWebsite {
            name: name.clone(),
            url: n.url.clone(),
            origin: n.origin.clone(),
            domain: n.domain.clone(),
            unicode_domain: n.unicode_domain.clone(),
            category: draft.category,
            description: description.clone(),
            icon_url: icon_url.clone(),
            enforce_https: draft.enforce_https,
            domain_allowlist: normalized_allowlist.clone(),
        }),
        _ => None,
    };

    let valid = issues.is_empty() && duplicate_of.is_none();
    ValidationReport {
        valid,
        issues,
        normalized,
        duplicate_of,
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SanitizedAccountFields {
    pub display_name: String,
    pub username_label: String,
    pub description: Option<String>,
    pub color: String,
    pub icon: String,
}

/// Validate account fields. Issue field names are relative to the account object.
pub fn validate_account_fields(
    fields: &AccountFieldsInput,
) -> (Option<SanitizedAccountFields>, Vec<ValidationIssue>) {
    let mut issues = Vec::new();

    let display_name = collapse_whitespace(&fields.display_name);
    let dn_len = display_name.chars().count();
    if display_name.is_empty() {
        issues.push(ValidationIssue {
            field: "displayName".into(),
            code: "account_name_required".into(),
            message: "Enter an account display name.".into(),
        });
    } else if !(MIN_ACCOUNT_DISPLAY_NAME_CHARS..=MAX_ACCOUNT_DISPLAY_NAME_CHARS).contains(&dn_len) {
        issues.push(ValidationIssue {
            field: "displayName".into(),
            code: "account_name_length".into(),
            message: format!(
                "Account display name must be {MIN_ACCOUNT_DISPLAY_NAME_CHARS}–{MAX_ACCOUNT_DISPLAY_NAME_CHARS} characters."
            ),
        });
    }
    if has_unsafe_text_chars(&display_name) {
        issues.push(ValidationIssue {
            field: "displayName".into(),
            code: "account_name_invalid".into(),
            message: "Account display name contains unsupported characters.".into(),
        });
    }

    let username_label = fields.username_label.trim().to_string();
    if username_label.is_empty() {
        issues.push(ValidationIssue {
            field: "usernameLabel".into(),
            code: "username_required".into(),
            message: "Enter the username or email used for this account.".into(),
        });
    } else if username_label.chars().count() > MAX_USERNAME_CHARS {
        issues.push(ValidationIssue {
            field: "usernameLabel".into(),
            code: "username_too_long".into(),
            message: format!("Username or email must be {MAX_USERNAME_CHARS} characters or fewer."),
        });
    } else if has_unsafe_text_chars(&username_label) {
        issues.push(ValidationIssue {
            field: "usernameLabel".into(),
            code: "username_invalid".into(),
            message: "Username contains unsupported characters.".into(),
        });
    }

    let description = fields
        .description
        .as_deref()
        .map(collapse_whitespace)
        .filter(|d| !d.is_empty());
    if let Some(d) = &description {
        if d.chars().count() > MAX_ACCOUNT_DESCRIPTION_CHARS {
            issues.push(ValidationIssue {
                field: "description".into(),
                code: "account_description_too_long".into(),
                message: format!(
                    "Account description must be {MAX_ACCOUNT_DESCRIPTION_CHARS} characters or fewer."
                ),
            });
        }
        if has_unsafe_text_chars(d) {
            issues.push(ValidationIssue {
                field: "description".into(),
                code: "account_description_invalid".into(),
                message: "Account description contains unsupported characters.".into(),
            });
        }
    }

    let color = fields.color.trim().to_ascii_lowercase();
    if !ACCOUNT_COLORS.contains(&color.as_str()) {
        issues.push(ValidationIssue {
            field: "color".into(),
            code: "invalid_account_color".into(),
            message: "Choose a supported account color.".into(),
        });
    }

    let icon = fields.icon.trim().to_ascii_lowercase();
    if !ACCOUNT_ICONS.contains(&icon.as_str()) {
        issues.push(ValidationIssue {
            field: "icon".into(),
            code: "invalid_account_icon".into(),
            message: "Choose a supported account icon.".into(),
        });
    }

    if issues.is_empty() {
        (
            Some(SanitizedAccountFields {
                display_name,
                username_label,
                description,
                color,
                icon,
            }),
            issues,
        )
    } else {
        (None, issues)
    }
}

/// Validate a write-only credential. Never logs or returns the value.
pub fn validate_credential_password(password: &str) -> Result<(), ValidationIssue> {
    let len = password.chars().count();
    if len == 0 {
        return Err(ValidationIssue {
            field: "password".into(),
            code: "credential_required".into(),
            message: "Enter the password to store in the encrypted Vault.".into(),
        });
    }
    if len > MAX_PASSWORD_CHARS {
        return Err(ValidationIssue {
            field: "password".into(),
            code: "credential_too_long".into(),
            message: format!("Password must be {MAX_PASSWORD_CHARS} characters or fewer."),
        });
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::WebsiteFieldsInput;

    fn draft(url: &str) -> WebsiteDraftInput {
        WebsiteDraftInput {
            name: "My Account".into(),
            url: url.into(),
            category: WebsiteCategory::Productivity,
            description: None,
            icon_url: None,
            enforce_https: true,
            domain_allowlist: vec![],
        }
    }

    #[test]
    fn inspects_known_brand() {
        let info = inspect_url("https://www.github.com/login", false).unwrap();
        assert!(info.recognized_brand);
        assert_eq!(info.suggested_name, "GitHub");
        assert_eq!(info.suggested_category, WebsiteCategory::Developer);
        assert_eq!(info.origin, "https://www.github.com");
        assert_eq!(info.domain, "www.github.com");
        assert_eq!(
            info.suggested_icon_url,
            "https://www.github.com/favicon.ico"
        );
    }

    #[test]
    fn inspects_unknown_site_and_derives_name() {
        let info = inspect_url("my-bank.example.org", false).unwrap();
        assert!(!info.recognized_brand);
        assert_eq!(info.suggested_name, "My Bank");
        assert_eq!(info.suggested_category, WebsiteCategory::Other);
        assert_eq!(info.origin, "https://my-bank.example.org");
    }

    #[test]
    fn inspect_flags_http_and_idn() {
        let http = inspect_url("http://example.com", true).unwrap();
        assert_eq!(http.scheme, "http");
        assert!(http.warnings.contains(&"insecure_http".to_string()));
        assert_eq!(
            inspect_url("http://example.com", false).unwrap_err(),
            DomainErrorCode::HttpsRequired
        );
        let idn = inspect_url("https://münich.de", false).unwrap();
        assert!(idn.is_idn);
        assert_eq!(idn.domain, "xn--mnich-kva.de");
        assert!(idn.warnings.contains(&"idn_domain".to_string()));
    }

    #[test]
    fn rejects_unsafe_urls_during_inspection() {
        assert_eq!(
            inspect_url("javascript:alert(1)", true).unwrap_err(),
            DomainErrorCode::UnsupportedScheme
        );
        assert_eq!(
            inspect_url("https://example.com.evil.test", false)
                .unwrap()
                .domain,
            "example.com.evil.test"
        );
    }

    #[test]
    fn validates_good_draft_and_normalizes_fields() {
        let input = WebsiteDraftInput {
            name: "  My   Account  ".into(),
            url: "Example.com/Login".into(),
            category: WebsiteCategory::Finance,
            description: Some("  Main   account  ".into()),
            icon_url: Some("https://example.com/favicon.ico".into()),
            enforce_https: true,
            domain_allowlist: vec!["Accounts.Google.com".into(), "*.okta.com".into()],
        };
        let report = validate_website_draft(&input, &[]);
        assert!(report.valid, "issues: {:?}", report.issues);
        let n = report.normalized.unwrap();
        assert_eq!(n.name, "My Account");
        assert_eq!(n.url, "https://example.com/Login");
        assert_eq!(n.origin, "https://example.com");
        assert_eq!(n.domain, "example.com");
        assert_eq!(n.description.as_deref(), Some("Main account"));
        assert_eq!(
            n.icon_url.as_deref(),
            Some("https://example.com/favicon.ico")
        );
        assert_eq!(
            n.domain_allowlist,
            vec!["accounts.google.com", "*.okta.com"]
        );
    }

    #[test]
    fn reports_required_and_length_errors() {
        let mut input = draft("https://example.com");
        input.name = "   ".into();
        input.description = Some("x".repeat(281));
        let report = validate_website_draft(&input, &[]);
        assert!(!report.valid);
        assert!(report
            .issues
            .iter()
            .any(|i| i.field == "name" && i.code == "name_required"));
        assert!(report
            .issues
            .iter()
            .any(|i| i.field == "description" && i.code == "description_too_long"));
        assert!(report.normalized.is_none());

        let mut short = draft("https://example.com");
        short.name = "A".into();
        let r = validate_website_draft(&short, &[]);
        assert!(r.issues.iter().any(|i| i.code == "name_length"));
    }

    #[test]
    fn enforces_https_unless_explicitly_disabled() {
        let input = draft("http://example.com");
        let report = validate_website_draft(&input, &[]);
        assert!(!report.valid);
        assert!(report
            .issues
            .iter()
            .any(|i| i.field == "url" && i.code == "https_required"));

        let mut relaxed = input.clone();
        relaxed.enforce_https = false;
        let report = validate_website_draft(&relaxed, &[]);
        assert!(report.valid, "issues: {:?}", report.issues);
        assert_eq!(report.normalized.unwrap().url, "http://example.com/");

        let mut enabled_http = draft("https://example.com");
        enabled_http.enforce_https = false;
        assert!(validate_website_draft(&enabled_http, &[]).valid);
    }

    #[test]
    fn rejects_non_https_icon_and_bad_allowlist() {
        let mut input = draft("https://example.com");
        input.icon_url = Some("http://example.com/favicon.ico".into());
        input.domain_allowlist = vec!["not a host".into()];
        let report = validate_website_draft(&input, &[]);
        assert!(report
            .issues
            .iter()
            .any(|i| i.field == "icon_url" && i.code == "https_required"));
        assert!(report
            .issues
            .iter()
            .any(|i| i.field == "domain_allowlist" && i.code == "invalid_allowlist_entry"));
    }

    #[test]
    fn detects_duplicate_by_canonical_domain() {
        let existing = vec![ExistingWebsiteKey {
            id: "site-1".into(),
            domain: "example.com".into(),
        }];
        let report = validate_website_draft(&draft("HTTPS://EXAMPLE.COM:443/other"), &existing);
        assert!(!report.valid);
        assert_eq!(report.duplicate_of.as_deref(), Some("site-1"));
        assert!(report.issues.iter().any(|i| i.code == "duplicate_website"));
        // A lookalike domain is NOT a duplicate of example.com.
        let lookalike = validate_website_draft(&draft("https://example.com.evil.test"), &existing);
        assert!(lookalike.valid, "issues: {:?}", lookalike.issues);
        assert!(lookalike.duplicate_of.is_none());
    }

    #[test]
    fn normalizes_idn_before_duplicate_check() {
        let existing = vec![ExistingWebsiteKey {
            id: "site-1".into(),
            domain: "xn--mnich-kva.de".into(),
        }];
        let report = validate_website_draft(&draft("https://münich.de"), &existing);
        assert_eq!(report.duplicate_of.as_deref(), Some("site-1"));
    }

    #[test]
    fn rejects_too_many_allowlist_entries() {
        let mut input = draft("https://example.com");
        input.domain_allowlist = (0..51).map(|i| format!("host{i}.example.org")).collect();
        let report = validate_website_draft(&input, &[]);
        assert!(report.issues.iter().any(|i| i.code == "allowlist_too_long"));
    }

    #[test]
    fn account_field_validation() {
        let good = AccountFieldsInput {
            display_name: "  Work   Account ".into(),
            username_label: " user@example.com ".into(),
            description: Some("  primary ".into()),
            color: "Blue".into(),
            icon: "shield".into(),
        };
        let (sanitized, issues) = validate_account_fields(&good);
        assert!(issues.is_empty());
        let s = sanitized.unwrap();
        assert_eq!(s.display_name, "Work Account");
        assert_eq!(s.username_label, "user@example.com");
        assert_eq!(s.description.as_deref(), Some("primary"));
        assert_eq!(s.color, "blue");

        let bad = AccountFieldsInput {
            display_name: " ".into(),
            username_label: "".into(),
            description: Some("x".repeat(161)),
            color: "neon".into(),
            icon: "dragon".into(),
        };
        let (none, issues) = validate_account_fields(&bad);
        assert!(none.is_none());
        let fields: Vec<&str> = issues.iter().map(|i| i.field.as_str()).collect();
        for f in [
            "displayName",
            "usernameLabel",
            "description",
            "color",
            "icon",
        ] {
            assert!(fields.contains(&f), "missing issue for {f}: {issues:?}");
        }
    }

    #[test]
    fn website_fields_input_is_not_used_directly_in_validation() {
        // Compile-time proof that WebsiteFieldsInput and WebsiteDraftInput are distinct.
        let _ = WebsiteFieldsInput {
            name: "x".into(),
            url: "https://example.com".into(),
            category: WebsiteCategory::Other,
            description: None,
            icon_url: None,
        };
    }

    #[test]
    fn credential_validation_does_not_echo_secret() {
        assert!(validate_credential_password("").is_err());
        assert!(validate_credential_password("correct horse battery staple").is_ok());
        let long = "s".repeat(513);
        let err = validate_credential_password(&long).unwrap_err();
        assert_eq!(err.code, "credential_too_long");
        assert!(!err.message.contains(&long));
    }

    #[test]
    fn rejects_unsafe_text_and_third_party_icons() {
        let mut input = draft("https://example.com");
        input.name = "Evil\u{202E}Name".into();
        input.icon_url = Some("https://cdn.evil.test/favicon.ico".into());
        let report = validate_website_draft(&input, &[]);
        assert!(report
            .issues
            .iter()
            .any(|i| i.field == "name" && i.code == "name_invalid"));
        assert!(report
            .issues
            .iter()
            .any(|i| i.field == "icon_url" && i.code == "icon_domain_mismatch"));

        // Icons on the site's own domain or a subdomain are accepted.
        let mut ok_icon = draft("https://example.com");
        ok_icon.icon_url = Some("https://cdn.example.com/favicon.ico".into());
        assert!(validate_website_draft(&ok_icon, &[]).valid);

        let bad_account = AccountFieldsInput {
            display_name: "Bad\u{202E}Name".into(),
            username_label: "user\u{200F}@example.com".into(),
            description: Some("desc\u{202E}".into()),
            color: "blue".into(),
            icon: "letter".into(),
        };
        let (none, issues) = validate_account_fields(&bad_account);
        assert!(none.is_none());
        for field in ["displayName", "usernameLabel", "description"] {
            assert!(
                issues.iter().any(|i| i.field == field),
                "missing unsafe-character issue for {field}: {issues:?}"
            );
        }
    }
}
