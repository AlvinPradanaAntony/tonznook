use super::romanize::{self, JaWord, Ruby};
use windows::Globalization::JapanesePhoneticAnalyzer;
use windows::Win32::System::Com::{
    COINIT_APARTMENTTHREADED, COINIT_DISABLE_OLE1DDE, CoInitializeEx, CoUninitialize,
};
use windows::core::HSTRING;

const ANALYZER_MAX: usize = 100;

pub(super) fn japanese(line: &str) -> Result<(Vec<Ruby>, usize), String> {
    let mut words: Vec<(String, String, bool)> = Vec::new();
    for chunk in chunks(line, ANALYZER_MAX) {
        let found = JapanesePhoneticAnalyzer::GetWords(&HSTRING::from(chunk))
            .map_err(|e| format!("Windows' Japanese reading analyzer failed ({e})"))?;
        if found.Size().unwrap_or(0) == 0 && romanize::needs_roman(chunk) {
            // Windows 11 keeps the analyzer's dictionary (IME\IMEJP\DICTS\
            // SDDS0411.DIC) in the Japanese typing feature; without it every
            // line comes back empty.
            return Err("Windows has no Japanese reading data (add Japanese typing: Settings > Time & language > Language & region)".into());
        }
        let mut read: Vec<(String, String, bool)> = Vec::new();
        for w in &found {
            let display = w
                .DisplayText()
                .map_err(|e| format!("Windows' Japanese reading analyzer failed ({e})"))?
                .to_string_lossy();
            let yomi = w
                .YomiText()
                .map(|y| y.to_string_lossy())
                .unwrap_or_default();
            read.push((display, yomi, w.IsPhraseStart().unwrap_or(true)));
        }
        // The analyzer hands Latin letters and spaces back in full width
        // ("ｈｏｌｄ", "　"): the pieces show the line's own characters.
        if let Some(own) = align(chunk, read.iter().map(|w| w.0.as_str())) {
            for (w, text) in read.iter_mut().zip(own) {
                w.0 = text.to_string();
            }
        } else {
            for w in &mut read {
                w.0 = w.0.chars().map(narrow).collect();
            }
        }
        words.extend(read);
    }
    // Kanji handed back as their own "reading" (or with none) aren't read.
    let mut unread = 0;
    let ja: Vec<JaWord> = words
        .iter()
        .map(|(d, y, p)| {
            let ok = !has_kanji(d) || (!y.is_empty() && !has_kanji(y));
            unread += usize::from(!ok);
            JaWord {
                display: d,
                yomi: if ok { y } else { "" },
                phrase_start: *p,
            }
        })
        .collect();
    Ok((romanize::japanese_ruby(&ja), unread))
}

/// The text has CJK ideographs (kanji).
fn has_kanji(s: &str) -> bool {
    s.chars()
        .any(|c| ('\u{4E00}'..='\u{9FFF}').contains(&c) || ('\u{3400}'..='\u{4DBF}').contains(&c))
}

/// `line` cut into the analyzer's `words` (same characters up to width), or
/// None when they don't line up.
fn align<'a, 'w>(line: &'a str, words: impl Iterator<Item = &'w str>) -> Option<Vec<&'a str>> {
    let mut out = Vec::new();
    let mut rest = line;
    for w in words {
        let mut end = 0;
        let mut own = rest.char_indices();
        for c in w.chars() {
            let (i, o) = own.next()?;
            if narrow(o) != narrow(c) {
                return None;
            }
            end = i + o.len_utf8();
        }
        out.push(&rest[..end]);
        rest = &rest[end..];
    }
    rest.is_empty().then_some(out)
}

/// Full-width ASCII and the ideographic space as plain ASCII.
fn narrow(c: char) -> char {
    match c {
        '\u{3000}' => ' ',
        '\u{FF01}'..='\u{FF5E}' => char::from_u32(c as u32 - 0xFEE0).unwrap_or(c),
        _ => c,
    }
}

/// `s` cut into consecutive pieces of at most `max` characters, after a
/// space when it can; together they are `s` exactly.
fn chunks(s: &str, max: usize) -> Vec<&str> {
    let mut out = Vec::new();
    let mut rest = s;
    while rest.encode_utf16().count() > max {
        let mut units = 0;
        let cut = rest
            .char_indices()
            .find_map(|(i, c)| {
                units += c.len_utf16();
                (units > max).then_some(i)
            })
            .unwrap_or(rest.len());
        let at = rest[..cut]
            .rfind(' ')
            .map(|i| i + 1)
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

/// Run `f` on a short-lived thread in a single-threaded COM apartment
/// (synchronous calls only, so it needs no message loop). None when the
/// thread can't start or `f` panics.
pub(super) fn on_sta<R: Send>(f: impl FnOnce() -> R + Send) -> Option<R> {
    struct Sta(bool);
    impl Drop for Sta {
        fn drop(&mut self) {
            if self.0 {
                unsafe { CoUninitialize() };
            }
        }
    }
    std::thread::scope(|s| {
        let t = std::thread::Builder::new()
            .name("tonznook-romaji".into())
            .spawn_scoped(s, || {
                unsafe { CoInitializeEx(None, COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE) }
                    .ok()
                    .ok()?;
                let _com = Sta(true);
                Some(f())
            });
        t.ok()?.join().ok().flatten()
    })
}
