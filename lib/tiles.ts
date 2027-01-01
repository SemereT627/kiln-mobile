// Same rules as lib/tiles.ts in kiln-web, where the tests are.

/** How a quantity is typed in. It is always stored in m². */
export type QuantityUnit = "m2" | "pieces" | "boxes";

/** Area of one tile in m² from a size in centimetres such as "60x60", or null
 * when the size does not say (skirting, "Mixed"). */
export function tileArea(size: string | null | undefined): number | null {
  const m = size?.match(/^\s*(\d+(?:\.\d+)?)\s*[x×*]\s*(\d+(?:\.\d+)?)\s*(?:cm)?\s*$/i);
  if (!m) return null;
  const area = (Number(m[1]) * Number(m[2])) / 10_000;
  return area > 0 ? area : null;
}

const round = (n: number) => Math.round(n * 10_000) / 10_000;

export function toSquareMetres(amount: number, unit: QuantityUnit, area: number | null, piecesPerBox: number | null) {
  if (unit === "m2" || !area) return amount;
  return round(amount * area * (unit === "boxes" ? (piecesPerBox ?? 1) : 1));
}

/** Whole tiles that cover `m2`, or null when it already is a whole number of them. */
export function wholeTiles(m2: number, area: number | null) {
  if (!area || m2 <= 0) return null;
  const pieces = Math.ceil(m2 / area - 1e-6);
  const exact = round(pieces * area);
  // Shops round to two decimals, so 1 cm² off is the same amount.
  return Math.abs(exact - m2) < 0.01 ? null : { pieces, m2: exact };
}
