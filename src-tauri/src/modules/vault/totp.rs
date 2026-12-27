use hmac::{Hmac, Mac};
use sha1::Sha1;
use sha2::{Sha256, Sha512};

use super::dto::TotpCodeDto;

// ============================================================================
// TOTP (RFC 6238 / RFC 4226)
// ============================================================================

pub(super) fn decode_base32_rfc4648(input: &str) -> Result<Vec<u8>, String> {
    let mut bits: u64 = 0;
    let mut bit_count: u32 = 0;
    let mut out = Vec::new();
    for ch in input.chars() {
        if ch.is_ascii_whitespace() || ch == '-' || ch == '=' {
            continue;
        }
        let val: u8 = match ch.to_ascii_uppercase() {
            'A'..='Z' => (ch.to_ascii_uppercase() as u8) - b'A',
            '2'..='7' => (ch.to_ascii_uppercase() as u8) - b'2' + 26,
            _ => return Err("Invalid Base32 character in TOTP secret".into()),
        };
        bits = (bits << 5) | (val as u64);
        bit_count += 5;
        if bit_count >= 8 {
            bit_count -= 8;
            out.push(((bits >> bit_count) & 0xFF) as u8);
        }
    }
    if out.is_empty() {
        return Err("Empty TOTP secret".into());
    }
    Ok(out)
}

pub(super) fn parse_totp_input(raw: &str) -> (String, String, u32, u64) {
    let trimmed = raw.trim();
    let mut secret = trimmed.to_string();
    let mut alg = "SHA1".to_string();
    let mut digits: u32 = 6;
    let mut period: u64 = 30;

    if trimmed.to_ascii_lowercase().starts_with("otpauth://") {
        if let Some((_, query)) = trimmed.split_once('?') {
            for pair in query.split('&') {
                if let Some((k, v)) = pair.split_once('=') {
                    match k.to_ascii_lowercase().as_str() {
                        "secret" => secret = v.to_string(),
                        "algorithm" => alg = v.to_ascii_uppercase(),
                        "digits" => {
                            if let Ok(d) = v.parse::<u32>() {
                                if d == 6 || d == 8 {
                                    digits = d;
                                }
                            }
                        }
                        "period" => {
                            if let Ok(p) = v.parse::<u64>() {
                                if (10..=300).contains(&p) {
                                    period = p;
                                }
                            }
                        }
                        _ => {}
                    }
                }
            }
        }
    }

    (secret, alg, digits, period)
}

pub(super) fn compute_totp_at(raw_secret: &str, unix_secs: u64) -> Result<TotpCodeDto, String> {
    let (secret_b32, alg, digits, period) = parse_totp_input(raw_secret);
    let key = decode_base32_rfc4648(&secret_b32)?;
    let counter = unix_secs / period;
    let msg = counter.to_be_bytes();

    let hash: Vec<u8> = match alg.as_str() {
        "SHA256" => {
            let mut mac = <Hmac<Sha256> as Mac>::new_from_slice(&key)
                .map_err(|_| "HMAC init error".to_string())?;
            mac.update(&msg);
            mac.finalize().into_bytes().to_vec()
        }
        "SHA512" => {
            let mut mac = <Hmac<Sha512> as Mac>::new_from_slice(&key)
                .map_err(|_| "HMAC init error".to_string())?;
            mac.update(&msg);
            mac.finalize().into_bytes().to_vec()
        }
        _ => {
            let mut mac = <Hmac<Sha1> as Mac>::new_from_slice(&key)
                .map_err(|_| "HMAC init error".to_string())?;
            mac.update(&msg);
            mac.finalize().into_bytes().to_vec()
        }
    };

    let offset = (hash[hash.len() - 1] & 0x0F) as usize;
    let bin_code: u32 = (((hash[offset] & 0x7F) as u32) << 24)
        | ((hash[offset + 1] as u32) << 16)
        | ((hash[offset + 2] as u32) << 8)
        | (hash[offset + 3] as u32);
    let modulo = 10u32.pow(digits);
    let otp = bin_code % modulo;
    let code = format!("{:0width$}", otp, width = digits as usize);
    let remaining_seconds = period - (unix_secs % period);

    Ok(TotpCodeDto {
        code,
        period,
        remaining_seconds,
    })
}
