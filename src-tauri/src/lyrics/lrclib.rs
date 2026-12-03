// Adapted from Oyenza Studio, copyright (c) 2026 Jatevo Labs (MIT).
//! LRCLIB matching for media metadata from players and browser tabs.

use serde::Deserialize;

use super::{Document, Kind, Source, lrc};

/// Lyrics with fewer lines of text than this are stubs (a title, a lone
/// "♪"), not lyrics to show.
const MIN_LINES: usize = 4;

/// Synced lyrics stay in sync only when the record is about as long as what
/// plays; a music video with an intro or a radio edit would otherwise light
/// up the wrong lines.
const MAX_SYNC_DRIFT_S: f64 = 6.0;

/// Lowest [`match_score`] that counts as the same song.
const MIN_SCORE: i32 = 40;

/// Separators between artist and song in video titles: hyphen, en dash, em dash.
const SEPARATORS: [&str; 3] = [" - ", " \u{2013} ", " \u{2014} "];

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct TrackQuery {
    pub title: String,
    pub artist: String,
    pub album: String,
    /// Whole seconds; 0 when unknown.
    pub duration_s: u32,
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LrclibRecord {
    #[serde(default)]
    track_name: String,
    #[serde(default)]
    artist_name: String,
    #[serde(default)]
    duration: Option<f64>,
    #[serde(default)]
    instrumental: bool,
    #[serde(default)]
    plain_lyrics: Option<String>,
    #[serde(default)]
    synced_lyrics: Option<String>,
}

impl LrclibRecord {
    fn timed(&self) -> Option<Document> {
        self.synced_lyrics
            .as_deref()
            .and_then(|raw| lrc::synced(Source::Lrclib, raw))
    }

    fn has_full_synced(&self) -> bool {
        self.timed().is_some_and(|doc| enough_lines(&doc))
    }

    fn has_full_plain(&self) -> bool {
        self.plain_lyrics.as_deref().is_some_and(|raw| {
            raw.lines().filter(|line| !line.trim().is_empty()).count() >= MIN_LINES
        })
    }

    pub fn complete(&self) -> bool {
        self.instrumental || self.has_full_synced()
    }

    pub fn document(&self, playing_s: u32) -> Option<Document> {
        if self.instrumental {
            return Some(Document::empty(Some(Source::Lrclib), Kind::Instrumental));
        }

        let timed = self.timed();
        let has_timestamps = timed.is_some();
        if timing_fits(self.duration, playing_s) && timed.as_ref().is_some_and(enough_lines) {
            return timed;
        }
        let plain = self
            .plain_lyrics
            .as_deref()
            .and_then(|raw| lrc::plain(Source::Lrclib, raw))
            .filter(enough_lines);
        if plain.is_some() {
            return plain;
        }
        if let Some(mut doc) = timed.filter(enough_lines) {
            doc.kind = Kind::Plain;
            for line in &mut doc.lines {
                line.time_ms = None;
            }
            return Some(doc);
        }
        self.synced_lyrics
            .as_deref()
            .filter(|raw| !has_timestamps && !raw.trim().is_empty())
            .and_then(|raw| lrc::plain(Source::Lrclib, raw))
            .filter(enough_lines)
    }
}

fn enough_lines(doc: &Document) -> bool {
    doc.lines
        .iter()
        .filter(|line| !line.text.trim().is_empty())
        .count()
        >= MIN_LINES
}

/// Whether lyrics timed for a recording line up with the track playing.
fn timing_fits(record_s: Option<f64>, playing_s: u32) -> bool {
    match record_s {
        Some(d) if d > 0.0 && playing_s > 0 => (d - playing_s as f64).abs() <= MAX_SYNC_DRIFT_S,
        _ => true,
    }
}

/// Pick the best search hit: prefer synced lyrics, close duration and a
/// matching normalised title/artist. Stubs (see [`MIN_LINES`]) never win.
pub fn best_match<'a>(records: &'a [LrclibRecord], q: &TrackQuery) -> Option<&'a LrclibRecord> {
    records
        .iter()
        .filter_map(|r| {
            let synced = r.has_full_synced();
            if !(synced || r.has_full_plain() || r.instrumental) {
                return None;
            }
            match_score(q, &r.track_name, &r.artist_name, r.duration, synced).map(|s| (s, r))
        })
        .max_by_key(|(s, _)| *s)
        .filter(|(s, _)| *s >= MIN_SCORE)
        .map(|(_, r)| r)
}

/// How well a candidate fits the query; `None` when the title doesn't match
/// at all. Title, artist, duration and synced lyrics add up; compare with
/// [`MIN_SCORE`].
fn match_score(
    q: &TrackQuery,
    title: &str,
    artist: &str,
    duration_s: Option<f64>,
    synced: bool,
) -> Option<i32> {
    let want_title = fold(&q.title);
    let want_artist = fold(&q.artist);
    let t = fold(title);
    let a = fold(artist);
    let mut score = 0i32;
    if t.is_empty() || want_title.is_empty() {
        return None;
    } else if t == want_title {
        score += 40;
    } else if t.contains(&want_title) || want_title.contains(&t) {
        score += 20;
    } else {
        return None;
    }
    if !want_artist.is_empty() {
        if a == want_artist {
            score += 30;
        } else if !a.is_empty() && (a.contains(&want_artist) || want_artist.contains(&a)) {
            score += 15;
        }
    }
    if q.duration_s > 0
        && let Some(d) = duration_s
    {
        let diff = (d - q.duration_s as f64).abs();
        if diff <= 2.0 {
            score += 25;
        } else if diff <= 6.0 {
            score += 10;
        } else if diff > 20.0 {
            score -= 30;
        }
    }
    if synced {
        score += 20;
    }
    Some(score)
}

/// Lowercase, strip punctuation and collapse whitespace for comparisons.
fn fold(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut last_space = true;
    for c in s.chars().flat_map(|c| c.to_lowercase()) {
        if c.is_alphanumeric() {
            out.push(c);
            last_space = false;
        } else if !last_space {
            out.push(' ');
            last_space = true;
        }
    }
    out.trim_end().to_string()
}

/// Clean media metadata coming from players and browsers so it matches the
/// database: strips "(Official Video)", "[4K UPGRADE]", "M/V", "[Lyrics]",
/// "[Sub Thai]", "(Lirik dan Terjemahan)", "- Remastered 2011",
/// "VEVO"/" - Topic" channel suffixes, and splits
/// "Artist - Title" (or "Title – Artist") titles that browsers report with
/// the channel as artist.
pub fn normalize_query(q: &TrackQuery) -> TrackQuery {
    let mut artist = q.artist.trim().to_string();
    let mut title = q.title.trim().to_string();

    for suffix in [" - Topic", "VEVO", "Vevo", " Official"] {
        if let Some(stripped) = artist.strip_suffix(suffix) {
            artist = stripped.trim().to_string();
        }
    }

    // "Artist - Title" or "Title – Artist" in the title (YouTube/browser sessions).
    if let Some((left, right)) = split_title(&title) {
        if artist.is_empty() || names_artist(left, &artist) {
            (artist, title) = (strip_decorations(left), right.to_string());
        } else if is_artist(right, &artist) {
            (artist, title) = (strip_decorations(right), left.to_string());
        }
    }

    let title = clean_title(&title);
    let album = strip_decorations(&q.album);
    TrackQuery {
        title,
        artist,
        album,
        duration_s: q.duration_s,
    }
}

/// A song name without upload noise, "feat." parts or wrapping quotes.
fn clean_title(s: &str) -> String {
    let mut title = strip_decorations(s);
    // Remove "feat." parts from the title; LRCLIB keys usually omit them.
    // ASCII-only matching keeps byte offsets valid for the original string
    // (`to_lowercase` changes the length of e.g. "İ" and the Kelvin sign).
    for marker in ["(feat.", "(ft.", "[feat.", "[ft.", "feat.", "ft.", "(with "] {
        if let Some(i) = find_marker(&title, marker) {
            title = title[..i].trim().to_string();
        }
    }
    unquote(&title)
}

/// The first credited artist ("A, B & C" → "A").
pub fn primary_artist(artist: &str) -> String {
    artist
        .split([',', '&', ';', '/'])
        .next()
        .unwrap_or(artist)
        .split(" x ")
        .next()
        .unwrap_or(artist)
        .trim()
        .to_string()
}

/// For a browser tab whose channel names neither side of "A - B" (a lyric
/// channel, a record label): the title read as "Artist - Song", the usual
/// order, then as "Song - Artist", to try in turn when the query as reported
/// finds nothing. Only for browser sessions: player titles like
/// "Song - Live" have no artist in them.
pub fn title_guesses(q: &TrackQuery) -> Vec<TrackQuery> {
    let Some((left, right)) = split_title(&q.title) else {
        return Vec::new();
    };
    [(left, right), (right, left)]
        .into_iter()
        .filter_map(|(artist, song)| {
            let artist = strip_decorations(artist);
            let title = clean_title(song);
            (!artist.is_empty() && !title.is_empty()).then(|| TrackQuery {
                title,
                artist,
                album: String::new(),
                duration_s: q.duration_s,
            })
        })
        .collect()
}

/// The title split at its first artist/song separator.
fn split_title(title: &str) -> Option<(&str, &str)> {
    SEPARATORS
        .iter()
        .filter_map(|sep| title.find(sep).map(|i| (i, sep.len())))
        .min_by_key(|(i, _)| *i)
        .map(|(i, n)| (title[..i].trim(), title[i + n..].trim()))
        .filter(|(l, r)| !l.is_empty() && !r.is_empty())
}

/// Folded and without spaces: channel names are often "TheLanterns".
fn squash(s: &str) -> String {
    fold(s).replace(' ', "")
}

/// Whether the left side of "A - B" names `artist` (often the channel:
/// "TheLanternsVEVO", "The Lanterns Music").
fn names_artist(side: &str, artist: &str) -> bool {
    let (side, artist) = (squash(&strip_decorations(side)), squash(artist));
    !side.is_empty() && !artist.is_empty() && (artist.contains(&side) || side.contains(&artist))
}

/// Whether the right side of "A - B" is the artist itself, so the title is
/// "Song – Artist". Stricter than [`names_artist`]: "Song - Band Remix" by
/// "Band" stays one title.
fn is_artist(side: &str, artist: &str) -> bool {
    let (side, artist) = (squash(&strip_decorations(side)), squash(artist));
    !side.is_empty() && (side == artist || artist.starts_with(&side))
}

/// Words that mark a bracketed part ("(Official Video)", "[4K UPGRADE]") as
/// upload noise rather than part of the song's name.
const NOISE_WORDS: &[&str] = &[
    "official",
    "oficial",
    "officiel",
    "video",
    "videoclip",
    "lyric",
    "lyrics",
    "lirik",
    "visualizer",
    "visualiser",
    "audio",
    "hd",
    "hq",
    "4k",
    "8k",
    "mv",
    "explicit",
    // Lyrics, subtitles and translations on fan and label uploads: "[Sub Thai]",
    // "(Lirik dan Terjemahan)", "[Vietsub]", "(Legendado)", "(Letra)".
    "letra",
    "paroles",
    "testo",
    "romanized",
    "romaji",
    "sub",
    "subs",
    "subbed",
    "subtitle",
    "subtitles",
    "subtitled",
    "subtítulos",
    "engsub",
    "thaisub",
    "indosub",
    "subindo",
    "vietsub",
    "terjemahan",
    "translation",
    "translated",
    "legendado",
    "legendada",
    "subtitulado",
    "subtitulada",
    "traducida",
    "traducido",
    "traducción",
    "tradução",
    "traduction",
    "traduzione",
    "übersetzung",
];

/// The same tags where words aren't split by spaces, found anywhere in the
/// bracket: Thai "ซับไทย" (Thai subs), "แปลไทย" / "คำแปล" (translation),
/// "เนื้อเพลง" (lyrics); Korean "자막" (subtitles), "가사" (lyrics), "해석" /
/// "번역" (translation); Chinese and Japanese "字幕" / "中字" (subtitles),
/// "歌詞" / "歌词" (lyrics), "和訳" / "翻譯" / "翻译" (translation). Vietnamese
/// "lời bài hát" (lyrics) is a phrase.
const NOISE_PARTS: &[&str] = &[
    "ซับไทย",
    "แปลไทย",
    "คำแปล",
    "เนื้อเพลง",
    "자막",
    "가사",
    "해석",
    "번역",
    "字幕",
    "中字",
    "歌詞",
    "歌词",
    "和訳",
    "翻譯",
    "翻译",
    "lời bài hát",
];

/// Unbracketed tags at the end of a title ("GANGNAM STYLE M/V"). Single words
/// like "Video" are left alone: "Home Video" is a song. Longer tags come
/// before the tags they end with.
const NOISE_TAILS: &[&str] = &[
    " official music video",
    " official lyric video",
    " official video",
    " official audio",
    " official mv",
    " lyric video",
    " m/v",
    " mv",
    " lirik dan terjemahan",
    " lirik terjemahan",
    " lyrics + vietsub",
    " sub thai",
    " thai sub",
    " sub indo",
    " indo sub",
    " eng sub",
    " engsub",
    " thaisub",
    " indosub",
    " vietsub",
];

fn is_noise(inner: &str) -> bool {
    let f = fold(inner);
    // Thai tone marks aren't alphanumeric, so `fold` would split "เนื้อเพลง":
    // match the parts against the bracket as written.
    let lower = inner.to_lowercase();
    f.contains("remaster")
        || f == "m v"
        || f.split(' ').any(|w| NOISE_WORDS.contains(&w))
        || NOISE_PARTS.iter().any(|p| lower.contains(p))
}

fn strip_decorations(s: &str) -> String {
    let mut out = s.trim().to_string();
    // Bracketed noise anywhere: (Official Video), [Lyrics], (4K Remaster), …
    'groups: loop {
        for (open, close) in [('(', ')'), ('[', ']'), ('\u{3010}', '\u{3011}')] {
            let mut end = out.len();
            while let Some(a) = out[..end].rfind(open) {
                let inner_start = a + open.len_utf8();
                if let Some(len) = out[inner_start..].find(close)
                    && is_noise(&out[inner_start..inner_start + len])
                {
                    let rest = &out[inner_start + len + close.len_utf8()..];
                    out = format!("{} {}", out[..a].trim_end(), rest.trim_start())
                        .trim()
                        .to_string();
                    continue 'groups;
                }
                end = a;
            }
        }
        break;
    }
    // "Song | Official Video".
    if let Some(i) = out.rfind(" | ")
        && is_noise(&out[i + 3..])
    {
        out = out[..i].trim().to_string();
    }
    // Unbracketed tags at the end; never down to nothing.
    while let Some(rest) = NOISE_TAILS
        .iter()
        .find_map(|t| strip_suffix_ascii_ci(&out, t))
    {
        if rest.trim().is_empty() {
            break;
        }
        out = rest.trim().to_string();
    }
    // " - Remastered 2011" style suffixes. The separator is searched in `out`
    // itself so the index is valid for slicing it.
    if let Some(i) = out.rfind(" - ") {
        let tail = out[i + 3..].to_lowercase();
        if tail.contains("remaster")
            || tail.contains("live") && tail.contains("version")
            || tail.starts_with("mono")
        {
            out = out[..i].trim().to_string();
        }
    }
    out
}

/// `s` without a trailing ASCII `suffix`, compared case-insensitively.
fn strip_suffix_ascii_ci<'a>(s: &'a str, suffix: &str) -> Option<&'a str> {
    let at = s.len().checked_sub(suffix.len())?;
    (s.is_char_boundary(at) && s.as_bytes()[at..].eq_ignore_ascii_case(suffix.as_bytes()))
        .then(|| &s[..at])
}

/// A song name wrapped in quotes ("'Paper Boats'", K-pop uploads) without them.
fn unquote(s: &str) -> String {
    for (open, close) in [
        ('\'', '\''),
        ('"', '"'),
        ('\u{2018}', '\u{2019}'),
        ('\u{201C}', '\u{201D}'),
        ('\u{300C}', '\u{300D}'),
    ] {
        if let Some(inner) = s.strip_prefix(open).and_then(|r| r.strip_suffix(close))
            && !inner.trim().is_empty()
            && !inner.contains(close)
        {
            return inner.trim().to_string();
        }
    }
    s.to_string()
}

fn find_ascii_ci_from(hay: &str, needle: &str, from: usize) -> Option<usize> {
    let (h, n) = (hay.as_bytes(), needle.as_bytes());
    if n.is_empty() {
        return (from <= h.len()).then_some(from);
    }
    if n.len() > h.len() {
        return None;
    }
    (from..=h.len() - n.len()).find(|&i| h[i..i + n.len()].eq_ignore_ascii_case(n))
}

/// Where a "feat." style `marker` starts in `title`, if it does so after some
/// text and at a word start ("Defeat." and "Left." are not markers).
fn find_marker(title: &str, marker: &str) -> Option<usize> {
    let mut from = 0;
    while let Some(i) = find_ascii_ci_from(title, marker, from) {
        let at_word_start = marker.starts_with(['(', '['])
            || title[..i]
                .chars()
                .next_back()
                .is_some_and(|c| !c.is_alphanumeric());
        if i > 0 && at_word_start {
            return Some(i);
        }
        from = i + 1;
        // Step to the next char boundary (the match start is ASCII, so i + 1 is one).
        while from < title.len() && !title.is_char_boundary(from) {
            from += 1;
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalizes_bracket_tags_and_topic_channels_with_unicode_separators() {
        let query = normalize_query(&TrackQuery {
            title: "The Lanterns – Paper Boats (Official Music Video) [Lirik dan Terjemahan]"
                .into(),
            artist: "The Lanterns - Topic".into(),
            ..TrackQuery::default()
        });
        assert_eq!(query.title, "Paper Boats");
        assert_eq!(query.artist, "The Lanterns");
    }

    #[test]
    fn searches_both_title_orders_and_ranks_by_artist_duration_and_synced_lyrics() {
        let query = normalize_query(&TrackQuery {
            title: "Runaway Baby - Bruno Mars / Myth0King ver. (Cover)".into(),
            artist: "Myth0King".into(),
            duration_s: 147,
            ..TrackQuery::default()
        });
        let guesses = title_guesses(&query);
        assert_eq!(primary_artist(&guesses[1].artist), "Bruno Mars");
        assert_eq!(guesses[1].title, "Runaway Baby");
        let record = |artist: &str, duration| LrclibRecord {
            track_name: "Runaway Baby".into(),
            artist_name: artist.into(),
            duration: Some(duration),
            synced_lyrics: Some("[00:01]One\n[00:02]Two\n[00:03]Three\n[00:04]Four".into()),
            ..LrclibRecord::default()
        };
        let records = [record("Other Artist", 147.0), record("Bruno Mars", 148.0)];
        let hit = best_match(&records, &guesses[1]).unwrap();
        assert_eq!(hit.artist_name, "Bruno Mars");
        assert_eq!(hit.document(147).unwrap().kind, Kind::Synced);
        let plain = hit.document(170).unwrap();
        assert_eq!(plain.kind, Kind::Plain);
        assert!(plain.lines.iter().all(|line| line.time_ms.is_none()));
    }
}
