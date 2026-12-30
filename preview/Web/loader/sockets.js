// What an app's web socket tasks are connected to, by the numbers the app gives them.
const sockets = new Map()
const answer = (status, head = '', data = new Uint8Array()) => ({ status, head, data })

function open(number, url, protocols) {
  const socket = new WebSocket(url, protocols ? protocols.split(',') : [])
  socket.binaryType = 'arraybuffer'
  // What came before the app asked for it, and who asked before something came.
  const line = { socket, arrived: [], waiting: [] }
  sockets.set(number, line)
  const hand = (message) => {
    const next = line.waiting.shift()
    if (next) next(message)
    else line.arrived.push(message)
  }
  socket.onmessage = ({ data }) =>
    hand(typeof data === 'string' ? answer(1, '', new TextEncoder().encode(data)) : answer(2, '', new Uint8Array(data)))
  return new Promise((resolve) => {
    socket.onopen = () => resolve(answer(101, socket.protocol))
    socket.onclose = ({ code, reason }) => {
      resolve(answer(-1))
      line.closed = answer(code, reason)
      for (const next of line.waiting.splice(0)) next(line.closed)
    }
  })
}

/** Does one thing with a socket. A message has the status 1 for text or 2 for data, and a closed socket its code. */
export function useSocket(kind, [number, ...rest], body) {
  if (kind === 'SOCKET') return open(number, rest[0], new TextDecoder().decode(body))
  const { socket, arrived, waiting, closed } = sockets.get(number)
  switch (kind) {
    case 'SOCKET-RECEIVE':
      if (arrived.length) return arrived.shift()
      return closed ?? new Promise((resolve) => waiting.push(resolve))
    case 'SOCKET-SEND':
      if (socket.readyState !== WebSocket.OPEN) return answer(-1)
      socket.send(rest[0] === 'text' ? new TextDecoder().decode(body) : body)
      return answer(200)
    case 'SOCKET-CLOSE': {
      // Pages may only give these codes.
      const code = +rest[0]
      if (code === 1000 || code >= 3000) socket.close(code, new TextDecoder().decode(body))
      else socket.close()
      return answer(200)
    }
  }
}
