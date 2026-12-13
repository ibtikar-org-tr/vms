export function csvCell(value: string | number | null | undefined) {
  let text = value === null || value === undefined ? '' : String(value)
  // Spreadsheet exports are for display, not round-trip imports. Quoting alone
  // does not stop spreadsheet applications from interpreting user text as formulas.
  if (typeof value === 'string' && /^[\s\uFEFF]*[=+\-@\t\r\n]/u.test(text)) text = `'${text}`
  return `"${text.replace(/"/g, '""')}"`
}

export function toCsv(
  headers: string[],
  rows: Array<Array<string | number | null | undefined>>,
) {
  const lines = [
    headers.map((header) => csvCell(header)).join(','),
    ...rows.map((row) => row.map((cell) => csvCell(cell)).join(',')),
  ]
  return `\uFEFF${lines.join('\r\n')}\r\n`
}

export function asciiDownloadFilename(name: string, extension: string) {
  const stem = name
    .trim()
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, '-')
    .slice(0, 80)
  return `${stem || 'download'}.${extension}`
}
