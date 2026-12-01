import { GrowthError, normalizeDomain, normalizeEmail, normalizePhone } from "./model";

export const csvFields = ["company", "contact", "website", "email", "phone", "industry", "city",
  "state", "country", "company_size", "source_url", "research_notes", "designation", "department",
  "linkedin_url", "preferred_channel"] as const;

export function parseCsv(source: string) {
  const text = source.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const rows: string[][] = [];
  let row: string[] = [], value = "";
  let state: "start" | "value" | "quoted" | "closed" = "start";
  function endField() {
    row.push(value);
    value = "";
    state = "start";
  }
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (state === "quoted") {
      if (char !== '"') value += char;
      else if (text[index + 1] === '"') {
        value += '"';
        index++;
      } else state = "closed";
    } else if (char === "," || char === "\n") {
      endField();
      if (char === "\n") {
        if (row.some(cell => cell.trim())) rows.push(row);
        row = [];
      }
    } else if (char === '"' && state === "start") state = "quoted";
    else {
      if (char === '"' || state === "closed") throw new GrowthError("Invalid CSV quoting.");
      state = "value";
      value += char;
    }
  }
  if (state === "quoted") throw new GrowthError("Unclosed quote in CSV.");
  endField();
  if (row.some(cell => cell.trim())) rows.push(row);
  if (rows.length < 2 || rows.length > 501) throw new GrowthError("Upload a header and 1–500 records.");
  if (rows[0].length > 80 || rows[0].some(cell => cell.length > 200)) {
    throw new GrowthError("Use at most 80 columns with short header labels.");
  }
  return { headers: rows[0], rows: rows.slice(1) };
}

export function duplicateKeys(input: { website: string; email: string; phone: string }) {
  return {
    domain: normalizeDomain(input.website),
    email: normalizeEmail(input.email),
    phone: normalizePhone(input.phone),
  };
}

export function csvText(rows: (string | null)[][]) {
  return rows.map(row => row.map(cell => {
    const value = cell ?? "";
    const safe = /^[\s]*[=+@-]|^[\t\r\n]/.test(value) ? `'${value}` : value;
    return `"${safe.replace(/"/g, '""')}"`;
  }).join(",")).join("\r\n") + "\r\n";
}
