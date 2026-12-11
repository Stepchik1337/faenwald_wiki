import { stemmer } from "@orama/stemmers/russian";

export function searchWords(text: string) {
  return text.match(/[\p{L}\p{N}]+/gu) ?? [];
}

export function searchStem(word: string) {
  return /^[а-я]+$/u.test(word) ? stemmer(word) : word;
}

export function indexedTerms(text: string) {
  const words = searchWords(text);
  return words
    .flatMap((word) => {
      const stem = searchStem(word);
      return stem === word ? [word] : [word, stem];
    })
    .join(" ");
}

export function oneEditApart(query: string, word: string) {
  if (Math.abs(query.length - word.length) > 1) return false;
  const [short, long] =
    query.length <= word.length ? [query, word] : [word, query];
  let i = 0;
  while (i < short.length && short[i] === long[i]) i++;
  if (short.length < long.length) return short.slice(i) === long.slice(i + 1);
  if (short.slice(i + 1) === long.slice(i + 1)) return true;
  return (
    short[i] === long[i + 1] &&
    short[i + 1] === long[i] &&
    short.slice(i + 2) === long.slice(i + 2)
  );
}
