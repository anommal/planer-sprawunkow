// Minimalny parser i zapis CSV zgodny z RFC 4180: przecinek, cudzysłowy, podwojony cudzysłów, nowe linie w polach.

const BOM = '﻿';

export function parseCsv(text: string): string[][] {
  const src = text.startsWith(BOM) ? text.slice(1) : text;
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += ch;
    } else if (ch === '"' && field === '') quoted = true;
    else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += ch;
  }
  if (quoted) throw new Error('CSV: niezamknięty cudzysłów');
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => !(r.length === 1 && r[0] === ''));
}

/** Wiersze jako obiekty według nagłówka. Rzuca błąd, gdy wiersz ma inną liczbę pól niż nagłówek. */
export function parseCsvObjects(text: string): Record<string, string>[] {
  const [header, ...rows] = parseCsv(text);
  if (!header) return [];
  return rows.map((r, i) => {
    if (r.length !== header.length)
      throw new Error(`CSV: wiersz ${i + 2} ma ${r.length} pól, nagłówek ma ${header.length}`);
    return Object.fromEntries(header.map((h, j) => [h, r[j] ?? '']));
  });
}

function escapeField(v: string): string {
  return /[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

/** CSV z BOM, żeby Excel i Numbers poprawnie odczytały polskie znaki. */
export function toCsv(rows: string[][]): string {
  return BOM + rows.map((r) => r.map(escapeField).join(',')).join('\r\n') + '\r\n';
}
