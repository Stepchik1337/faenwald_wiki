export function registryReturn(raw: unknown, path: string) {
  if (
    typeof raw !== "string" ||
    raw.length > 2000 ||
    !(raw === path || raw.startsWith(path + "?") || raw.startsWith(path + "#"))
  )
    return null;
  const url = new URL(raw, "https://registry.invalid");
  if (url.pathname !== path) return null;
  return url.pathname + url.search + url.hash;
}
