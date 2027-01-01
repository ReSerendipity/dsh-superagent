/** Text sanitization and formatting helpers for plain-text previews and HTML-free Markdown in views. */
const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", nbsp: ' ' }
/** Removes HTML comments (`<!-- ... -->`) in one left-to-right pass. */
const stripComments = (text: string): string => {
  let out = ''
  for (let i = 0; i < text.length;) {
    if (text.startsWith('<!--', i)) {
      const end = text.indexOf('-->', i + 4)
      if (end !== -1) { i = end + 3; continue }
    }
    out += text.charAt(i)
    i += 1
  }
  return out
}
/** Removes HTML tags (`<tag ...>` and `</tag>`) in one left-to-right pass. */
const stripTags = (text: string): string => {
  let out = ''
  for (let i = 0; i < text.length;) {
    if (text.charAt(i) === '<') {
      let name = i + 1
      if (text.charAt(name) === '/') name += 1
      if (/[a-zA-Z]/.test(text.charAt(name))) {
        const end = text.indexOf('>', name + 1)
        if (end !== -1) { i = end + 1; continue }
      }
    }
    out += text.charAt(i)
    i += 1
  }
  return out
}
/** Strips HTML comments and tags and decodes basic entities until the text stops changing, so nested or entity-encoded constructs are caught too. */
const withoutHtml = (text: string): string => {
  let result = text
  for (;;) {
    const stripped = stripTags(stripComments(result))
    const decoded = stripped.replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_match, name: string) => ENTITIES[name]!)
    if (decoded === result) return decoded
    result = decoded
  }
}
export function plain(text: string, lines = false): string {
  const result = withoutHtml(text)
    .replace(/!\[[^\]]*\]\([^)]*\)|\[Image: [^\]]*\]/g, '[image]')
    .replace(/\[([^\]]+)\]\((?:[^)]*)\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '').replace(/^\s*[-*]\s+/gm, lines ? '• ' : '').replace(/(\*\*|__|`)/g, '')
  return lines ? result.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim() : result.replace(/\s+/g, ' ').trim()
}
export const markdown = (text: string): string => withoutHtml(text).replace(/!\[[^\]]*\]\([^)]*\)|\[Image: [^\]]*\]/g, '[image]').trim()
const scalar = (value: unknown): value is string | number | boolean | null => value === null || typeof value !== 'object'
function inline(value: unknown): string {
  if (scalar(value)) return value === null ? '' : String(value)
  return (Array.isArray(value) ? value : Object.values(value as object)).map(inline).filter(Boolean).join(Array.isArray(value) ? ', ' : ' · ')
}
function jsonLines(value: unknown): string[] {
  if (Array.isArray(value) && !value.every(scalar)) return value.map(item => `- ${inline(item)}`)
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return Object.entries(value).flatMap(([name, item]) => scalar(item) || (Array.isArray(item) && item.every(scalar)) ? [`${name}: ${inline(item)}`]
      : [`${name}:`, ...jsonLines(item)])
  }
  return [inline(value)]
}
/** Formats JSON payloads (or `label: <JSON>` notices) as key-value lines; returns non-JSON text unchanged. */
export function readable(text: string): string {
  const match = /^(?:([^\n{[]{1,200}): )?(\{[\s\S]*\}|\[[\s\S]*\])$/.exec(text.trim())
  if (!match) return text
  try { return [...match[1] ? [match[1]] : [], ...jsonLines(JSON.parse(match[2]!))].join('\n') }
  catch (error) { void error /* Text that only looks like JSON is shown as written. */; return text }
}
export function preview(text: string, length = 160): string { return plain(readable(text)).slice(0, length) }
export const attribute = (value: unknown): string | undefined => typeof value === 'string' && value ? value : undefined
