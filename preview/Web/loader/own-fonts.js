// The fonts that the app brought. The runtime chooses among them: see FontMetrics.own there.

/** Name, family, full name, five heights, traits, weight, `font-family` of the page, weight there. */
export const lines = []
const fonts = new Map()

export async function loadOwnFonts() {
  const response = await fetch('fonts.txt')
  if (!response.ok) return
  lines.push(...(await response.text()).split('\n').filter(Boolean))
  for (const line of lines) {
    const parts = line.split('\t')
    fonts.set(parts[0], { family: parts[10], weight: parts[11] })
  }
}

/** How the page finds one of these fonts by its PostScript name. */
export const ownFont = (name) => fonts.get(name)
