import type { SsdpHit } from "./discover.js"
import { mediaLabel, type Speaker, type SystemSnapshot, type Visibility } from "./service.js"

export function formatSnapshot(snapshot: SystemSnapshot): string {
  const lines: string[] = []
  lines.push("Speakers")
  if (snapshot.speakers.length === 0) {
    lines.push("  none reachable on TCP port 1255")
  }
  for (const speaker of snapshot.speakers) {
    lines.push(...formatSpeaker(speaker, snapshot))
  }
  lines.push("")
  lines.push("Groups")
  if (snapshot.groups.length === 0) {
    lines.push("  none")
  }
  for (const group of snapshot.groups) {
    const members = group.players.map((player) => `${player.name} (${player.role})`).join(", ")
    lines.push(`  ${group.name || "group"}  gid ${group.gid}`)
    lines.push(`    ${members}`)
  }
  lines.push("")
  lines.push("Visibility")
  lines.push(`  ${visibilityText(snapshot.visibility)}`)
  if (snapshot.sameAccount === true) {
    lines.push("  Both speakers are signed into the same HEOS account.")
  }
  lines.push("")
  lines.push("Discovery")
  const heosHits = snapshot.ssdp.filter((hit) => hit.heos)
  const otherHits = uniqueIps(snapshot.ssdp.filter((hit) => !hit.heos))
  lines.push(`  SSDP HEOS replies: ${heosHits.length === 0 ? "none" : heosHits.map((hit) => hit.ip).join(", ")}`)
  lines.push(`  SSDP other replies: ${otherHits.length === 0 ? "none" : otherHits.join(", ")}`)
  if (snapshot.ssdpError) lines.push(`  SSDP error: ${snapshot.ssdpError}`)
  lines.push(`  Subnet scan: ${snapshot.scanned ? "ran" : "skipped"}`)
  for (const endpoint of snapshot.endpoints) {
    const names = endpoint.players.map((player) => player.name).join(", ") || "no players"
    const problem = endpoint.error ? `  error: ${endpoint.error}` : ""
    lines.push(`  ${endpoint.host} via ${endpoint.source}: ${names}${problem}`)
  }
  lines.push("")
  lines.push("Spotify")
  lines.push(`  ${spotifyText(snapshot.visibility)}`)
  return lines.join("\n")
}

export function formatGroupSuccess(leader: string, members: string[], gid?: string, name?: string): string {
  const label = name ? `${name} (${gid ?? "new"})` : gid ? `group ${gid}` : "the group"
  return [
    `Created ${label}.`,
    `Leader: ${leader}.`,
    `Members: ${members.join(", ")}.`,
    `In Spotify, select ${leader}. Playback goes to every speaker in the group.`,
  ].join("\n")
}

function formatSpeaker(speaker: Speaker, snapshot: SystemSnapshot): string[] {
  const seen = speaker.listedBy
    .map((host) => snapshot.endpoints.find((endpoint) => endpoint.host === host)?.players.find((player) => player.pid === speaker.pid)?.name ?? host)
  const uniqueSeen = [...new Set(seen)]
  const lines = [
    `  ${speaker.name}`,
    `    model     ${speaker.model || "unknown"}`,
    `    pid       ${speaker.pid}`,
    `    address   ${speaker.ip}`,
    `    firmware  ${speaker.version || "unknown"}`,
    `    state     ${speaker.playState ?? "unknown"}${speaker.mute === "on" ? ", muted" : ""}`,
    `    volume    ${speaker.volume ?? "unknown"}`,
  ]
  const media = mediaLabel(speaker)
  if (media) lines.push(`    source    ${media}`)
  lines.push(`    group     ${speaker.gid === undefined ? "none" : speaker.gid}`)
  lines.push(`    seen by   ${uniqueSeen.join(", ")}`)
  return lines
}

function visibilityText(visibility: Visibility): string {
  switch (visibility) {
    case "shared":
      return "Speakers list each other. Grouping can use the normal HEOS group command."
    case "isolated":
      return "Each speaker lists only itself. HEOS will reject a group with ID Not Valid until the speakers can discover each other."
    case "partial":
      return "At least one speaker can see another. Grouping uses a speaker that already lists every member."
    case "single":
      return "Fewer than two speakers are visible, so there is no group to create."
  }
}

function spotifyText(visibility: Visibility): string {
  if (visibility === "shared" || visibility === "partial") {
    return "After a group exists, open Spotify and select the group leader. Spotify keeps playing the audio, and the leader sends it to the other speakers."
  }
  if (visibility === "isolated") {
    return "A HEOS group is the Spotify target for both rooms. These speakers cannot form one yet because they cannot see each other's player ids. Put them on one private LAN, for example a travel router that uses the current Wi-Fi only for internet, then run the group command again."
  }
  return "Spotify can target a speaker directly. A second speaker has to be reachable before the two can share one Spotify target."
}

function uniqueIps(hits: SsdpHit[]): string[] {
  return [...new Set(hits.map((hit) => hit.ip))]
}
