// Speaks for an app with the voices of the browser.

/** Answers once the words are spoken, or stopped. */
export function speak(language, headers, words) {
  const said = new SpeechSynthesisUtterance(words)
  if (language) said.lang = language
  for (const line of headers) {
    const [name, value] = line.split(': ')
    said[name] = +value
  }
  return new Promise((resolve) => {
    said.onend = said.onerror = () => resolve({ status: 200, head: '', data: new Uint8Array() })
    speechSynthesis.speak(said)
  })
}

export const hush = () => speechSynthesis.cancel()
