/** All monetary amounts are integer centavos to avoid floating-point rounding bugs. */
export function formatMoney(centavos: number): string {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(
    centavos / 100,
  );
}

/** Formats a numeric BRL amount (reais, not centavos) as currency. */
export function formatBrl(reais: number): string {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(reais);
}

/** Parses localized decimal inputs (liters, km, odometer, or BRL reais). */
export function parseDecimalInput(
  raw: string,
  options?: { allowZero?: boolean; maxDecimals?: number },
): number | null {
  const allowZero = options?.allowZero ?? false;
  const maxDecimals = options?.maxDecimals ?? 3;
  const trimmed = raw.replace(/R\$/gi, "").replace(/\s+/g, "").trim();
  if (!trimmed) return null;

  let normalized = trimmed;
  if (trimmed.includes(",") && trimmed.includes(".")) {
    normalized =
      trimmed.lastIndexOf(",") > trimmed.lastIndexOf(".")
        ? trimmed.replace(/\./g, "").replace(",", ".")
        : trimmed.replace(/,/g, "");
  } else if (trimmed.includes(",")) {
    normalized = trimmed.replace(",", ".");
  }

  const pattern = new RegExp(`^-?\\d+(\\.\\d{1,${maxDecimals}})?$`);
  if (!pattern.test(normalized)) return null;
  const value = Number.parseFloat(normalized);
  if (!Number.isFinite(value)) return null;
  if (allowZero ? value < 0 : value <= 0) return null;
  return value;
}

/**
 * Parses a localized money string (e.g. "1.250,50", "50,5", "1000.50", "250")
 * into integer centavos. Returns null when empty, malformed, or out of range.
 */
export function parseMoneyInput(raw: string, options?: { allowZero?: boolean }): number | null {
  const allowZero = options?.allowZero ?? false;
  const trimmed = raw.replace(/R\$/gi, "").replace(/\s+/g, "").trim();
  if (!trimmed) return null;

  const hasComma = trimmed.includes(",");
  const hasDot = trimmed.includes(".");
  let normalized = trimmed;

  if (hasComma && hasDot) {
    // Whichever separator appears last is the decimal mark.
    if (trimmed.lastIndexOf(",") > trimmed.lastIndexOf(".")) {
      normalized = trimmed.replace(/\./g, "").replace(",", ".");
    } else {
      normalized = trimmed.replace(/,/g, "");
    }
  } else if (hasComma) {
    normalized = trimmed.replace(",", ".");
  } else if (hasDot) {
    // Treat "1.000" or "12.500.000" as thousands separators; treat "1000.50" as decimal.
    const parts = trimmed.split(".");
    if (parts.length > 2 || (parts.length === 2 && parts[1]!.length === 3 && parts[0]!.length <= 3)) {
      normalized = trimmed.replace(/\./g, "");
    }
  }

  if (!/^-?\d+(\.\d{1,2})?$/.test(normalized)) return null;
  const value = Number.parseFloat(normalized);
  if (!Number.isFinite(value)) return null;
  const centavos = Math.round(value * 100);
  if (allowZero ? centavos < 0 : centavos <= 0) return null;
  return centavos;
}

export function pageHead(title: string, description: string) {
  return {
    meta: [
      { title: `${title} | Meu Capital` },
      { name: "description", content: description },
      { property: "og:title", content: `${title} | Meu Capital` },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  };
}
