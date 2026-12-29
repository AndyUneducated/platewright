import type { Design, Layer, Template } from "../../src/model/types";

export const NOW = "2026-01-02T03:04:05.000Z";

/** A small design that uses every layer type. */
export function sampleDesign(): Design {
  const layers: Layer[] = [
    { id: "base", role: "base", type: "rect", visible: true, x: 0, y: 0, width: 200, height: 100, fill: "#1849A9" },
    { id: "border", role: "border", type: "rect", visible: true, x: 4, y: 4, width: 192, height: 92, radius: 5, stroke: "#FFFFFF", strokeWidth: 2 },
    { id: "serial", role: "serial", type: "text", visible: true, x: 10, y: 20, width: 180, size: 60, text: "AB 12", font: "barlow-condensed", align: "middle", letterSpacing: 2, fit: "squeeze", fill: "#FFFFFF" },
    { id: "bolt", role: "bolt", type: "asset", asset: "bolt", visible: true, x: 5, y: 5, width: 8, height: 8, colors: { face: "#123456" } },
    { id: "dot", type: "ellipse", visible: true, x: 150, y: 70, width: 10, height: 20, rotation: 30, opacity: 0.5, fill: { type: "linear", angle: 90, stops: [{ offset: 0, color: "#FF0000" }, { offset: 1, color: "#00FF0080" }] } },
    { id: "art", type: "svg", visible: true, x: 20, y: 70, width: 20, height: 10, viewBox: [0, 0, 40, 20], markup: '<defs><linearGradient id="g"><stop offset="0" stop-color="#fff"/></linearGradient></defs><rect width="40" height="20" fill="url(#g)"/>' },
    { id: "pic", type: "image", visible: true, x: 60, y: 70, width: 10, height: 10, href: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==" },
  ];
  return {
    format: "platewright-design", version: 2, id: "11111111-1111-4111-8111-111111111111", name: "Sample ]]> & <b>\"name\"</b> 京",
    plate: { width: 200, height: 100, cornerRadius: 8 }, layers, createdAt: NOW, updatedAt: NOW,
  };
}

/** A template with the plate of `sampleDesign`, or another one, and without rules for its text. */
export function sampleTemplate(design = sampleDesign(), serial: Partial<Template["serial"]> = {}): Template {
  return {
    format: "platewright-template", version: 1, id: "xb-sample", names: { en: "Sample", zh: "样板" }, country: "XB", category: "other", fidelity: "fictional",
    serial: { pattern: "", sample: "AB 12", hint: { en: "Anything goes", zh: "随意填写" }, ...serial }, sources: [], design: { plate: design.plate, layers: design.layers },
  };
}
