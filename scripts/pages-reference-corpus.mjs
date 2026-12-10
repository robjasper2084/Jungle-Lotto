/** Search the same lower-cased, newline-joined corpus without constructing
 * a repository-sized JavaScript string. A newline separates every input
 * file, so casing and non-newline tokens can be evaluated per file. Keep
 * only a bounded suffix for unusual filenames containing literal newlines. */
export async function findReferenceTokens(contents, tokens) {
  const pending = new Set(tokens);
  const found = new Set();
  if (pending.delete('')) found.add('');
  let boundaryLength = 0;
  for (const token of pending) {
    if (token.includes('\n')) boundaryLength = Math.max(boundaryLength, 1, token.length - 1);
  }
  let first = true;
  let tail = '';
  for await (const content of contents) {
    // Always consume every input, even when all references are found, so a
    // missing or unreadable reference file still fails the build.
    if (!pending.size) continue;
    const text = content.toLowerCase();
    const prefix = !first && boundaryLength ? tail + '\n' : '';
    const boundary = prefix ? prefix + text.slice(0, boundaryLength) : '';
    for (const token of pending) {
      if (text.includes(token) || (boundary && token.includes('\n') && boundary.includes(token))) {
        pending.delete(token);
        found.add(token);
      }
    }
    if (boundaryLength) {
      tail = text.length >= boundaryLength
        ? text.slice(-boundaryLength)
        : (prefix + text).slice(-boundaryLength);
    }
    first = false;
  }
  return found;
}
