import { segmentsFromWhisper } from "./core.mjs";
const normalized = (value) =>
  value.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
export function wordsFromWhisper(result) {
  const words = [];
  for (const segment of result.transcription || []) {
    let current;
    for (const token of segment.tokens || []) {
      if (typeof token.text !== "string" || /^\[_/.test(token.text)) continue;
      const start = token.offsets?.from / 1000,
        end = token.offsets?.to / 1000;
      if (!Number.isFinite(start) || !Number.isFinite(end) || end < start)
        continue;
      if (/^\s/u.test(token.text) || !current) {
        current = { text: token.text.trim(), start, end };
        words.push(current);
      } else {
        current.text += token.text;
        current.end = Math.max(end, current.end);
      }
    }
  }
  return words.filter((word) => normalized(word.text) && word.end > word.start);
}
export function narrationTiming(result, approved, offset) {
  const words = wordsFromWhisper(result);
  const expected = approved.match(/\S+/g) || [];
  const matched = [];
  let cursor = 0;
  for (const word of expected) {
    const key = normalized(word);
    if (!key) continue;
    const index = words.findIndex(
      (item, i) =>
        i >= cursor && i < cursor + 5 && normalized(item.text) === key,
    );
    if (index < 0) continue;
    const { start, end } = words[index];
    matched.push({ text: word, start: start + offset, end: end + offset });
    cursor = index + 1;
  }
  const segments = segmentsFromWhisper(result).map((segment) => ({
    ...segment,
    start: segment.start + offset,
    end: segment.end + offset,
  }));
  const complete = matched.length === expected.length;
  return { words: matched, segments, complete };
}
export function phraseCaptions(approved, start, end) {
  const words = approved.match(/\S+/g) || [];
  const result = [];
  for (let i = 0; i < words.length; i += 8)
    result.push({
      start: start + ((end - start) * i) / words.length,
      end:
        start + ((end - start) * Math.min(i + 8, words.length)) / words.length,
      text: words.slice(i, i + 8).join(" "),
    });
  return result;
}
export function headlineCue(headline, words, fallback, minimumLength = 4) {
  const keys = (headline.match(/\S+/g) || [])
    .map(normalized)
    .filter((value) => value.length >= minimumLength);
  return (
    words.find((word) => keys.includes(normalized(word.text)))?.start ??
    fallback
  );
}
