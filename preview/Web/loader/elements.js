// The invisible page over the canvas: one element for everything that has a meaning, so that screen readers, keyboards,
// password managers and tests find what they expect. Runtime/Components/Accessibility/SemanticTree.swift describes it.
import { element, readText, sendEvent } from './app.js'
import { frameOf } from './webviews.js'

const [record, field] = ['\x1e', '\x1f']
const root = element('root')
const elements = new Map()
const names = [
  ...['role', 'label', 'value', 'identifier', 'flags', 'x', 'y', 'width', 'height'],
  ...['face', 'alignment', 'keyboard', 'returnKey', 'content', 'hint'],
]
const tags = {
  button: 'button',
  link: 'button',
  tab: 'button',
  switch: 'button',
  text: 'p',
  date: 'input',
  time: 'input',
  color: 'input',
}
const isPicker = (role) => role === 'date' || role === 'time' || role === 'color'

/** Web pages live in frames that outlast their elements: see webviews.js. */
const pages = new Map()

function showPage(id, node) {
  const frame = frameOf(+node.value)
  pages.set(id, frame)
  frame.hidden = false
  frame.title = node.label || 'Web page'
  for (const side of ['width', 'height']) frame.style[side] = node[side] + 'px'
  frame.style.left = node.x + 'px'
  frame.style.top = node.y + 'px'
}

function create(id, tag, role) {
  const made = document.createElement(tag)
  made.id = 'e' + id
  elements.set(id, made)
  if (tag === 'button') made.type = 'button'
  // The canvas takes the pointer, so clicks here come from keyboards and screen readers.
  made.addEventListener('click', () => sendEvent(id, 'activate'))
  if (role !== 'field' && !isPicker(role)) return made
  made.addEventListener('input', () => sendEvent(id, 'input', made.value))
  if (isPicker(role)) return made
  for (const name of ['focus', 'blur']) made.addEventListener(name, () => sendEvent(id, name))
  made.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.isComposing && tag === 'input') sendEvent(id, 'enter')
  })
  return made
}

function update(id, values) {
  const node = Object.fromEntries(names.map((name, index) => [name, values[index]]))
  const has = (flag) => node.flags.includes(flag)
  const { role } = node
  if (role === 'web') return showPage(id, node)
  const tag = role === 'field' ? (has('m') ? 'textarea' : 'input') : (tags[role] ?? 'div')
  let target = elements.get(id)
  if (target && target.localName !== tag) {
    target.remove()
    target = null
  }
  target ??= create(id, tag, role)

  const set = (name, value) => {
    if (value) target.setAttribute(name, value)
    else target.removeAttribute(name)
  }
  set('data-id', node.identifier)
  set('aria-hidden', has('i') && 'true')
  if ('disabled' in target) target.disabled = has('d')
  else set('aria-disabled', has('d') && 'true')
  const { style } = target
  style.left = node.x + 'px'
  style.top = node.y + 'px'
  style.width = node.width + 'px'
  style.height = node.height + 'px'

  set('aria-description', node.hint)

  if (role === 'field') return updateField(target, node, has, set)
  if (isPicker(role)) {
    target.type = role
    if (target.value !== node.value) target.value = node.value
    return set('aria-label', node.label || role)
  }
  if (role === 'text') {
    if (target.textContent !== node.value) target.textContent = node.value
    set('role', has('h') && 'heading')
    return set('aria-label', node.label)
  }
  set('role', has('h') ? 'heading' : role !== 'button' && role)
  set('aria-label', node.label)
  set('aria-selected', role === 'tab' && String(has('s')))
  set('aria-pressed', role === 'button' && has('s') && 'true')
  set('aria-checked', role === 'switch' && String(node.value === 'true'))
  set('aria-valuenow', (role === 'slider' || role === 'progressbar') && node.value)
  set('aria-modal', role.endsWith('dialog') && 'true')
  set('tabindex', role === 'slider' && '0')
}

function updateField(target, node, has, set) {
  if (target.localName === 'input') target.type = has('p') ? 'password' : 'text'
  set('placeholder', node.label)
  set('inputmode', node.keyboard)
  set('enterkeyhint', node.returnKey)
  set('autocomplete', node.content)
  set('autocapitalize', has('c') ? 'sentences' : 'none')
  set('autocorrect', has('k') ? 'on' : 'off')
  set('spellcheck', String(has('k')))
  target.style.textAlign = ['start', 'center', 'end'][Math.round(node.alignment * 2)]
  if (target.value !== node.value) target.value = node.value
}

/** Puts the elements into reading order. Moving a field that has the focus would take it away. */
function order(ids) {
  let next = root.firstChild
  for (const id of ids) {
    const target = elements.get(id)
    if (!target) continue
    if (target === next) next = next.nextSibling
    else if (target.isConnected && root.moveBefore) root.moveBefore(target, next)
    else root.insertBefore(target, next)
  }
}

export function describe(pointer, length) {
  for (const line of readText(pointer, length).split(record)) {
    const [kind, ...values] = line.split(field)
    if (kind === '=') order(values.map(Number))
    if (kind === '+') update(+values[0], values.slice(1))
    if (kind === '-') {
      elements.get(+values[0])?.remove()
      elements.delete(+values[0])
      const page = pages.get(+values[0])
      if (page) page.hidden = true
      pages.delete(+values[0])
    }
  }
}

// The app draws the caret and the selection, so it has to know where they are.
document.addEventListener('selectionchange', () => {
  const target = document.activeElement
  if (root.contains(target) && typeof target.selectionStart === 'number') {
    sendEvent(+target.id.slice(1), 'select', `${target.selectionStart},${target.selectionEnd}`)
  }
})

/** What the app asks of single elements. */
export const requests = {
  focus: (text) => {
    const [id, start, end] = text.split(field).map(Number)
    const target = elements.get(id)
    if (!target) return
    target.focus({ preventScroll: true })
    target.setSelectionRange?.(start, end)
  },
  blur: (text) => elements.get(parseInt(text))?.blur(),
  pick: (text) => {
    try {
      elements.get(parseInt(text))?.showPicker()
    } catch {
      // The browser has no picker for this input, or it is already open.
    }
  },
}
