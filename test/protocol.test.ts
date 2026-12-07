import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  commandPath,
  encodeHeos,
  parseAttributes,
  parsePlayers,
  parseResponse,
  setGroupCommand,
} from "../src/heos/protocol.js"

describe("HEOS protocol", () => {
  it("parses a player list from a Denon Home 150", () => {
    const line = JSON.stringify({
      heos: { command: "player/get_players", result: "success", message: "" },
      payload: [
        {
          name: "Sovrum",
          pid: -1860757195,
          model: "Denon Home 150",
          version: "3.139.175",
          ip: "192.168.1.30",
          network: "wifi",
          lineout: 0,
          serial: "ABC",
        },
      ],
    })
    const response = parseResponse(line)
    const players = parsePlayers(response.payload)
    assert.equal(players[0]?.name, "Sovrum")
    assert.equal(players[0]?.pid, -1860757195)
    assert.equal(players[0]?.model, "Denon Home 150")
  })

  it("keeps waiting past command under process", () => {
    const response = parseResponse(JSON.stringify({
      heos: { command: "player/get_players", result: "success", message: "command under process" },
    }))
    assert.equal(response.message, "command under process")
  })

  it("decodes a group rejection", () => {
    const response = parseResponse(JSON.stringify({
      heos: {
        command: "group/set_group",
        result: "fail",
        message: "eid=2&text=ID Not Valid&pid=-1532193440,-1860757195",
      },
    }))
    assert.equal(response.result, "fail")
    assert.equal(response.attributes.eid, "2")
    assert.equal(response.attributes.text, "ID Not Valid")
  })

  it("builds a group command without encoding the comma", () => {
    assert.equal(setGroupCommand([-1532193440, -1860757195]), "heos://group/set_group?pid=-1532193440,-1860757195")
    assert.equal(commandPath(setGroupCommand([1, 2])), "group/set_group")
  })

  it("decodes the HEOS reserved characters", () => {
    assert.equal(encodeHeos("a&b=c%d"), "a%26b%3Dc%25d")
    assert.deepEqual(parseAttributes("eid=2&text=ID Not Valid%26more"), {
      eid: "2",
      text: "ID Not Valid&more",
    })
  })
})
