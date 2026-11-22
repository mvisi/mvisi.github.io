// Rough minutes to read a Markdown body, at about 230 words per minute.
export function readingTime(body = ""): number {
  const words = body.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 230));
}
