import net from "node:net"
import { commandPath, isUnderProcess, parseResponse, type HeosResponse } from "./protocol.js"

export class HeosTimeoutError extends Error {
  constructor(readonly command: string, readonly host: string) {
    super(`Timed out waiting for ${command} from ${host}`)
    this.name = "HeosTimeoutError"
  }
}

export class HeosClient {
  private socket: net.Socket | null = null
  private buffer = ""
  private inbox: HeosResponse[] = []
  private waiter: (() => void) | null = null
  private closed = false

  constructor(readonly host: string, readonly port = 1255) {}

  connect(timeoutMs = 4000): Promise<void> {
    return new Promise((resolve, reject) => {
      const socket = net.connect({ host: this.host, port: this.port })
      const timer = setTimeout(() => {
        socket.destroy()
        reject(new Error(`Timed out connecting to ${this.host}:${this.port}`))
      }, timeoutMs)
      socket.setEncoding("utf8")
      socket.on("data", (chunk: string) => this.onData(chunk))
      socket.on("error", (error) => {
        clearTimeout(timer)
        this.closed = true
        this.waiter?.()
        if (!this.socket) reject(error)
      })
      socket.on("close", () => {
        this.closed = true
        this.waiter?.()
      })
      socket.once("connect", () => {
        clearTimeout(timer)
        this.socket = socket
        resolve()
      })
    })
  }

  close(): void {
    this.closed = true
    this.socket?.destroy()
    this.socket = null
    this.waiter?.()
  }

  async command(command: string, timeoutMs = 4000): Promise<HeosResponse> {
    if (!this.socket) throw new Error(`Not connected to ${this.host}`)
    const expected = commandPath(command)
    const wire = command.startsWith("heos://") ? command : `heos://${command}`
    this.socket.write(`${wire}\r\n`)
    const deadline = Date.now() + timeoutMs
    let seen = 0
    while (Date.now() < deadline) {
      const match = this.inbox.findIndex((message, index) => {
        return index >= 0 && commandPath(message.command) === expected && !isUnderProcess(message)
      })
      if (match >= 0) {
        const [message] = this.inbox.splice(match, 1)
        return message
      }
      seen = this.inbox.length
      if (this.closed) break
      const remaining = deadline - Date.now()
      if (remaining <= 0) break
      await this.waitForInbox(seen, remaining)
    }
    throw new HeosTimeoutError(expected, this.host)
  }

  private onData(chunk: string): void {
    this.buffer += chunk
    while (true) {
      const newline = this.buffer.indexOf("\r\n")
      if (newline < 0) break
      const line = this.buffer.slice(0, newline)
      this.buffer = this.buffer.slice(newline + 2)
      if (!line.trim()) continue
      try {
        this.inbox.push(parseResponse(line))
      } catch {
        continue
      }
      this.waiter?.()
    }
  }

  private waitForInbox(previousCount: number, timeoutMs: number): Promise<void> {
    if (this.inbox.length > previousCount || this.closed) return Promise.resolve()
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.waiter = null
        resolve()
      }, timeoutMs)
      this.waiter = () => {
        clearTimeout(timer)
        this.waiter = null
        resolve()
      }
    })
  }
}

export async function openSpeaker(host: string, port = 1255): Promise<HeosClient> {
  const client = new HeosClient(host, port)
  await client.connect()
  try {
    await client.command("system/register_for_change_events?enable=off", 1500)
  } catch {
    // A slow registration response still leaves the command channel usable.
  }
  return client
}
