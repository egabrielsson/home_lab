import assert from "node:assert/strict"
import net from "node:net"
import { describe, it } from "node:test"
import { HeosClient } from "../src/heos/client.js"
import { parseArp, subnetHosts } from "../src/heos/discover.js"
import { formatSnapshot } from "../src/heos/format.js"
import { createGroup, GroupingBlockedError, inspect, type SystemSnapshot } from "../src/heos/service.js"

interface FakePlayer {
  name: string
  pid: number
  model?: string
  version?: string
  ip?: string
}

function startFake(players: FakePlayer[], options: { underProcess?: boolean; account?: string } = {}): Promise<{ host: string; port: number; close: () => Promise<void> }> {
  let pendingUnderProcess = options.underProcess ?? false
  const server = net.createServer((socket) => {
    let buffer = ""
    socket.on("data", (chunk) => {
      buffer += chunk.toString("utf8")
      let newline = buffer.indexOf("\r\n")
      while (newline >= 0) {
        const line = buffer.slice(0, newline)
        buffer = buffer.slice(newline + 2)
        const responses = reply(line, players, options.account ?? "same@example.com", pendingUnderProcess)
        pendingUnderProcess = false
        for (const response of responses) socket.write(`${JSON.stringify(response)}\r\n`)
        newline = buffer.indexOf("\r\n")
      }
    })
  })
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const address = server.address()
      if (!address || typeof address === "string") throw new Error("missing port")
      resolve({
        host: "127.0.0.1",
        port: address.port,
        close: () => new Promise((done, reject) => server.close((error) => error ? reject(error) : done())),
      })
    })
  })
}

function reply(line: string, players: FakePlayer[], account: string, underProcess: boolean): object[] {
  const path = line.replace(/^heos:\/\//, "").split("?")[0]
  const query = line.includes("?") ? line.slice(line.indexOf("?") + 1) : ""
  if (path === "player/get_players" && underProcess) {
    return [
      { heos: { command: path, result: "success", message: "command under process" } },
      { heos: { command: path, result: "success", message: "" }, payload: players },
    ]
  }
  if (path === "player/get_players") {
    return [{ heos: { command: path, result: "success", message: "" }, payload: players }]
  }
  if (path === "group/get_groups") {
    return [{ heos: { command: path, result: "success", message: "" }, payload: [] }]
  }
  if (path === "group/set_group") {
    const pids = new URLSearchParams(query).get("pid")?.split(",") ?? []
    const known = new Set(players.map((player) => String(player.pid)))
    if (pids.every((pid) => known.has(pid))) {
      return [{ heos: { command: path, result: "success", message: `gid=10&name=Home&pid=${pids.join(",")}` } }]
    }
    return [{ heos: { command: path, result: "fail", message: `eid=2&text=ID Not Valid&pid=${pids.join(",")}` } }]
  }
  if (path === "player/get_volume") return [{ heos: { command: path, result: "success", message: "pid=1&level=18" } }]
  if (path === "player/get_mute") return [{ heos: { command: path, result: "success", message: "pid=1&state=off" } }]
  if (path === "player/get_play_state") return [{ heos: { command: path, result: "success", message: "pid=1&state=stop" } }]
  if (path === "player/get_now_playing_media") {
    return [{ heos: { command: path, result: "success", message: "pid=1" }, payload: { song: "glint", artist: "morningtime", sid: 4 } }]
  }
  if (path === "system/check_account") {
    return [{ heos: { command: path, result: "success", message: `signed_in&un=${account}` } }]
  }
  if (path === "system/register_for_change_events") {
    return [{ heos: { command: path, result: "success", message: "enable=off" } }]
  }
  return [{ heos: { command: path, result: "fail", message: "eid=1&text=Unexpected" } }]
}

describe("discovery parsing", () => {
  it("reads shortened Fritz ARP entries", () => {
    const entries = parseArp([
      "sovrum.fritz.box (192.168.1.30) at 8c:a9:6f:3:4e:15 on en0 ifscope [ethernet]",
      "? (192.168.1.255) at ff:ff:ff:ff:ff:ff on en0 ifscope [ethernet]",
      "mdns.mcast.net (224.0.0.251) at 1:0:5e:0:0:fb on en0 ifscope permanent [ethernet]",
    ].join("\n"))
    assert.deepEqual(entries, [{ name: "sovrum.fritz.box", ip: "192.168.1.30", mac: "8c:a9:6f:03:4e:15" }])
  })

  it("lists a /24 without the host or broadcast address", () => {
    const hosts = subnetHosts("192.168.1.36", "255.255.255.0")
    assert.equal(hosts.length, 253)
    assert.equal(hosts.includes("192.168.1.36"), false)
    assert.equal(hosts.includes("192.168.1.0"), false)
    assert.equal(hosts.includes("192.168.1.255"), false)
    assert.equal(hosts.includes("192.168.1.30"), true)
  })
})

describe("HEOS client", () => {
  it("reads the player payload that follows command under process", async () => {
    const fake = await startFake([{ name: "Sovrum", pid: 7 }], { underProcess: true })
    const client = new HeosClient(fake.host, fake.port)
    await client.connect()
    const response = await client.command("player/get_players")
    client.close()
    await fake.close()
    assert.equal(response.message, "")
    assert.equal((response.payload as { name: string }[])[0]?.name, "Sovrum")
  })
})

describe("grouping", () => {
  it("rejects a group when each speaker only knows itself", async () => {
    const left = await startFake([{ name: "Denon Home 150", pid: 1, model: "Denon Home 150", ip: "192.168.1.31" }])
    const right = await startFake([{ name: "Sovrum", pid: 2, model: "Denon Home 150", ip: "192.168.1.30" }])
    const targets = [left, right].map((speaker) => ({ host: speaker.host, port: speaker.port, source: "manual" as const }))
    const snapshot = await inspect({ discover: false, targets })
    assert.equal(snapshot.visibility, "isolated")
    assert.equal(snapshot.sameAccount, true)
    assert.equal(JSON.stringify(snapshot).includes("same@example.com"), false)
    assert.equal(snapshot.speakers[0]?.volume, 18)
    assert.match(formatSnapshot(snapshot), /Each speaker lists only itself/)
    await assert.rejects(
      () => createGroup("Denon Home 150", ["Sovrum"], { discover: false, targets }),
      (error: unknown) => error instanceof GroupingBlockedError && /ID Not Valid/.test(error.message),
    )
    await left.close()
    await right.close()
  })

  it("creates a group when the leader already lists the member", async () => {
    const both: FakePlayer[] = [
      { name: "Denon Home 150", pid: 1, model: "Denon Home 150" },
      { name: "Sovrum", pid: 2, model: "Denon Home 150" },
    ]
    const leader = await startFake(both)
    const snapshot = await inspect({
      discover: false,
      targets: [{ host: leader.host, port: leader.port, source: "manual" }],
    })
    assert.equal(snapshot.visibility, "shared")
    const result = await createGroup("Denon Home 150", ["Sovrum"], {
      discover: false,
      targets: [{ host: leader.host, port: leader.port, source: "manual" }],
    })
    assert.equal(result.gid, "10")
    assert.equal(result.name, "Home")
    assert.equal(result.members[0]?.name, "Sovrum")
    await leader.close()
  })
})

describe("snapshot wording", () => {
  it("tells Spotify to use the leader when speakers can see each other", () => {
    const snapshot = {
      endpoints: [],
      speakers: [],
      groups: [],
      visibility: "shared",
      sameAccount: null,
      ssdp: [],
      scanned: false,
    } satisfies SystemSnapshot
    assert.match(formatSnapshot(snapshot), /select the group leader/)
  })
})
