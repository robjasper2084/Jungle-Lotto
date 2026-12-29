import { basename } from 'node:path';

export function mediaReferenceTokens(file) {
  const normalizedFile = file.toLowerCase();
  const fileName = basename(file).toLowerCase();
  return [
    normalizedFile,
    encodeURI(normalizedFile).toLowerCase(),
    fileName,
    encodeURIComponent(fileName).toLowerCase(),
  ];
}

export async function scanReferenceTokens(tokens, texts) {
  // Aho-Corasick over UTF-16 code units, exactly like String.includes.
  // Memory is bounded by the token trie plus one decoded reference file,
  // rather than the size of the entire reference corpus.
  const wanted = new Set(tokens);
  const found = new Set();
  if (wanted.delete("")) found.add("");
  const nodes = [{edges:new Map(), fail:0, output:0, token:null}];
  for (const token of wanted) {
    let state = 0;
    for (let i = 0; i < token.length; i++) {
      const code = token.charCodeAt(i);
      let child = nodes[state].edges.get(code);
      if (child === undefined) {
        child = nodes.length;
        nodes.push({edges:new Map(), fail:0, output:0, token:null});
        nodes[state].edges.set(code, child);
      }
      state = child;
    }
    nodes[state].token = token;
  }
  const queue = [...nodes[0].edges.values()];
  for (let i = 0; i < queue.length; i++) {
    const parent = queue[i];
    for (const [code, child] of nodes[parent].edges) {
      let fallback = nodes[parent].fail;
      while (fallback && !nodes[fallback].edges.has(code)) fallback = nodes[fallback].fail;
      const fail = nodes[fallback].edges.get(code) ?? 0;
      nodes[child].fail = fail;
      nodes[child].output = nodes[fail].token !== null ? fail : nodes[fail].output;
      queue.push(child);
    }
  }
  let state = 0;
  function consume(text) {
    for (let i = 0; i < text.length; i++) {
      const code = text.charCodeAt(i);
      while (state && !nodes[state].edges.has(code)) state = nodes[state].fail;
      state = nodes[state].edges.get(code) ?? 0;
      for (let hit = state; hit; hit = nodes[hit].output) {
        if (nodes[hit].token !== null) found.add(nodes[hit].token);
      }
      if (found.size === wanted.size + (found.has("") ? 1 : 0)) return;
    }
  }
  let first = true;
  for await (const text of texts) {
    // Keep reading even after all matches, so an unreadable reference is
    // still a build failure. LF separates files in the original corpus and
    // breaks Unicode casing context (including Greek final sigma).
    if (found.size !== wanted.size + (found.has("") ? 1 : 0)) {
      if (!first) consume("\n");
      if (found.size !== wanted.size + (found.has("") ? 1 : 0)) consume(text.toLowerCase());
    }
    first = false;
  }
  return found;
}
