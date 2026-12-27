// Hand-written reference for AAT-01. The verifier receives a workflow as an argument.
import {
  EMPTY, concat, concatMap, distinct, distinctUntilChanged, filter, map,
  merge, of, scan, switchMap, timer
} from "rxjs"

import type { Chat, Connections, Message, Messaging, Presence, Receipt } from "./contracts.js"

// A useful negative control on its own. Arrival order can differ from chat order.
export const receiveOnce = (connections$: Connections) => connections$.pipe(
  switchMap(link => link ? merge(link.live$, link.history$) : EMPTY),
  distinct(message => message.id)
)

type Cursor = Readonly<{ next: number, waiting: ReadonlyMap<number, Message> }>
type Inbox = Readonly<{ chats: Record<Chat, Cursor>, ready: readonly Message[] }>
const first = (): Cursor => ({ next: 1, waiting: new Map() })
const initial: Inbox = { chats: { direct: first(), group: first() }, ready: [] }

const accept = ({ chats }: Inbox, message: Message): Inbox => {
  const { chat, position } = message
  const waiting = new Map(chats[chat].waiting)
  waiting.set(position, message)
  let { next } = chats[chat]
  const ready: Message[] = []
  let item = waiting.get(next)
  while (item) {
    ready.push(item)
    waiting.delete(next)
    next += 1
    item = waiting.get(next)
  }
  return { chats: { ...chats, [chat]: { next, waiting } }, ready }
}

// The reader keeps both cursors while a link closes or changes.
export const displayInOrder: Messaging["displayInOrder"] = connections$ =>
  receiveOnce(connections$).pipe(scan(accept, initial), concatMap(inbox => inbox.ready))

const rank = { stored: 1, delivered: 2, read: 3 }

// A storage ACK applies to the message. Each reader reports progress independently.
export const receiptFor: Messaging["receiptFor"] = (signals$, id, reader) =>
  signals$.pipe(
    filter(signal => signal.id === id && (signal.kind === "stored" || signal.reader === reader)),
    map(signal => signal.kind),
    filter((kind): kind is Receipt => kind !== "push"),
    scan((previous, incoming) => rank[incoming] > rank[previous] ? incoming : previous),
    distinctUntilChanged()
  )

// The adapter supplies heartbeat times. A new beat replaces the previous deadline.
export const presence: Messaging["presence"] = (beats$, silenceMs) =>
  beats$.pipe(
    switchMap(lastSeen => concat(
      of<Presence>({ online: true }),
      timer(silenceMs).pipe(map((): Presence => ({ online: false, lastSeen })))
    )),
    distinctUntilChanged((a, b) => a.online === b.online)
  )
