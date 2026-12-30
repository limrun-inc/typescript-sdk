/** Saves something that the app made as a file, where the browser puts downloads. */
export function saveFile(name, type, data) {
  const link = document.createElement('a')
  link.download = name
  link.href = URL.createObjectURL(new Blob([data], { type }))
  link.click()
  // The browser reads it after the click.
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
  return { status: 200, head: '', data: new Uint8Array() }
}
