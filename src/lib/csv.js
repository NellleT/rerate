/**
 * RFC 4180 CSV parser: quoted fields, "" escapes, commas and newlines inside
 * quotes, CRLF or LF line endings, optional UTF-8 BOM.
 * @returns {string[][]}
 */
export function parseCsv(text) {
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);

  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;

  for (let i = 0; i < text.length; i++) {
    const c = text[i];

    if (quoted) {
      if (c !== '"') field += c;
      else if (text[i + 1] === '"') { field += '"'; i++; }
      else quoted = false;
      continue;
    }

    if (c === '"' && field === '') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
    else if (c !== '\r') field += c;
  }

  if (field !== '' || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.length > 1 || r[0] !== '');
}

/**
 * Parses CSV with a header row into records keyed by column name.
 * @returns {{ headers: string[], records: Record<string, string>[] }}
 */
export function parseCsvRecords(text) {
  const [head = [], ...rows] = parseCsv(text);
  const headers = head.map((h) => h.trim());
  const records = rows.map((row) =>
    Object.fromEntries(headers.map((h, i) => [h, (row[i] ?? '').trim()])),
  );
  return { headers, records };
}
