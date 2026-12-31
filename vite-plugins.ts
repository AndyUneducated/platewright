/** Build-time plumbing: bundled font files, template thumbnails and the template index. */

import { createReadStream, existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { tsImport } from "tsx/esm/api";
import type { Plugin } from "vite";
import { FONTS, fileStyle } from "./src/fonts/registry.ts";

const ROOT = import.meta.dirname;
const FONTSOURCE = path.join(ROOT, "node_modules/@fontsource");

/** Every file under /fonts/: "<package>/unicode.json", the woff subsets in use, and licences. */
function fontFiles(): Map<string, string> {
  const files = new Map<string, string>();
  for (const info of Object.values(FONTS)) {
    const pkg = info.package;
    const dir = path.join(FONTSOURCE, pkg);
    files.set(`${pkg}/unicode.json`, path.join(dir, "unicode.json"));
    files.set(`${pkg}/LICENSE.txt`, path.join(dir, "LICENSE"));
    for (const f of readdirSync(path.join(dir, "files"))) {
      if (f.endsWith(`-${fileStyle(info)}.woff`)) files.set(`${pkg}/${f}`, path.join(dir, "files", f));
    }
  }
  return files;
}

/** Serves fonts in development and copies them to dist/fonts when building, with the licence of the flags. */
export function fonts(): Plugin {
  let base = "/";
  return {
    name: "platewright-fonts",
    configResolved(config) {
      base = config.base;
    },
    configureServer(server) {
      const files = fontFiles();
      server.middlewares.use((req, res, next) => {
        const url = (req.url ?? "").split("?")[0] as string;
        const file = url.startsWith(`${base}fonts/`) ? files.get(url.slice(`${base}fonts/`.length)) : undefined;
        if (!file) return next();
        res.setHeader("Content-Type", file.endsWith(".json") ? "application/json" : "application/octet-stream");
        createReadStream(file).pipe(res);
      });
    },
    generateBundle() {
      for (const [name, file] of fontFiles()) this.emitFile({ type: "asset", fileName: `fonts/${name}`, source: readFileSync(file) });
      this.emitFile({ type: "asset", fileName: "flags/LICENSE.txt", source: readFileSync(path.join(ROOT, "src/assets/flags/LICENSE")) });
    },
  };
}

/**
 * Draws the thumbnail of every built-in template once, at build time, as thumbs/<id>.svg. In the
 * page a thumbnail would need the template's file, its fonts and the text engine first.
 */
export function templateThumbs(): Plugin {
  // The renderer has imports without extensions, so it is loaded like the scripts are, and only when needed.
  const load = (): Promise<typeof import("./scripts/lib/thumbs.ts")> => tsImport("./scripts/lib/thumbs.ts", import.meta.url);
  let base = "/";
  return {
    name: "platewright-template-thumbs",
    configResolved(config) {
      base = config.base;
    },
    configureServer(server) {
      const cache = load().then(({ ThumbCache }) => new ThumbCache());
      server.middlewares.use((req, res, next) => {
        const url = (req.url ?? "").split("?")[0] as string;
        const id = url.startsWith(`${base}thumbs/`) ? /^([a-z0-9-]+)\.svg$/.exec(url.slice(`${base}thumbs/`.length))?.[1] : undefined;
        if (!id) return next();
        cache
          .then((c) => c.get(id))
          .catch((e: Error) => server.config.logger.warn(`no thumbnail for ${id}: ${e.message}`))
          .then((svg) => {
            res.statusCode = svg ? 200 : 404;
            res.setHeader("Content-Type", "image/svg+xml");
            res.setHeader("Cache-Control", "no-cache");
            res.end(svg ?? "");
          }, next);
      });
    },
    async generateBundle() {
      const { readTemplateFiles, renderThumbs } = await load();
      const thumbs = await renderThumbs(readTemplateFiles(), (message) => this.warn(message));
      if (thumbs.size === 0) this.error("no template thumbnail could be drawn");
      for (const [id, source] of thumbs) this.emitFile({ type: "asset", fileName: `thumbs/${id}.svg`, source });
    },
  };
}

/** In bytes. The entry had 595 kB when this was written, and 3.58 MB while the index was in it. */
const ENTRY_LIMIT = 700_000;

/**
 * Fails the build when the first script becomes too large, or contains something that grows with the
 * number of templates. Every visitor waits for it, whatever they came for.
 */
export function entryLimit(): Plugin {
  return {
    name: "platewright-entry-limit",
    apply: "build",
    generateBundle(_, bundle) {
      for (const chunk of Object.values(bundle)) {
        if (chunk.type !== "chunk" || !chunk.isEntry) continue;
        const parts = [chunk, ...chunk.imports.flatMap((name) => (bundle[name]?.type === "chunk" ? [bundle[name]] : []))];
        const library = parts.flatMap((c) => c.moduleIds).filter((id) => id.includes(INDEX_ID) || id.endsWith("/src/templates/files.ts"));
        if (library.length > 0) this.error(`the first download contains the index of all templates; import it only through loadLibrary (${library.join(", ")})`);
        const size = Buffer.byteLength(chunk.code);
        if (size > ENTRY_LIMIT) this.error(`${chunk.fileName} has ${size} bytes, more than the ${ENTRY_LIMIT} allowed for the first script`);
      }
    },
  };
}

const INDEX_ID = "virtual:template-index";

/**
 * Collects what the lists need to know of every template into one module, which is loaded after the
 * start (src/templates/files.ts). The rest is loaded one template at a time.
 *
 * The module is a call of JSON.parse and not an object literal: engines read JSON several times
 * faster than script, which matters at this size.
 */
export function templateIndex(): Plugin {
  const dir = path.join(ROOT, "templates");
  const planFile = path.join(dir, "_coverage/plan.json");
  const isTemplate = (file: string) => file.startsWith(dir) && file.endsWith(".json");
  // The renderer has imports without extensions, so it is loaded like the scripts are.
  const renderer = (): Promise<typeof import("./src/render/render.ts")> => tsImport("./src/render/render.ts", import.meta.url);
  const collect = async () => {
    const { isPlateOpaque } = await renderer();
    const entries: unknown[] = [];
    for (const continent of readdirSync(dir).sort()) {
      if (continent.startsWith("_") || !statSync(path.join(dir, continent)).isDirectory()) continue;
      for (const country of readdirSync(path.join(dir, continent)).sort()) {
        const folder = path.join(dir, continent, country);
        if (!statSync(folder).isDirectory()) continue;
        for (const file of readdirSync(folder).filter((f) => f.endsWith(".json")).sort()) {
          const { design, format: _f, version: _v, sources: _s, notes: _n, serial: _r, verified: _d, ...meta } = JSON.parse(readFileSync(path.join(folder, file), "utf8"));
          entries.push({ ...meta, continent, path: `${continent}/${country}/${file}`, plate: design.plate, ...(isPlateOpaque(design) ? {} : { clear: true }) });
        }
      }
    }
    return entries;
  };
  return {
    name: "platewright-template-index",
    resolveId: (id) => (id === INDEX_ID ? `\0${INDEX_ID}` : undefined),
    async load(id) {
      if (id !== `\0${INDEX_ID}`) return undefined;
      const plan = JSON.parse(readFileSync(planFile, "utf8"));
      const subdivisions: Record<string, unknown> = {};
      for (const c of plan.countries) for (const s of c.subdivisions ?? []) subdivisions[s.code] = s.names;
      const data = JSON.stringify({ templateIndex: await collect(), subdivisionNames: subdivisions });
      return `export const { templateIndex, subdivisionNames } = JSON.parse(${JSON.stringify(data)});`;
    },
    configureServer(server) {
      if (existsSync(dir)) server.watcher.add(dir);
      const refresh = (file: string) => {
        if (!isTemplate(file)) return;
        const mod = server.moduleGraph.getModuleById(`\0${INDEX_ID}`);
        if (mod) server.moduleGraph.invalidateModule(mod);
        server.ws.send({ type: "full-reload" });
      };
      for (const event of ["add", "change", "unlink"] as const) server.watcher.on(event, refresh);
    },
  };
}
