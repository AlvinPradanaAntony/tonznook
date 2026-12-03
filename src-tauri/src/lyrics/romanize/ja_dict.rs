//! Japanese readings from Oyenza Studio's own dictionary, for Macs and for PCs
//! where Windows' reading analyzer has no data (Windows 11 keeps it in the
//! Japanese typing feature, which most PCs outside Japan don't have).
//!
//! The dictionary is mecab-ipadic 2.7.0-20070801 trimmed for lyrics and
//! compiled for vibrato, a Rust port of MeCab's method: `data/ja-readings.dic.zst`
//! (3.8 MB packed, 14 MB loaded), built by `tools/make_ja_dict.py` and
//! downloaded as the Japanese readings add-on (Tonznook app data). Every copy
//! must carry mecab-ipadic's notice (THIRD-PARTY-NOTICES.txt). A line is split
//! into the cheapest chain of dictionary words, and the words go through the
//! same [`japanese_ruby`] as the analyzer's.
//!
//! Each entry's feature is a class letter, then its reading in katakana when
//! the word has kanji ("N,ヨル"): N content word, P particle, A auxiliary verb,
//! T te/ta ending, J suffix or dependent word, F prefix, S symbol, D number,
//! C counter. A number and its counter read as one word, with the sound
//! changes the dictionary leaves out (一歩 ippo, 三本 sanbon, 二人 futari).

use super::{JaWord, Ruby, is_han, is_kana, japanese_ruby};
use std::io::Read;
use vibrato::{Dictionary, Tokenizer};

/// Lines longer than this are read in chunks, cut after a space when there is one.
const CHUNK_MAX: usize = 400;

/// A loaded reading dictionary (about 14 MB of memory).
pub struct JaDict {
    tokenizer: Tokenizer,
}

/// A word with its reading in hiragana (empty when it's written in kana, or
/// has kanji the dictionary doesn't know).
struct Word {
    display: String,
    yomi: String,
    phrase_start: bool,
    class: char,
}

impl JaDict {
    /// Load a dictionary packed by `tools/make_ja_dict.py` (the Japanese
    /// readings add-on's file; about 0.1 s in a release build).
    pub fn load(packed: &[u8]) -> Result<JaDict, String> {
        let fail = |e: &dyn std::fmt::Display| {
            format!("couldn't load Oyenza Studio's Japanese reading dictionary ({e})")
        };
        const MAX_UNPACKED: u64 = 32 * 1024 * 1024;
        let mut raw = Vec::new();
        ruzstd::decoding::StreamingDecoder::new(packed)
            .map_err(|e| fail(&e))?
            .take(MAX_UNPACKED + 1)
            .read_to_end(&mut raw)
            .map_err(|e| fail(&e))?;
        if raw.len() as u64 > MAX_UNPACKED {
            return Err("Japanese dictionary exceeds the unpacked size limit".into());
        }
        let dict = Dictionary::read(&raw[..]).map_err(|e| fail(&e))?;
        Ok(JaDict {
            tokenizer: Tokenizer::new(dict),
        })
    }

    /// `line` in pieces with their romaji, as [`japanese_ruby`] gives them for
    /// Windows' analyzer: joining the pieces' text gives back the line.
    pub fn ruby(&self, line: &str) -> Vec<Ruby> {
        let words = self.words(line);
        let ja: Vec<JaWord> = words
            .iter()
            .map(|w| JaWord {
                display: &w.display,
                yomi: &w.yomi,
                phrase_start: w.phrase_start,
            })
            .collect();
        japanese_ruby(&ja)
    }

    /// The line's words, with te/ta endings joined to their verb the way
    /// Windows' analyzer splits verbs (呼ん|だ becomes 呼んだ, so it reads
    /// "yonda", not "yon da"), and counters joined to their number.
    fn words(&self, line: &str) -> Vec<Word> {
        let mut worker = self.tokenizer.new_worker();
        let mut words: Vec<Word> = Vec::new();
        for chunk in chunks(line, CHUNK_MAX) {
            worker.reset_sentence(chunk);
            worker.tokenize();
            let mut after_prefix = false;
            for i in 0..worker.num_tokens() {
                let token = worker.token(i);
                let surface = token.surface();
                let (class, reading) = feature(token.feature());
                if class == 'T'
                    && let Some(verb) = words
                        .last_mut()
                        .filter(|w| matches!(w.class, 'N' | 'J') && kana_known(w))
                {
                    if verb.yomi.is_empty() {
                        verb.yomi = hiragana(&verb.display);
                    }
                    verb.yomi.push_str(&hiragana(surface));
                    verb.display.push_str(surface);
                    continue;
                }
                let yomi = reading.map(hiragana).unwrap_or_default();
                let after_number = words.last().is_some_and(|w| w.class == 'D');
                if class == 'C' && after_number {
                    // A whole number on its own (二人), not the end of a longer one (十二人).
                    let alone = words.len() < 2 || words[words.len() - 2].class != 'D';
                    let number = words.last_mut().expect("after a number");
                    if let Some(both) =
                        counted(&number.display, &number.yomi, surface, &yomi, alone)
                    {
                        number.display.push_str(surface);
                        number.yomi = both;
                        number.class = 'N';
                        continue;
                    }
                }
                words.push(Word {
                    display: surface.to_string(),
                    yomi,
                    // Numbers join the number before them (十一 is one).
                    phrase_start: matches!(class, 'N' | 'F' | 'S' | 'D')
                        && !after_prefix
                        && !(class == 'D' && after_number),
                    class,
                });
                after_prefix = class == 'F';
            }
        }
        words
    }
}

/// Counters whose sound changes after a number, and how they read after さん,
/// なん, せん or まん when that changes too (三本 sanbon, 何階 nangai).
const COUNTERS: &[(&str, Option<&str>)] = &[
    ("回", None),
    ("階", Some("がい")),
    ("個", None),
    ("曲", None),
    ("軒", Some("げん")),
    ("歳", None),
    ("冊", None),
    ("週", None),
    ("足", Some("ぞく")),
    ("点", None),
    ("着", None),
    ("通", None),
    ("句", None),
    ("分", Some("ぷん")),
    ("本", Some("ぼん")),
    ("杯", Some("ばい")),
    ("匹", Some("びき")),
    ("歩", Some("ぽ")),
    ("泊", Some("ぱく")),
    ("発", Some("ぱつ")),
    ("拍", Some("ぱく")),
    ("遍", Some("べん")),
];

/// How a number and the counter after it read together, when that's more
/// than one reading after the other: 一人 hitori, 二人 futari, 四人 yonin,
/// and the sound changes of 一歩 ippo, 六回 rokkai, 三本 sanbon, 何分 nanpun.
/// None when nothing changes. `alone`: the number isn't the end of a longer
/// one (the 二 of 十二人 reads ni).
fn counted(
    number: &str,
    number_yomi: &str,
    counter: &str,
    counter_yomi: &str,
    alone: bool,
) -> Option<String> {
    if counter == "人" {
        return match number {
            "一" | "1" | "１" if alone => Some("ひとり".into()),
            "二" | "2" | "２" if alone => Some("ふたり".into()),
            "四" | "4" | "４" => Some("よにん".into()),
            _ => None,
        };
    }
    let (_, after_n) = COUNTERS.iter().find(|(c, _)| *c == counter)?;
    let first = counter_yomi.chars().next()?;
    let row = |chars: &str| chars.contains(first);
    let (k, s, t, h) = (
        row("かきくけこ"),
        row("さしすせそ"),
        row("たちつてと"),
        row("はひふへほ"),
    );
    // いち, はち and じゅう end in a double consonant before k, s, t and h; ろく
    // and ひゃく only before k and h. After it, h becomes p.
    let doubled = if number_yomi.ends_with("いち")
        || number_yomi.ends_with("はち")
        || number_yomi.ends_with("じゅう")
    {
        k || s || t || h
    } else {
        (number_yomi.ends_with("ろく") || number_yomi.ends_with("ひゃく")) && (k || h)
    };
    if doubled {
        let mut both: String = number_yomi
            .chars()
            .take(number_yomi.chars().count() - 1)
            .collect();
        both.push('っ');
        both.push(if h { pa_row(first) } else { first });
        both.extend(counter_yomi.chars().skip(1));
        return Some(both);
    }
    let voiced = ["さん", "なん", "せん", "まん"]
        .iter()
        .any(|n| number_yomi.ends_with(n))
        || (number_yomi.ends_with("よん") && counter == "分");
    after_n
        .filter(|_| voiced)
        .map(|after| format!("{number_yomi}{after}"))
}

/// は ひ ふ へ ほ as ぱ ぴ ぷ ぺ ぽ.
fn pa_row(c: char) -> char {
    match c {
        'は' => 'ぱ',
        'ひ' => 'ぴ',
        'ふ' => 'ぷ',
        'へ' => 'ぺ',
        'ほ' => 'ぽ',
        _ => c,
    }
}

/// A token's class letter and reading (katakana), from "N,ヨル" or "P".
fn feature(f: &str) -> (char, Option<&str>) {
    let (class, reading) = f.split_once(',').unwrap_or((f, ""));
    (
        class.chars().next().unwrap_or('N'),
        Some(reading).filter(|r| !r.is_empty()),
    )
}

/// A Japanese word whose kana are known: written in kana, or with a reading.
fn kana_known(w: &Word) -> bool {
    w.display.chars().any(|c| is_kana(c) || is_han(c))
        && (!w.yomi.is_empty() || !w.display.chars().any(is_han))
}

/// Katakana as hiragana (the analyzer's readings are hiragana too).
fn hiragana(s: &str) -> String {
    s.chars()
        .map(|c| {
            if ('\u{30A1}'..='\u{30F6}').contains(&c) {
                char::from_u32(c as u32 - 0x60).unwrap_or(c)
            } else {
                c
            }
        })
        .collect()
}

/// `s` cut into consecutive chunks of at most `max` characters, after a
/// space when it can; together they are `s` exactly.
fn chunks(s: &str, max: usize) -> Vec<&str> {
    let mut out = Vec::new();
    let mut rest = s;
    while rest.chars().count() > max {
        let cut = rest.char_indices().nth(max).map_or(rest.len(), |(i, _)| i);
        let at = rest[..cut]
            .rfind(char::is_whitespace)
            .map(|i| i + rest[i..].chars().next().map_or(1, char::len_utf8))
            .filter(|&i| i < cut)
            .unwrap_or(cut);
        out.push(&rest[..at]);
        rest = &rest[at..];
    }
    if !rest.is_empty() {
        out.push(rest);
    }
    out
}
