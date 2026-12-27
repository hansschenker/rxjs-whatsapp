// Supplied by the application. Each reader has one inbox and a changing connection.
import type { Observable } from "rxjs"

export type Chat = "direct" | "group"
export type Message = Readonly<{ id: string, chat: Chat, position: number, text: string }>
export type Connection = Readonly<{ live$: Observable<Message>, history$: Observable<Message> }>
export type Connections = Observable<Connection | null>
export type Reader = "Ayşe" | "Cem"
export type Receipt = "stored" | "delivered" | "read"
export type Signal =
  | Readonly<{ id: string, kind: "stored" }>
  | Readonly<{ id: string, kind: "push" | "delivered" | "read", reader: Reader }>
export type Presence = { online: true } | { online: false, lastSeen: number }

// The candidate module exports these three functions by name.
export type Messaging = {
  displayInOrder: (connections$: Connections) => Observable<Message>
  receiptFor: (signals$: Observable<Signal>, id: string, reader: Reader) => Observable<Receipt>
  presence: (beats$: Observable<number>, silenceMs: number) => Observable<Presence>
}
