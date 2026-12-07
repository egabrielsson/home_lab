export interface HeosResponse {
  command: string
  result: "success" | "fail"
  message: string
  attributes: Record<string, string>
  payload?: unknown
}

export interface HeosPlayer {
  name: string
  pid: number
  model: string
  version: string
  ip: string
  network?: string
  serial?: string
  gid?: number
  lineout?: number
}

export interface HeosGroupPlayer {
  name: string
  pid: number
  role: string
}

export interface HeosGroup {
  name: string
  gid: string
  players: HeosGroupPlayer[]
}

export interface NowPlaying {
  song?: string
  artist?: string
  album?: string
  sid?: number
}

const SPOTIFY_SOURCE_ID = 4

export function sourceName(sid: number | undefined): string | undefined {
  if (sid === SPOTIFY_SOURCE_ID) return "Spotify"
  if (sid === undefined) return undefined
  return `source ${sid}`
}

export function commandPath(command: string): string {
  let value = command.trim()
  if (value.startsWith("heos://")) value = value.slice("heos://".length)
  const query = value.indexOf("?")
  if (query >= 0) value = value.slice(0, query)
  return value.trim()
}

export function encodeHeos(value: string): string {
  return value.replaceAll("%", "%25").replaceAll("&", "%26").replaceAll("=", "%3D")
}

export function decodeHeos(value: string): string {
  return value.replaceAll("%3D", "=").replaceAll("%3d", "=").replaceAll("%26", "&").replaceAll("%25", "%")
}

export function parseAttributes(message: string): Record<string, string> {
  const attributes: Record<string, string> = {}
  if (!message) return attributes
  for (const part of message.split("&")) {
    if (!part) continue
    const separator = part.indexOf("=")
    if (separator === -1) {
      attributes[decodeHeos(part)] = ""
      continue
    }
    const key = decodeHeos(part.slice(0, separator))
    attributes[key] = decodeHeos(part.slice(separator + 1))
  }
  return attributes
}

export function heosCommand(path: string, params: Record<string, string> = {}): string {
  const query = Object.entries(params)
    .map(([key, value]) => `${key}=${encodeHeos(value)}`)
    .join("&")
  const command = query ? `${path}?${query}` : path
  return `heos://${command}`
}

export function setGroupCommand(pids: number[]): string {
  return heosCommand("group/set_group", { pid: pids.join(",") })
}

export function parseResponse(line: string): HeosResponse {
  let parsed: unknown
  try {
    parsed = JSON.parse(line)
  } catch {
    throw new Error("HEOS response was not JSON")
  }
  if (!parsed || typeof parsed !== "object" || !("heos" in parsed)) {
    throw new Error("HEOS response is missing the heos object")
  }
  const heos = (parsed as { heos?: unknown }).heos
  if (!heos || typeof heos !== "object") {
    throw new Error("HEOS response is missing the heos object")
  }
  const record = heos as Record<string, unknown>
  const command = typeof record.command === "string" ? record.command.trim() : ""
  const result = record.result === "fail" ? "fail" : "success"
  const message = typeof record.message === "string" ? record.message : ""
  const response: HeosResponse = {
    command,
    result,
    message,
    attributes: parseAttributes(message),
  }
  if ("payload" in (parsed as object)) {
    response.payload = (parsed as { payload?: unknown }).payload
  }
  return response
}

export function parsePlayers(payload: unknown): HeosPlayer[] {
  if (!Array.isArray(payload)) return []
  return payload.map((item) => {
    if (!item || typeof item !== "object") {
      throw new Error("HEOS player entry is not an object")
    }
    const player = item as Record<string, unknown>
    if (typeof player.name !== "string" || (typeof player.pid !== "number" && typeof player.pid !== "string")) {
      throw new Error("HEOS player is missing a name or player id")
    }
    const parsed: HeosPlayer = {
      name: player.name,
      pid: Number(player.pid),
      model: typeof player.model === "string" ? player.model : "",
      version: typeof player.version === "string" ? player.version : "",
      ip: typeof player.ip === "string" ? player.ip : "",
    }
    if (typeof player.network === "string") parsed.network = player.network
    if (typeof player.serial === "string") parsed.serial = player.serial
    if (typeof player.lineout === "number") parsed.lineout = player.lineout
    if (typeof player.gid === "number" || typeof player.gid === "string") parsed.gid = Number(player.gid)
    return parsed
  })
}

export function parseGroups(payload: unknown): HeosGroup[] {
  if (!Array.isArray(payload)) return []
  return payload.map((item) => {
    if (!item || typeof item !== "object") {
      throw new Error("HEOS group entry is not an object")
    }
    const group = item as Record<string, unknown>
    const players = Array.isArray(group.players)
      ? group.players.map((entry) => {
          const player = entry as Record<string, unknown>
          return {
            name: typeof player.name === "string" ? player.name : "",
            pid: Number(player.pid),
            role: typeof player.role === "string" ? player.role : "",
          }
        })
      : []
    return {
      name: typeof group.name === "string" ? group.name : "",
      gid: String(group.gid ?? ""),
      players,
    }
  })
}

export function parseNowPlaying(payload: unknown): NowPlaying | null {
  if (!payload || typeof payload !== "object") return null
  const media = payload as Record<string, unknown>
  const playing: NowPlaying = {}
  if (typeof media.song === "string") playing.song = media.song
  if (typeof media.artist === "string") playing.artist = media.artist
  if (typeof media.album === "string") playing.album = media.album
  if (typeof media.sid === "number") playing.sid = media.sid
  return playing
}

export function isUnderProcess(response: HeosResponse): boolean {
  return response.message.trim() === "command under process"
}
