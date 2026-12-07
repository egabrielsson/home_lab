import { parseArgs } from "node:util"
import { formatGroupSuccess, formatSnapshot } from "./heos/format.js"
import { createGroup, GroupingBlockedError, inspect, removeGroup } from "./heos/service.js"

const help = `Control Denon Home speakers over HEOS, and group them for Spotify.

Spotify keeps playing the music. A HEOS group makes the speakers one playback target.
In Spotify, select the group leader.

Usage
  npm run heos -- diagnose
  npm run heos -- players
  npm run heos -- group --leader "Denon Home 150" Sovrum
  npm run heos -- ungroup --leader "Denon Home 150"

Options
  --ip <address>   Speaker IP. Repeat for more than one. Also used when discovery misses a speaker.
  --scan           Always sweep the local /24 for TCP port 1255.
  --leader <name>  Group leader, by speaker name or player id.
`

async function main(): Promise<void> {
  const { values, positionals } = parseArgs({
    args: process.argv.slice(2),
    allowPositionals: true,
    options: {
      ip: { type: "string", multiple: true },
      leader: { type: "string" },
      scan: { type: "boolean", default: false },
      help: { type: "boolean", default: false },
    },
  })
  const command = positionals[0]
  if (values.help || !command || command === "help") {
    process.stdout.write(help)
    return
  }
  const options = { extraIps: values.ip ?? [], scan: values.scan }
  if (command === "diagnose" || command === "players") {
    const snapshot = await inspect(options)
    process.stdout.write(`${formatSnapshot(snapshot)}\n`)
    if (snapshot.speakers.length === 0) process.exitCode = 1
    else if (snapshot.visibility === "isolated" || snapshot.visibility === "partial") process.exitCode = 2
    return
  }
  if (command === "group") {
    if (!values.leader) throw new Error("group needs --leader, the speaker Spotify should target")
    const result = await createGroup(values.leader, positionals.slice(1), options)
    process.stdout.write(`${formatGroupSuccess(result.leader.name, result.members.map((member) => member.name), result.gid, result.name)}\n`)
    return
  }
  if (command === "ungroup") {
    if (!values.leader) throw new Error("ungroup needs --leader")
    const result = await removeGroup(values.leader, options)
    process.stdout.write(`Removed the group led by ${result.leader.name}.\n`)
    return
  }
  throw new Error(`Unknown command "${command}"`)
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error)
  process.stderr.write(`${message}\n`)
  process.exitCode = error instanceof GroupingBlockedError ? 2 : 1
})
