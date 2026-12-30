// Which file of the app's own fonts a text gets. Specs/Text/OwnFonts.md has the rule.
const response = await fetch('fonts.txt')
/** Name, family, full name, five heights, traits, weight, `font-family` of the page, weight there. */
export const lines = (response.ok ? await response.text() : '').split('\n').filter(Boolean)
const fonts = lines.map((line) => {
  const parts = line.split('\t')
  const names = [parts[0], parts[2]].map((name) => name.toLowerCase())
  return {
    names,
    group: parts[1].toLowerCase(),
    isItalic: (parts[8] & 1) === 1,
    weight: +parts[9],
    family: parts[10],
    axis: parts[11],
  }
})
/** The weights from 100 to 900 on the scale that fonts have. */
const scale = [-0.8, -0.6, -0.4, 0, 0.23, 0.3, 0.4, 0.56, 0.62]
const cache = new Map()

/** @param weight 0 keeps the font that was named. */
export function ownFont(name, weight, isItalic) {
  if (fonts.length === 0) return undefined
  const key = `${name}|${weight}|${isItalic}`
  if (!cache.has(key)) cache.set(key, find(name.toLowerCase(), +weight, isItalic))
  return cache.get(key)
}

function find(name, weight, isItalic) {
  const named = fonts.find((font) => font.names.includes(name))
  const group = named?.group ?? name
  const slant = isItalic || named?.isItalic === true
  if (named && weight === 0 && named.isItalic === slant) return named
  const wanted = weight === 0 ? (named?.weight ?? 0) : scale[Math.round(weight / 100) - 1]
  const family = fonts.filter((font) => font.group === group)
  const slanted = family.filter((font) => font.isItalic === slant)
  const far = (font) => Math.abs(font.weight - wanted)
  // Of two that are as close, the heavier one.
  return (slanted.length > 0 ? slanted : family).sort((a, b) => far(a) - far(b) || b.weight - a.weight)[0]
}
