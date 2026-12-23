// console.error for code that runs every frame. Errors are kept in production, so a voice
// that fails on each of 60 frames a second would fill the console: each fault is reported once.
const seen = new Set<string>();

export function errorOnce(what: string, where: number, err: unknown) {
  const key = `${what}: ${err}`;
  if (seen.has(key) || seen.size >= 100) return;
  seen.add(key);
  console.error(what, where, err);
}
