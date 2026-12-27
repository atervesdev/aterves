use rand::rngs::OsRng;
use rand::RngCore;

use super::dto::PasswordGenOptions;

// ============================================================================
// Password & Passphrase Generator
// ============================================================================

const PASSPHRASE_WORDS: &[&str] = &[
    "amber", "anchor", "anise", "arcade", "arbor", "ash", "atlas", "autumn", "bamboo", "vesper",
    "basalt", "beacon", "birch", "bistro", "brass", "breeze", "bridge", "bronze", "cairn", "camphor",
    "candle", "canopy", "canyon", "carbon", "cedar", "chalk", "cinder", "cipher", "citron", "clay",
    "clover", "cobalt", "coffee", "compass", "copper", "coral", "cotton", "craft", "crane", "creek",
    "cypress", "dawn", "delta", "drift", "dune", "dusk", "echo", "ember", "enamel", "fable",
    "falcon", "fern", "fiddle", "fjord", "flint", "folio", "forest", "forge", "frost", "gable",
    "garden", "garnet", "ginger", "glacier", "glass", "grain", "granite", "grove", "harbor", "hazel",
    "hearth", "indigo", "ink", "iron", "island", "ivory", "jade", "jasmine", "juniper", "kaolin",
    "kelp", "kettle", "kiln", "koto", "lacquer", "lantern", "larch", "laurel", "ledger", "lichen",
    "linen", "lotus", "lumen", "maple", "marble", "marsh", "matcha", "meadow", "mercury", "mica",
    "mist", "monolith", "moss", "moth", "nebula", "nectar", "needle", "nickel", "nocturne", "nori",
    "oak", "obsidian", "ochre", "olive", "onyx", "opal", "orbit", "orchid", "origami", "osprey",
    "otter", "paper", "patina", "pebble", "peony", "pepper", "pewter", "pine", "plaster", "plum",
    "porcelain", "prism", "quartz", "quill", "rain", "raven", "reed", "resin", "ridge", "river",
    "rosemary", "saffron", "sage", "sakura", "sand", "sapphire", "satchel", "satin", "sequoia", "shade",
    "shale", "shell", "shoji", "sienna", "silk", "silver", "slate", "smoke", "sorrel", "sparrow",
    "spruce", "starling", "steel", "stone", "studio", "sumi", "summit", "sundial", "tallow", "tangerine",
    "tatami", "teak", "thistle", "timber", "topaz", "torii", "tsuba", "tundra", "umber", "velvet",
    "verbena", "vermilion", "vessel", "violet", "walnut", "washi", "willow", "wisteria", "yarrow", "zenith",
];

fn rng_usize(max: usize) -> usize {
    if max <= 1 {
        return 0;
    }
    // Rejection sampling for uniform distribution
    let limit = u64::MAX - (u64::MAX % (max as u64));
    loop {
        let mut buf = [0u8; 8];
        OsRng.fill_bytes(&mut buf);
        let val = u64::from_le_bytes(buf);
        if val < limit {
            return (val % (max as u64)) as usize;
        }
    }
}

pub(super) fn generate_secret_value(opts: &PasswordGenOptions) -> Result<String, String> {
    if opts.mode.eq_ignore_ascii_case("passphrase") {
        let count = opts.word_count.unwrap_or(5).clamp(3, 10);
        let sep = opts.separator.as_deref().unwrap_or("-");
        let capitalize = opts.capitalize.unwrap_or(true);
        let include_num = opts.include_number.unwrap_or(true);
        let num_idx = if include_num { rng_usize(count) } else { usize::MAX };

        let mut words = Vec::with_capacity(count);
        for i in 0..count {
            let raw = PASSPHRASE_WORDS[rng_usize(PASSPHRASE_WORDS.len())];
            let mut w = if capitalize {
                let mut c = raw.chars();
                match c.next() {
                    Some(first) => format!("{}{}", first.to_ascii_uppercase(), c.as_str()),
                    None => String::new(),
                }
            } else {
                raw.to_string()
            };
            if i == num_idx {
                w.push_str(&rng_usize(100).to_string());
            }
            words.push(w);
        }
        return Ok(words.join(sep));
    }

    let length = opts.length.unwrap_or(20).clamp(8, 128);
    let avoid = opts.avoid_ambiguous.unwrap_or(false);
    let use_upper = opts.uppercase.unwrap_or(true);
    let use_lower = opts.lowercase.unwrap_or(true);
    let use_digits = opts.digits.unwrap_or(true);
    let use_symbols = opts.symbols.unwrap_or(true);

    let mut classes: Vec<Vec<char>> = Vec::new();
    let filter_chars = |s: &str| -> Vec<char> {
        s.chars()
            .filter(|c| !avoid || !matches!(c, '0' | 'O' | '1' | 'l' | 'I'))
            .collect()
    };

    if use_upper {
        classes.push(filter_chars("ABCDEFGHIJKLMNOPQRSTUVWXYZ"));
    }
    if use_lower {
        classes.push(filter_chars("abcdefghijklmnopqrstuvwxyz"));
    }
    if use_digits {
        classes.push(filter_chars("0123456789"));
    }
    if use_symbols {
        classes.push(filter_chars("!@#$%^&*()-_=+[]{};:,.?"));
    }

    if classes.is_empty() {
        classes.push(filter_chars("abcdefghijklmnopqrstuvwxyz"));
    }

    let pool: Vec<char> = classes.iter().flatten().copied().collect();
    let mut chars: Vec<char> = Vec::with_capacity(length);

    // Guarantee at least one character from each enabled class
    for class in &classes {
        if chars.len() < length && !class.is_empty() {
            chars.push(class[rng_usize(class.len())]);
        }
    }
    while chars.len() < length {
        chars.push(pool[rng_usize(pool.len())]);
    }

    // Fisher-Yates shuffle
    for i in (1..chars.len()).rev() {
        let j = rng_usize(i + 1);
        chars.swap(i, j);
    }

    Ok(chars.into_iter().collect())
}
