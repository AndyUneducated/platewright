/** Vector PDF, one page exactly the size of the plate. Browser only; loaded on demand. */

import { jsPDF } from "jspdf";
import { svg2pdf } from "svg2pdf.js";

export async function svgToPdf(svg: string, widthMm: number, heightMm: number, title: string): Promise<ArrayBuffer> {
  const pdf = new jsPDF({
    unit: "mm",
    format: [widthMm, heightMm],
    // jsPDF swaps the sides unless the orientation agrees with them.
    orientation: widthMm >= heightMm ? "landscape" : "portrait",
    compress: true,
  });
  pdf.setProperties({ title, creator: "Platewright" });
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;left:-10000px;top:0;width:1000px;visibility:hidden";
  host.innerHTML = svg;
  document.body.append(host);
  try {
    await svg2pdf(host.firstElementChild as Element, pdf, { x: 0, y: 0, width: widthMm, height: heightMm });
  } finally {
    host.remove();
  }
  return pdf.output("arraybuffer");
}
