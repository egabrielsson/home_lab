import { openSpeaker } from "./client.js"
import type { HostTarget, SsdpHit } from "./discover.js"
import {
  heosCommand,
  parseGroups,
  parseNowPlaying,
  parsePlayers,
  setGroupCommand,
  sourceName,
  type HeosGroup,
  type HeosPlayer,
  type NowPlaying,
} from "./protocol.js"

export type Visibility = "shared" | "isolated" | "partial" | "single"

export interface SpeakerEndpoint {
  host: string
  port: number
  source: HostTarget["source"]
  account: "signed_in" | "signed_out" | "unknown"
  players: HeosPlayer[]
  groups: HeosGroup[]
  error?: string
}

export interface Speaker {
  name: string
  pid: number
  model: string
  version: string
  ip: string
  network?: string
  serial?: string
  gid?: number
  via: { host: string; port: number }
  volume: number | null
  mute: "on" | "off" | null
  playState: string | null
  media: NowPlaying | null
  listedBy: string[]
}

export interface SystemSnapshot {
  endpoints: SpeakerEndpoint[]
  speakers: Speaker[]
  groups: HeosGroup[]
  visibility: Visibility
  sameAccount: boolean | null
  ssdp: SsdpHit[]
  ssdpError?: string
  scanned: boolean
}

export class GroupingBlockedError extends Error {
  readonly code = "grouping_blocked"
  constructor(message: string) {
    super(message)
    this.name = "GroupingBlockedError"
  }
}

export interface GroupResult {
  leader: Speaker
  members: Speaker[]
  gid?: string
  name?: string
}

export async function inspect(options: {
  extraIps?: string[]
  scan?: boolean
  targets?: HostTarget[]
  discover?: boolean
} = {}): Promise<SystemSnapshot> {
  const { discoverHosts } = await import("./discover.js")
  const discovery = options.discover === false
    ? { targets: options.targets ?? [], ssdp: [], scanned: false }
    : await discoverHosts({ extraIps: options.extraIps, scan: options.scan })
  const targets = dedupeTargets([...(options.targets ?? []), ...discovery.targets])
  const endpoints = await Promise.all(targets.map((target) => readEndpoint(target)))
  const speakers = mergeSpeakers(endpoints)
  return {
    endpoints,
    speakers,
    groups: mergeGroups(endpoints),
    visibility: visibilityOf(endpoints, speakers.length),
    sameAccount: accountsMatch(endpoints),
    ssdp: discovery.ssdp,
    ssdpError: discovery.ssdpError,
    scanned: discovery.scanned,
  }
}

export async function createGroup(leaderRef: string, memberRefs: string[], options: {
  extraIps?: string[]
  scan?: boolean
  targets?: HostTarget[]
  discover?: boolean
} = {}): Promise<GroupResult> {
  const snapshot = await inspect(options)
  const leader = resolveSpeaker(snapshot.speakers, leaderRef)
  const members = memberRefs.length > 0
    ? memberRefs.map((ref) => resolveSpeaker(snapshot.speakers, ref))
    : snapshot.speakers.filter((speaker) => speaker.pid !== leader.pid)
  if (members.length === 0) {
    throw new Error(`${leader.name} is the only speaker this Mac can reach`)
  }
  if (members.some((member) => member.pid === leader.pid)) {
    throw new Error("The group leader cannot also be listed as a member")
  }
  const controller = controllerFor(snapshot, leader.pid, members.map((member) => member.pid))
  const client = await openSpeaker(controller.host, controller.port)
  try {
    const response = await client.command(setGroupCommand([leader.pid, ...members.map((member) => member.pid)]))
    if (response.result !== "success") {
      const text = response.attributes.text || response.message
      if (response.attributes.eid === "2") {
        throw new GroupingBlockedError(blockedMessage(snapshot, leader, members, text))
      }
      throw new Error(`HEOS rejected the group: ${text}`)
    }
    return {
      leader,
      members,
      gid: response.attributes.gid,
      name: response.attributes.name,
    }
  } finally {
    client.close()
  }
}

export async function removeGroup(leaderRef: string, options: {
  extraIps?: string[]
  scan?: boolean
  targets?: HostTarget[]
  discover?: boolean
} = {}): Promise<GroupResult> {
  const snapshot = await inspect(options)
  const leader = resolveSpeaker(snapshot.speakers, leaderRef)
  const controller = controllerFor(snapshot, leader.pid, [])
  const client = await openSpeaker(controller.host, controller.port)
  try {
    const response = await client.command(setGroupCommand([leader.pid]))
    if (response.result !== "success") {
      throw new Error(`HEOS rejected ungroup: ${response.attributes.text || response.message}`)
    }
    return { leader, members: [] }
  } finally {
    client.close()
  }
}

export function resolveSpeaker(speakers: Speaker[], ref: string): Speaker {
  const trimmed = ref.trim()
  const byPid = speakers.filter((speaker) => String(speaker.pid) === trimmed)
  if (byPid.length === 1) return byPid[0]
  const exact = speakers.filter((speaker) => speaker.name.toLowerCase() === trimmed.toLowerCase())
  if (exact.length === 1) return exact[0]
  if (exact.length > 1) throw new Error(`More than one speaker is named "${trimmed}"`)
  const partial = speakers.filter((speaker) => speaker.name.toLowerCase().includes(trimmed.toLowerCase()))
  if (partial.length === 1) return partial[0]
  if (partial.length > 1) {
    throw new Error(`"${trimmed}" matches more than one speaker: ${partial.map((speaker) => speaker.name).join(", ")}`)
  }
  const found = speakers.map((speaker) => speaker.name).join(", ") || "none"
  throw new Error(`No speaker matches "${trimmed}". Found: ${found}`)
}

export function visibilityOf(endpoints: SpeakerEndpoint[], playerCount: number): Visibility {
  const live = endpoints.filter((endpoint) => endpoint.players.length > 0 && !endpoint.error)
  if (playerCount < 2) return "single"
  const allPids = new Set(live.flatMap((endpoint) => endpoint.players.map((player) => player.pid)))
  if (live.length === 0 || allPids.size < 2) return "single"
  const everySeesAll = live.every((endpoint) => {
    const pids = new Set(endpoint.players.map((player) => player.pid))
    return [...allPids].every((pid) => pids.has(pid))
  })
  if (everySeesAll) return "shared"
  if (live.some((endpoint) => endpoint.players.length > 1)) return "partial"
  return "isolated"
}

export function controllerFor(snapshot: SystemSnapshot, leaderPid: number, memberPids: number[]): { host: string; port: number } {
  const views = snapshot.endpoints.filter((endpoint) => endpoint.players.some((player) => player.pid === leaderPid))
  const complete = views.find((endpoint) => memberPids.every((pid) => endpoint.players.some((player) => player.pid === pid)))
  const chosen = complete ?? views[0]
  if (!chosen) throw new Error("The group leader is not reachable")
  return { host: chosen.host, port: chosen.port }
}

function blockedMessage(snapshot: SystemSnapshot, leader: Speaker, members: Speaker[], heosText: string): string {
  const memberNames = members.map((member) => member.name).join(", ")
  const views = snapshot.endpoints
    .filter((endpoint) => endpoint.players.length > 0)
    .map((endpoint) => {
      const names = endpoint.players.map((player) => player.name).join(", ")
      return `${names} on ${endpoint.host}`
    })
    .join("; ")
  return [
    `Could not group ${leader.name} with ${memberNames}.`,
    `HEOS returned "${heosText}".`,
    `Each queried speaker currently reports: ${views}.`,
    `${leader.name} does not have a player id for the other speaker, so it cannot lead a group.`,
    "Spotify can play to both once a HEOS group exists. Select the group leader in Spotify after grouping succeeds.",
    "Run diagnose for the network detail.",
  ].join(" ")
}

async function readEndpoint(target: HostTarget): Promise<SpeakerEndpoint> {
  const endpoint: SpeakerEndpoint = {
    host: target.host,
    port: target.port,
    source: target.source,
    account: "unknown",
    players: [],
    groups: [],
  }
  let client: Awaited<ReturnType<typeof openSpeaker>> | undefined
  try {
    client = await openSpeaker(target.host, target.port)
    const playersResponse = await readPlayers(client)
    endpoint.players = parsePlayers(playersResponse.payload)
    const groupsResponse = await client.command("group/get_groups")
    endpoint.groups = parseGroups(groupsResponse.payload)
    const account = await client.command("system/check_account")
    endpoint.account = accountState(account.message)
    endpoint.players = endpoint.players.map((player) => ({ ...player, ip: player.ip || target.host }))
    rememberAccount(endpoint, account.attributes.un)
    const details = new Map<number, PlayerDetails>()
    for (const player of endpoint.players) {
      details.set(player.pid, await readDetails(client, player.pid))
    }
    playerDetails.set(endpoint, details)
  } catch (error) {
    if (endpoint.players.length === 0) {
      endpoint.error = error instanceof Error ? error.message : String(error)
    }
  } finally {
    client?.close()
  }
  return endpoint
}

interface PlayerDetails {
  volume: number | null
  mute: "on" | "off" | null
  playState: string | null
  media: NowPlaying | null
}

const accountNames = new WeakMap<SpeakerEndpoint, string>()
const playerDetails = new WeakMap<SpeakerEndpoint, Map<number, PlayerDetails>>()

async function readDetails(client: Awaited<ReturnType<typeof openSpeaker>>, pid: number): Promise<PlayerDetails> {
  const playState = await client.command(heosCommand("player/get_play_state", { pid: String(pid) })).catch(() => null)
  const volume = await client.command(heosCommand("player/get_volume", { pid: String(pid) })).catch(() => null)
  const mute = await client.command(heosCommand("player/get_mute", { pid: String(pid) })).catch(() => null)
  const media = await client.command(heosCommand("player/get_now_playing_media", { pid: String(pid) })).catch(() => null)
  const details: PlayerDetails = {
    volume: null,
    mute: null,
    playState: null,
    media: null,
  }
  if (playState?.result === "success") details.playState = playState.attributes.state ?? null
  if (volume?.result === "success" && volume.attributes.level !== undefined) {
    const level = Number(volume.attributes.level)
    details.volume = Number.isFinite(level) ? level : null
  }
  if (mute?.result === "success" && (mute.attributes.state === "on" || mute.attributes.state === "off")) {
    details.mute = mute.attributes.state
  }
  if (media?.result === "success") details.media = parseNowPlaying(media.payload)
  return details
}

function rememberAccount(endpoint: SpeakerEndpoint, username: string | undefined): void {
  if (username) accountNames.set(endpoint, username)
}

function accountsMatch(endpoints: SpeakerEndpoint[]): boolean | null {
  const signedIn = endpoints.filter((endpoint) => endpoint.account === "signed_in")
  if (signedIn.length < 2) return null
  const names = signedIn.map((endpoint) => accountNames.get(endpoint)).filter((name): name is string => Boolean(name))
  if (names.length < 2) return null
  return names.every((name) => name === names[0])
}

async function readPlayers(client: Awaited<ReturnType<typeof openSpeaker>>) {
  try {
    return await client.command("player/get_players", 4000)
  } catch {
    await delay(1000)
    return client.command("player/get_players", 4000)
  }
}

function mergeSpeakers(endpoints: SpeakerEndpoint[]): Speaker[] {
  const merged = new Map<number, Speaker>()
  for (const endpoint of endpoints) {
    for (const player of endpoint.players) {
      const listedBy = endpoints
        .filter((candidate) => candidate.players.some((item) => item.pid === player.pid))
        .map((candidate) => candidate.host)
      const details = playerDetails.get(endpoint)?.get(player.pid)
      const existing = merged.get(player.pid)
      if (existing) {
        existing.listedBy = listedBy
        continue
      }
      merged.set(player.pid, {
        name: player.name,
        pid: player.pid,
        model: player.model,
        version: player.version,
        ip: player.ip || endpoint.host,
        network: player.network,
        serial: player.serial,
        gid: player.gid,
        via: { host: endpoint.host, port: endpoint.port },
        volume: details?.volume ?? null,
        mute: details?.mute ?? null,
        playState: details?.playState ?? null,
        media: details?.media ?? null,
        listedBy,
      })
    }
  }
  return [...merged.values()].sort((a, b) => a.name.localeCompare(b.name))
}

function mergeGroups(endpoints: SpeakerEndpoint[]): HeosGroup[] {
  const groups = new Map<string, HeosGroup>()
  for (const endpoint of endpoints) {
    for (const group of endpoint.groups) {
      if (!groups.has(group.gid)) groups.set(group.gid, group)
    }
  }
  return [...groups.values()]
}

function dedupeTargets(targets: HostTarget[]): HostTarget[] {
  const unique = new Map<string, HostTarget>()
  for (const target of targets) {
    const key = `${target.host}:${target.port}`
    if (!unique.has(key)) unique.set(key, target)
  }
  return [...unique.values()]
}

function accountState(message: string): SpeakerEndpoint["account"] {
  if (message.startsWith("signed_in")) return "signed_in"
  if (message.startsWith("signed_out")) return "signed_out"
  return "unknown"
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export function mediaLabel(speaker: Speaker): string | undefined {
  if (!speaker.media) return undefined
  const source = sourceName(speaker.media.sid)
  const parts = [source, speaker.media.song, speaker.media.artist].filter(Boolean)
  return parts.join(" · ") || undefined
}
