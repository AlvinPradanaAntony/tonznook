use super::{Document, Kind, Line, Source};

const MAX_LINES: usize = 2000;
const MAX_LINE_BYTES: usize = 4096;

fn timestamp(tag: &str) -> Option<i64> {
    let (minutes, seconds) = tag.trim().split_once(':')?;
    let (seconds, fraction) = seconds.split_once(['.', ':']).unwrap_or((seconds, ""));
    let minutes = minutes.parse::<u32>().ok()? as i64;
    let seconds = seconds.parse::<u8>().ok()?;
    if seconds >= 60 || fraction.len() > 3 || !fraction.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    let millis = fraction.parse::<i64>().unwrap_or(0) * 10_i64.pow(3 - fraction.len() as u32);
    Some((minutes * 60 + i64::from(seconds)) * 1000 + millis)
}

fn clean_line(mut text: &str) -> String {
    let mut result = String::with_capacity(text.len());
    while let Some((before, after)) = text.split_once('<') {
        result.push_str(before);
        let Some((tag, tail)) = after.split_once('>') else {
            result.push('<');
            result.push_str(after);
            return result.trim().to_owned();
        };
        if timestamp(tag).is_none() {
            result.push('<');
            result.push_str(tag);
            result.push('>');
        }
        text = tail;
    }
    result.push_str(text);
    result.trim().to_owned()
}

pub fn synced(source: Source, raw: &str) -> Option<Document> {
    let mut rows = Vec::new();
    let mut offset = 0;
    for line in raw.trim_start_matches('\u{feff}').lines() {
        let mut rest = line.trim();
        let mut times = Vec::new();
        while let Some((tag, tail)) = rest.strip_prefix('[').and_then(|s| s.split_once(']')) {
            if let Some(value) = tag
                .split_once(':')
                .filter(|(key, _)| key.trim().eq_ignore_ascii_case("offset"))
                .and_then(|(_, value)| value.trim().parse::<i32>().ok())
            {
                offset = i64::from(value);
            } else if let Some(t) = timestamp(tag) {
                times.push(t);
            } else {
                break;
            }
            rest = tail;
        }
        if rest.len() > MAX_LINE_BYTES {
            continue;
        }
        if !times.is_empty() {
            let text = clean_line(rest);
            rows.extend(
                times
                    .into_iter()
                    .take(MAX_LINES - rows.len())
                    .map(|t| (t, text.clone())),
            );
        }
        if rows.len() == MAX_LINES {
            break;
        }
    }
    rows.sort_by_key(|row| row.0);
    rows.dedup();
    rows.iter()
        .any(|(_, text)| !text.trim().is_empty())
        .then(|| Document {
            source: Some(source),
            kind: Kind::Synced,
            lines: rows
                .into_iter()
                .enumerate()
                .map(|(i, (t, text))| Line {
                    id: i,
                    time_ms: Some((t - offset).max(0)),
                    text,
                })
                .collect(),
        })
}

pub fn plain(source: Source, raw: &str) -> Option<Document> {
    let lines: Vec<_> = raw
        .lines()
        .map(str::trim)
        .filter(|s| !s.trim().is_empty() && s.len() <= MAX_LINE_BYTES)
        .take(MAX_LINES)
        .enumerate()
        .map(|(id, text)| Line {
            id,
            time_ms: None,
            text: text.to_owned(),
        })
        .collect();
    (!lines.is_empty()).then_some(Document {
        source: Some(source),
        kind: Kind::Plain,
        lines,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn timed_blank_lines_preserve_instrumental_breaks() {
        let doc = synced(Source::Lrclib, "[00:01]first\n[00:03]\n[00:07]next").unwrap();
        assert_eq!(doc.lines[1].text, "");
        assert_eq!(doc.lines[1].time_ms, Some(3000));
        assert!(synced(Source::Lrclib, "[00:00]\n[00:03]").is_none());
    }

    #[test]
    fn accepts_indented_stamps_and_removes_enhanced_timing_tags() {
        let doc = synced(
            Source::Lrclib,
            "  [00:02.000]<00:02.000>First <00:03.000>line <aside>\n[00:04] ",
        )
        .unwrap();
        assert_eq!(doc.lines[0].time_ms, Some(2000));
        assert_eq!(doc.lines[0].text, "First line <aside>");
        assert_eq!(doc.lines[1].text, "");
    }

    #[test]
    fn trims_spacing_and_sorts_multi_tags_with_offset() {
        let doc = synced(
            Source::Lrclib,
            "[offset:+250]\n[00:03.05][00:01.2] hi! \n[00:02.123]世界",
        )
        .unwrap();
        assert_eq!(
            doc.lines
                .iter()
                .map(|line| line.time_ms.unwrap())
                .collect::<Vec<_>>(),
            [950, 1873, 2800]
        );
        assert_eq!(doc.lines[0].text, "hi!");
        assert!(synced(Source::Lrclib, "[ar:Artist]\n[00:66.13]oops\n[00:01.00] ").is_none());
    }
}
