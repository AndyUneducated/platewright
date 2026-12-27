/**
 * Restricted inline SVG. Markup is parsed by the small parser below and written out again
 * from an allow-list, so nothing that is not listed here can reach the page or a file.
 * It has no DOM dependency: the browser, the tests and the command line share it.
 */

export interface SvgNode {
  name: string;
  attrs: Record<string, string>;
  children: SvgNode[];
}

export interface SanitizeResult {
  nodes: SvgNode[];
  /** What was removed, in plain words. Empty when the markup was already clean. */
  removed: string[];
}

const ELEMENTS = new Set([
  "g", "path", "rect", "circle", "ellipse", "line", "polyline", "polygon",
  "defs", "linearGradient", "radialGradient", "stop", "clipPath", "use",
]);

/** Presentation properties, allowed as attributes and inside `style` (which is turned into attributes). */
const PRESENTATION = new Set([
  "fill", "fill-opacity", "fill-rule", "stroke", "stroke-width", "stroke-opacity", "stroke-linecap",
  "stroke-linejoin", "stroke-miterlimit", "stroke-dasharray", "stroke-dashoffset", "opacity", "color",
  "clip-path", "clip-rule", "stop-color", "stop-opacity", "display", "visibility",
]);

const ATTRIBUTES = new Set([
  ...PRESENTATION,
  "id", "transform", "d", "points", "x", "y", "x1", "y1", "x2", "y2", "cx", "cy", "r", "rx", "ry",
  "width", "height", "fx", "fy", "offset", "gradientUnits", "gradientTransform", "spreadMethod",
  "clipPathUnits",
]);

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

function decode(value: string): string {
  return value.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (all, body: string) => {
    if (body[0] !== "#") return ENTITIES[body] ?? all;
    const code = body[1]?.toLowerCase() === "x" ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
    return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : "";
  });
}

export function escapeXml(value: string): string {
  return value
    // Characters that XML 1.0 forbids would make the file unreadable.
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const LOCAL_URL = /^url\(\s*(['"]?)#([\w.-]+)\1\s*\)$/;
const LOCAL_REF = /^#([\w.-]+)$/;

/** Returns the safe form of an attribute value, or null when it must be dropped. */
function cleanValue(name: string, value: string): string | null {
  const v = value.trim();
  if (name === "id") return /^[\w.-]+$/.test(v) ? v : null;
  const url = LOCAL_URL.exec(v);
  if (url) return `url(#${url[2]})`;
  if (/url\s*\(|javascript:|expression\s*\(|[<>{}\\]|\/\*/i.test(v)) return null;
  return v;
}

function readAttributes(source: string, element: string, removed: string[]): Record<string, string> {
  const attrs: Record<string, string> = {};
  const set = (name: string, raw: string) => {
    const value = cleanValue(name, raw);
    if (value === null) removed.push(`unsafe value in ${name} on <${element}>`);
    else attrs[name] = value;
  };
  const styles: [string, string][] = [];
  for (const m of source.matchAll(/([^\s=/"'<>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
    const name = m[1] as string;
    const value = decode(m[2] ?? m[3] ?? "");
    if (name === "href" || name === "xlink:href") {
      if (LOCAL_REF.test(value.trim())) attrs.href = value.trim();
      else removed.push(`external reference on <${element}>`);
    } else if (name === "style") {
      for (const part of value.split(";")) {
        const colon = part.indexOf(":");
        if (colon > 0) styles.push([part.slice(0, colon).trim().toLowerCase(), part.slice(colon + 1)]);
      }
    } else if (ATTRIBUTES.has(name)) set(name, value);
    else if (/^on/i.test(name)) removed.push(`event attribute ${name}`);
    else if (!/^(xmlns|data-|aria-|class$|role$|inkscape:|sodipodi:|xml:)/.test(name)) removed.push(`attribute ${name} on <${element}>`);
  }
  for (const [name, value] of styles) {
    if (PRESENTATION.has(name)) set(name, value.replace(/!important/i, ""));
    else removed.push(`style property ${name}`);
  }
  return attrs;
}

/** Index just past the ">" that closes a tag, ignoring ">" inside quotes. -1 when unterminated. */
function tagEnd(source: string, from: number): number {
  let quote = "";
  for (let i = from; i < source.length; i++) {
    const c = source[i] as string;
    if (quote) {
      if (c === quote) quote = "";
    } else if (c === '"' || c === "'") quote = c;
    else if (c === ">") return i + 1;
  }
  return -1;
}

export function sanitizeSvg(markup: string): SanitizeResult {
  const removed: string[] = [];
  const root: SvgNode = { name: "", attrs: {}, children: [] };
  // `kept: false` marks a removed element; its whole subtree is dropped with it.
  const stack: { node: SvgNode; tag: string; kept: boolean }[] = [{ node: root, tag: "", kept: true }];
  let i = 0;
  while (i < markup.length) {
    const lt = markup.indexOf("<", i);
    if (lt < 0) break;
    const skipTo = (end: string) => {
      const at = markup.indexOf(end, lt);
      i = at < 0 ? markup.length : at + end.length;
    };
    if (markup.startsWith("<!--", lt)) { skipTo("-->"); continue; }
    if (markup.startsWith("<![CDATA[", lt)) { skipTo("]]>"); continue; }
    if (markup[lt + 1] === "?" || markup[lt + 1] === "!") { skipTo(">"); continue; }
    const end = tagEnd(markup, lt + 1);
    if (end < 0) {
      removed.push("unterminated tag");
      break;
    }
    i = end;
    const closing = /^<\/\s*([^\s>]+)/.exec(markup.slice(lt, end));
    if (closing) {
      const at = stack.findLastIndex((s) => s.tag === closing[1]);
      if (at > 0) stack.length = at;
      continue;
    }
    const open = /^<\s*([^\s/>]+)/.exec(markup.slice(lt, end));
    if (!open) continue;
    const tag = open[1] as string;
    const body = markup.slice(lt + open[0].length, end - 1);
    const parent = stack.at(-1) as (typeof stack)[number];
    const allowed = ELEMENTS.has(tag);
    const kept = parent.kept && allowed;
    if (parent.kept && !allowed) removed.push(`element <${tag}>`);
    const node: SvgNode = { name: tag, attrs: kept ? readAttributes(body, tag, removed) : {}, children: [] };
    if (kept) parent.node.children.push(node);
    if (!body.trimEnd().endsWith("/")) stack.push({ node, tag, kept });
  }
  dropNestedUses(root, removed);
  return { nodes: root.children, removed };
}

/** A <use> may not point at something that contains another <use>: that would allow exponential growth. */
function dropNestedUses(root: SvgNode, removed: string[]) {
  const withUse = new Set<string>();
  const scan = (node: SvgNode): boolean => {
    const has = node.children.map(scan).some(Boolean) || node.name === "use";
    if (has && node.attrs.id) withUse.add(node.attrs.id);
    return has;
  };
  scan(root);
  const prune = (node: SvgNode) => {
    node.children = node.children.filter((c) => {
      const bad = c.name === "use" && (!c.attrs.href || withUse.has(c.attrs.href.slice(1)));
      if (bad) removed.push("nested or empty <use>");
      return !bad;
    });
    node.children.forEach(prune);
  };
  prune(root);
}

/** Writes nodes as SVG 1.1. Ids get a prefix so several drawings can share one document. */
export function serializeSvg(nodes: SvgNode[], idPrefix = ""): string {
  return nodes
    .map((node) => {
      const attrs = Object.entries(node.attrs)
        .map(([name, value]) => {
          if (name === "id") return ` id="${escapeXml(idPrefix + value)}"`;
          if (name === "href") return ` xlink:href="#${escapeXml(idPrefix + value.slice(1))}"`;
          return ` ${name}="${escapeXml(value.replace(/^url\(#/, `url(#${idPrefix}`))}"`;
        })
        .join("");
      return node.children.length > 0
        ? `<${node.name}${attrs}>${serializeSvg(node.children, idPrefix)}</${node.name}>`
        : `<${node.name}${attrs}/>`;
    })
    .join("");
}

/** Cleans markup and returns it as text. */
export function cleanMarkup(markup: string): string {
  return serializeSvg(sanitizeSvg(markup).nodes);
}

/** Splits a standalone SVG document into a viewBox and its inner markup. Null when it is not an SVG. */
export function splitSvgDocument(source: string): { viewBox: [number, number, number, number]; markup: string; attrs: string } | null {
  const start = source.search(/<svg[\s>]/);
  if (start < 0) return null;
  const end = tagEnd(source, start + 1);
  const close = source.lastIndexOf("</svg>");
  if (end < 0 || close < end) return null;
  const attrs = source.slice(start + 4, end - 1);
  const attr = (name: string) => new RegExp(`(?:^|\\s)${name}\\s*=\\s*["']([^"']*)["']`).exec(attrs)?.[1];
  const box = attr("viewBox")?.trim().split(/[\s,]+/).map(Number);
  const size = [0, 0, parseFloat(attr("width") ?? ""), parseFloat(attr("height") ?? "")];
  const viewBox = box?.length === 4 ? box : size;
  if (viewBox.some((n) => !Number.isFinite(n)) || !((viewBox[2] as number) > 0) || !((viewBox[3] as number) > 0)) return null;
  return { viewBox: viewBox as [number, number, number, number], markup: source.slice(end, close), attrs };
}
