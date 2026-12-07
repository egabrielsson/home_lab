import { execFile } from "node:child_process"
import dgram from "node:dgram"
import net from "node:net"
import os from "node:os"
import { promisify } from "node:util"

const execFileAsync = promisify(execFile)

export interface ArpEntry {
  name: string
  ip: string
  mac: string
}

export interface SsdpHit {
  ip: string
  location: string
  server?: string
  st?: string
  heos: boolean
}

export interface HostTarget {
  host: string
  port: number
  source: "manual" | "arp" | "ssdp" | "scan"
}

export interface DiscoveryReport {
  targets: HostTarget[]
  ssdp: SsdpHit[]
  ssdpError?: string
  scanned: boolean
}

export function normalizeMac(mac: string): string | null {
  const parts = mac.split(":")
  if (parts.length !== 6) return null
  if (parts.some((part) => !/^[0-9a-f]{1,2}$/i.test(part))) return null
  return parts.map((part) => part.padStart(2, "0").toLowerCase()).join(":")
}

export function parseArp(output: string): ArpEntry[] {
  const entries: ArpEntry[] = []
  for (const line of output.split("\n")) {
    const match = line.match(/^(.+?) \((\d+\.\d+\.\d+\.\d+)\) at ([0-9a-f:]+) on /i)
    if (!match) continue
    const mac = normalizeMac(match[3])
    if (!mac) continue
    if (mac === "ff:ff:ff:ff:ff:ff" || mac.startsWith("01:00:5e")) continue
    const ip = match[2]
    if (Number(ip.split(".")[0]) >= 224) continue
    entries.push({ name: match[1], ip, mac })
  }
  return entries
}

export function isPrivateIpv4(ip: string): boolean {
  return ip.startsWith("10.") || ip.startsWith("192.168.") || /^172\.(1[6-9]|2\d|3[0-1])\./.test(ip)
}

export function subnetHosts(address: string, netmask: string): string[] {
  const ip = ipv4ToInt(address)
  const mask = ipv4ToInt(netmask)
  if (mask === null || ip === null) return []
  const prefix = mask.toString(2).split("1").length - 1
  if (prefix < 24 || prefix > 30) return []
  const network = (ip & mask) >>> 0
  const broadcast = (network | (~mask >>> 0)) >>> 0
  const hosts: string[] = []
  for (let current = network + 1; current < broadcast; current += 1) {
    if (current === ip) continue
    hosts.push(intToIpv4(current))
  }
  return hosts
}

export function localScanRanges(): string[] {
  const hosts: string[] = []
  for (const [iface, addresses] of Object.entries(os.networkInterfaces())) {
    if (!iface.startsWith("en") && iface !== "bridge0") continue
    for (const address of addresses ?? []) {
      if (address.family !== "IPv4" || address.internal) continue
      if (!isPrivateIpv4(address.address)) continue
      hosts.push(...subnetHosts(address.address, address.netmask))
    }
  }
  return [...new Set(hosts)]
}

export function parseSsdpMessage(message: string): { location?: string; st?: string; server?: string } {
  const headers: Record<string, string> = {}
  for (const line of message.split(/\r?\n/)) {
    const separator = line.indexOf(":")
    if (separator <= 0) continue
    headers[line.slice(0, separator).trim().toLowerCase()] = line.slice(separator + 1).trim()
  }
  return { location: headers.location, st: headers.st, server: headers.server }
}

export function isHeosAdvertisement(hit: { location?: string; st?: string }): boolean {
  const location = hit.location ?? ""
  const st = hit.st ?? ""
  return st.includes("ACT-Denon") || location.includes("aios_device") || location.includes(":60006/")
}

export function hostFromLocation(location: string): string | null {
  try {
    const hostname = new URL(location).hostname
    return hostname || null
  } catch {
    return null
  }
}

export async function readArpTable(): Promise<ArpEntry[]> {
  try {
    const { stdout } = await execFileAsync("arp", ["-a"])
    return parseArp(stdout)
  } catch {
    return []
  }
}

export function probeTcp(host: string, port: number, timeoutMs: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.connect({ host, port })
    let settled = false
    const finish = (open: boolean) => {
      if (settled) return
      settled = true
      socket.destroy()
      resolve(open)
    }
    socket.setTimeout(timeoutMs)
    socket.once("connect", () => finish(true))
    socket.once("timeout", () => finish(false))
    socket.once("error", () => finish(false))
  })
}

export function searchSsdp(bindAddress: string, timeoutMs = 1500): Promise<SsdpHit[]> {
  const query = Buffer.from(
    [
      "M-SEARCH * HTTP/1.1",
      "HOST: 239.255.255.250:1900",
      'MAN: "ssdp:discover"',
      "MX: 1",
      "ST: ssdp:all",
      "",
      "",
    ].join("\r\n"),
  )
  return new Promise((resolve) => {
    const socket = dgram.createSocket({ type: "udp4", reuseAddr: true })
    const hits: SsdpHit[] = []
    const seen = new Set<string>()
    let finished = false
    const finish = () => {
      if (finished) return
      finished = true
      socket.close()
      resolve(hits)
    }
    socket.on("error", () => finish())
    socket.on("message", (message) => {
      const parsed = parseSsdpMessage(message.toString("utf8"))
      if (!parsed.location) return
      const ip = hostFromLocation(parsed.location)
      if (!ip || seen.has(`${ip}|${parsed.location}`)) return
      seen.add(`${ip}|${parsed.location}`)
      hits.push({
        ip,
        location: parsed.location,
        server: parsed.server,
        st: parsed.st,
        heos: isHeosAdvertisement(parsed),
      })
    })
    socket.bind(0, bindAddress, () => {
      try {
        socket.setMulticastInterface(bindAddress)
        socket.setMulticastTTL(2)
      } catch {
        // The search can still elicit unicast replies when multicast options fail.
      }
      socket.send(query, 1900, "239.255.255.250", () => {
        setTimeout(finish, timeoutMs)
      })
    })
  })
}

export async function discoverHosts(options: {
  extraIps?: string[]
  scan?: boolean
  probePort?: (host: string, port: number, timeoutMs: number) => Promise<boolean>
  arp?: () => Promise<ArpEntry[]>
  ssdp?: (bindAddress: string) => Promise<SsdpHit[]>
  ranges?: () => string[]
  bindAddress?: string
} = {}): Promise<DiscoveryReport> {
  const probe = options.probePort ?? probeTcp
  const arp = options.arp ?? readArpTable
  const ranges = options.ranges ?? localScanRanges
  const extra = [...new Set((options.extraIps ?? []).filter(Boolean))]
  const bindAddress = options.bindAddress ?? localBindAddress()
  const entriesPromise = arp()
  const ssdpPromise = collectSsdp(bindAddress, options.ssdp)
  const entries = await entriesPromise
  const { hits: ssdp, error: ssdpError } = await ssdpPromise
  const candidates = new Map<string, HostTarget["source"]>()
  for (const ip of extra) candidates.set(ip, "manual")
  for (const entry of entries) {
    if (!candidates.has(entry.ip)) candidates.set(entry.ip, "arp")
  }
  for (const hit of ssdp) {
    if (hit.heos && !candidates.has(hit.ip)) candidates.set(hit.ip, "ssdp")
  }

  let open = await openHosts([...candidates.keys()], probe)
  let scanned = false
  const found = open.length > 0
  if (options.scan || !found) {
    scanned = true
    const known = new Set(candidates.keys())
    const sweep = ranges().filter((ip) => !known.has(ip))
    const scannedOpen = await openHosts(sweep, probe)
    for (const ip of scannedOpen) {
      if (!candidates.has(ip)) candidates.set(ip, "scan")
    }
    open = [...new Set([...open, ...scannedOpen])]
  }

  const targets = open
    .sort()
    .map((host) => ({ host, port: 1255, source: candidates.get(host) ?? "scan" }))
  return { targets, ssdp, ssdpError, scanned }
}

async function collectSsdp(
  bindAddress: string | undefined,
  override: ((bindAddress: string) => Promise<SsdpHit[]>) | undefined,
): Promise<{ hits: SsdpHit[]; error?: string }> {
  if (!bindAddress) return { hits: [] }
  try {
    const hits = override ? await override(bindAddress) : await searchSsdp(bindAddress)
    return { hits }
  } catch (error) {
    return { hits: [], error: error instanceof Error ? error.message : String(error) }
  }
}

function localBindAddress(): string | undefined {
  for (const [iface, addresses] of Object.entries(os.networkInterfaces())) {
    if (!iface.startsWith("en")) continue
    for (const address of addresses ?? []) {
      if (address.family === "IPv4" && !address.internal && isPrivateIpv4(address.address)) {
        return address.address
      }
    }
  }
  return undefined
}

async function openHosts(
  hosts: string[],
  probe: (host: string, port: number, timeoutMs: number) => Promise<boolean>,
): Promise<string[]> {
  const checks = await mapPool(hosts, 64, async (host) => ({
    host,
    open: await probe(host, 1255, 250),
  }))
  return checks.filter((check) => check.open).map((check) => check.host)
}

async function mapPool<T, R>(items: T[], limit: number, worker: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length)
  let cursor = 0
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor
      cursor += 1
      results[index] = await worker(items[index])
    }
  })
  await Promise.all(runners)
  return results
}

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split(".").map((part) => Number(part))
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return null
  return (((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0)
}

function intToIpv4(value: number): string {
  return [(value >>> 24) & 255, (value >>> 16) & 255, (value >>> 8) & 255, value & 255].join(".")
}
