// Lets an app ask for photos. The browser's file picker stands in for the photo library.

/** Photos that were picked, for the app to read by their number. */
const picked = []

/**
 * Opens the picker. It answers with a line for each photo: its number, type and name. No line means that nothing was
 * picked. Browsers open pickers only just after a click or a key.
 */
export function pickPhotos(accept, limit) {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = accept
  input.multiple = limit !== 1
  // Some browsers need the input to be part of the page.
  input.hidden = true
  document.body.append(input)
  return new Promise((resolve) => {
    const finish = () => {
      input.remove()
      const files = [...input.files].slice(0, limit || undefined)
      const lines = files.map((file) => `${picked.push(file) - 1}\t${file.type}\t${file.name.replaceAll(/\s/g, ' ')}`)
      resolve({ status: 200, head: lines.join('\n'), data: new Uint8Array() })
    }
    input.onchange = finish
    input.oncancel = finish
    input.click()
  })
}

export const readPhoto = async (number) => new Uint8Array(await picked[number].arrayBuffer())
