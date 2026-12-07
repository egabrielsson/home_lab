# home_lab

Local-first home lab. The first piece is a HEOS controller for the Denon Home speakers.

Spotify stays the music app. This controller creates a HEOS group, and Spotify plays to that group when you select the group leader.

## Run

```bash
npm install
npm test
npm run heos -- diagnose
npm run heos -- players
npm run heos -- group --leader "Denon Home 150" Sovrum
npm run heos -- ungroup --leader "Denon Home 150"
```

Add `--ip 192.168.1.30` when automatic discovery misses a speaker. `--scan` sweeps the local /24 for TCP port 1255.

`diagnose` connects to every speaker it can reach. If each speaker only lists itself, HEOS cannot build a group yet: the speakers have not discovered each other. A private LAN between them, such as a travel router that uses the current Wi-Fi only as internet, is the network setup that makes the same `group` command succeed.
