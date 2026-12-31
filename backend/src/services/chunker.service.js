'use strict';

const path = require('node:path');
const { countTokens } = require('../utils/tokens');
const { detectLanguage } = require('../utils/files');
const logger = require('../config/logger');

const TARGET = 500;
const MAX = 800;
const OVERLAP = 80;
const MIN = 40;
const MAX_IMPORT_TOKENS = 100;

const CONTAINERS = new Set(['class_declaration', 'class_definition', 'internal_module', 'module']);
const WRAPPERS = new Set([
  'export_statement',
  'decorated_definition',
  'lexical_declaration',
  'variable_declaration',
]);
const IMPORTS = new Set(['import_statement', 'import_from_statement', 'future_import_statement']);

let parserReady;
const languages = new Map();

async function getParser(language) {
  if (!parserReady) {
    // init() overwrites this module's exports, so hold on to the first require.
    const ParserClass = require('web-tree-sitter');
    parserReady = ParserClass.init().then(() => ParserClass);
  }
  const Parser = await parserReady;
  if (!languages.has(language)) {
    const dir = path.dirname(require.resolve('tree-sitter-wasms/package.json'));
    // Cache the promise so concurrent files share one load.
    languages.set(
      language,
      Parser.Language.load(path.join(dir, 'out', `tree-sitter-${language}.wasm`)),
    );
  }
  const parser = new Parser();
  parser.setLanguage(await languages.get(language));
  return parser;
}

// Look through `export`, decorators and `const x =` to the declaration itself.
function unwrap(node) {
  let cur = node;
  while (WRAPPERS.has(cur.type)) {
    const inner =
      cur.childForFieldName('declaration') ||
      cur.childForFieldName('definition') ||
      cur.namedChildren.find((c) => c.type === 'variable_declarator');
    if (!inner) break;
    cur = inner;
  }
  return cur;
}

function symbolOf(node) {
  const n = unwrap(node);
  const name = n.childForFieldName('name')?.text;
  if (!name) return null;
  if (n.type.startsWith('class')) return `class:${name}`;
  if (n.type.startsWith('function') || n.type.startsWith('generator')) return `function:${name}`;
  if (n.type === 'method_definition') return `method:${name}`;
  if (n.type === 'interface_declaration') return `interface:${name}`;
  if (n.type === 'variable_declarator') {
    const value = n.childForFieldName('value')?.type;
    return value === 'arrow_function' || value === 'function_expression' || value === 'function'
      ? `function:${name}`
      : null;
  }
  return null;
}

// Split oversized ranges on line boundaries with overlap. Lines are 0-based.
function windowRange(lines, start, end, symbols = []) {
  const out = [];
  const cost = (i) => countTokens(`${lines[i]}\n`);
  let from = start;
  while (from <= end) {
    let to = from;
    let used = cost(from);
    while (to < end && used + cost(to + 1) <= TARGET) {
      to += 1;
      used += cost(to);
    }
    out.push({ start: from, end: to, symbols, windowed: true });
    if (to >= end) break;
    let next = to + 1;
    let overlap = 0;
    while (next - 1 > from && overlap + cost(next - 1) <= OVERLAP) {
      next -= 1;
      overlap += cost(next);
    }
    from = next;
  }
  return out;
}

// Turn sibling nodes into contiguous line ranges covering [start, end].
function segment(lines, nodes, start, end) {
  const out = [];
  let from = start;
  nodes.forEach((node, i) => {
    const to = i === nodes.length - 1 ? end : Math.min(node.endPosition.row, end);
    const symbol = symbolOf(node);
    if (to < from) {
      // Shares a line with the previous sibling.
      if (symbol && out.length) out[out.length - 1].symbols.push(symbol);
      return;
    }
    const symbols = symbol ? [symbol] : [];
    if (countTokens(lines.slice(from, to + 1).join('\n')) <= MAX) {
      out.push({ start: from, end: to, symbols });
    } else {
      const decl = unwrap(node);
      const body = CONTAINERS.has(decl.type) ? decl.childForFieldName('body') : null;
      if (body && body.namedChildren.length > 1) {
        const parts = segment(lines, body.namedChildren, from, to);
        parts.forEach((p) => p.symbols.unshift(...symbols));
        out.push(...parts);
      } else {
        out.push(...windowRange(lines, from, to, symbols));
      }
    }
    from = to + 1;
  });
  return out;
}

function mergeSmall(lines, segments) {
  const out = [];
  for (const seg of segments) {
    const prev = out[out.length - 1];
    if (
      prev &&
      !prev.windowed &&
      !seg.windowed &&
      countTokens(lines.slice(prev.start, seg.end + 1).join('\n')) <= TARGET
    ) {
      prev.end = seg.end;
      prev.symbols = [...new Set([...prev.symbols, ...seg.symbols])];
    } else {
      out.push({ ...seg, symbols: [...seg.symbols] });
    }
  }
  return out;
}

async function astSegments(content, lines, language) {
  const parser = await getParser(language);
  let tree;
  try {
    tree = parser.parse(content);
    const nodes = tree.rootNode.namedChildren;
    if (nodes.length === 0) return null;
    const imports = nodes
      .filter((n) => IMPORTS.has(n.type))
      .map((n) => n.text)
      .join('\n');
    return {
      imports: countTokens(imports) <= MAX_IMPORT_TOKENS ? imports : '',
      segments: mergeSmall(lines, segment(lines, nodes, 0, lines.length - 1)),
    };
  } finally {
    tree?.delete();
    parser.delete();
  }
}

/**
 * Split a source file into retrieval chunks.
 * `text` is the exact source for startLine..endLine; `embedText` adds the path
 * and imports so an isolated chunk still carries its context.
 */
async function chunkCode({ path: filePath, content }) {
  const lines = content.split('\n');
  const language = detectLanguage(filePath);
  let parsed = null;
  if (language) {
    try {
      parsed = await astSegments(content, lines, language);
    } catch (err) {
      logger.warn({ err, path: filePath }, 'AST parse failed — using line windows');
    }
  }
  const segments = parsed ? parsed.segments : windowRange(lines, 0, lines.length - 1);
  const imports = parsed?.imports || '';

  const chunks = [];
  for (const seg of segments) {
    const text = lines.slice(seg.start, seg.end + 1).join('\n');
    const tokenCount = countTokens(text);
    if (tokenCount < MIN) continue;
    const header = seg.start > 0 && imports ? `// ${filePath}\n${imports}` : `// ${filePath}`;
    chunks.push({
      path: filePath,
      language: language || 'text',
      startLine: seg.start + 1,
      endLine: seg.end + 1,
      symbolKinds: seg.symbols,
      tokenCount,
      text,
      embedText: `${header}\n${text}`,
    });
  }
  return chunks;
}

module.exports = { chunkCode, MAX_CHUNK_TOKENS: MAX };
