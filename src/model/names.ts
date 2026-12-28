/** Names of layers in the interface. */

const HAN = /\p{Script=Han}/u;

/** Templates may name a layer in both languages: "Province / 省份". Any other name stays as it is. */
export function localName(name: string, language: "en" | "zh"): string {
  const parts = name.split(" / ");
  const [first, second] = parts;
  if (parts.length !== 2 || !first || !second || HAN.test(first) === HAN.test(second)) return name;
  return HAN.test(first) === (language === "zh") ? first : second;
}

/** A name inside a message. A long one would fill the screen of a phone. */
export const shorten = (name: string) => {
  const chars = [...name];
  return chars.length > 40 ? `${chars.slice(0, 39).join("").trimEnd()}…` : name;
};

/** Tells equal labels apart by a number: "Second text 1", "Second text 2". */
export function numbered(labels: readonly string[]): string[] {
  const seen = new Map<string, number>();
  return labels.map((label) => {
    if (labels.indexOf(label) === labels.lastIndexOf(label)) return label;
    const n = (seen.get(label) ?? 0) + 1;
    seen.set(label, n);
    return `${label} ${n}`;
  });
}
