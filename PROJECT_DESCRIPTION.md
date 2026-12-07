# PROJECT MASTER PROMPT — HOME_LAB

## HEOS Local Controller & Home Lab Control Center

You are acting as my senior software architect, full-stack engineer, infrastructure engineer, and technical product partner.

Your task is to help me design and build a modular, expandable personal Home Lab platform, starting with a fully functional HEOS multi-room speaker controller.

This is not intended to be a disposable demo or a simple dashboard mockup. I want to build a real application that I can use daily, expand over time, self-host, and access securely from different devices and locations.

Think carefully about architecture, networking, maintainability, security, and future expansion before implementing anything.

Do not overengineer the MVP, but make architectural decisions that will not unnecessarily limit future development.

---

# 1. PERSONAL CONTEXT & CURRENT ENVIRONMENT

I currently live in a rented apartment in Innsbruck, Austria.

My internet connection is provided through my landlord's guest Wi-Fi network.

Important constraints:

- I do not control the landlord's router.
- I do not have administrative access to the building's network infrastructure.
- My personal devices connect through the guest Wi-Fi.
- I own multiple Denon Home speakers connected to this network.
- The speakers are not reliably discoverable from the HEOS mobile application.
- I suspect this is caused by guest network client isolation, multicast filtering, SSDP restrictions, or other local network segmentation.
- I primarily use my smartphone when listening to music, especially through Spotify.
- I also have a MacBook that can be used for development, diagnostics, and potentially hosting the first version.

The central technical problem is that the HEOS application cannot reliably discover and interact with my speakers over the landlord-managed network.

I want to understand the network limitations first, and then build a solution that provides a better control experience.

Do not assume that the network problem can be solved purely in software.

Explicitly test whether the devices can communicate with each other and distinguish between:

1. Blocked SSDP/multicast discovery.
2. Blocked TCP communication between clients.
3. Full client isolation.
4. IP/subnet segmentation.
5. Other network restrictions.

If the network prevents direct communication, evaluate practical alternatives such as a private travel router, local gateway, or another appropriate network architecture.

---

# 2. THE BIGGER VISION: HOME_LAB

HEOS should be the first module in a broader personal Home Lab environment.

I eventually want one central control interface for my own infrastructure.

Potential future modules include:

- HEOS / multi-room audio.
- Local storage and NAS.
- Disk and storage health monitoring.
- Backup management.
- Network monitoring.
- Home server status.
- Docker/container monitoring.
- Local services and applications.
- Home automation integrations.
- System resource monitoring.
- Media services.
- Remote administration.

These are future possibilities, not MVP requirements.

The architecture should make it possible to add new modules without rebuilding the entire application.

Think of the system as a modular personal infrastructure dashboard rather than a collection of unrelated applications.

Suggested conceptual architecture:

HOME_LAB

- Core Platform
  - Authentication
  - User Settings
  - Navigation
  - Module Registry
  - API
  - Notifications
- HEOS Module
- Storage Module (future)
- Network Module (future)
- Server Module (future)
- Automation Module (future)

Each module should have clear responsibilities and communicate through well-defined interfaces.

Avoid tightly coupling the HEOS implementation to the frontend.

---

# 3. MOST IMPORTANT PRODUCT REQUIREMENT: INSTALLABLE MOBILE PWA

This requirement is extremely important.

I do not want a desktop-only web dashboard that happens to work on a phone.

I want a proper mobile-first Progressive Web App (PWA) that behaves much like a native application.

I want to:

- Open the dashboard from my smartphone.
- Install it on my iPhone or Android device.
- Launch it from my home screen.
- Use it in standalone application mode.
- Access the same application from my MacBook.
- Access it remotely when I am outside my apartment, subject to secure connectivity.
- Eventually use the same application to control other Home Lab services.

The mobile experience should be treated as a primary product, not a responsive afterthought.

## PWA requirements

Implement:

- A valid web app manifest.
- Application icons in appropriate sizes.
- Standalone display mode.
- Service worker.
- Cache of static application assets.
- Proper viewport and mobile safe-area handling.
- Responsive layouts.
- Touch-friendly controls.
- Appropriate loading and error states.
- A clean installation experience.
- HTTPS in production.
- A useful offline application shell.

Do not pretend that speaker controls work offline.

The application should clearly distinguish between:

- Application available offline.
- Backend unavailable.
- Speakers unreachable.
- Backend connected but speakers offline.

The PWA should support iOS Safari's Add to Home Screen workflow and standard Android PWA installation.

Avoid unnecessary native-app complexity for the MVP.

A PWA should be sufficient unless a specific requirement genuinely needs native functionality.

---

# 4. MOBILE UX: SIMPLE, FAST, AND PRACTICAL

The mobile dashboard is probably where I will spend most of my time.

I want a very simple overview that lets me understand and control my audio system within seconds.

Do not turn the mobile application into a complicated administration panel.

## Main mobile screen

The primary screen should show:

### System status

- Home Lab backend connection.
- Network connection status.
- HEOS connection status.
- Number of discovered speakers.
- Number of active groups.

### Speaker overview

Each speaker should have a compact card containing:

- Speaker name.
- Model.
- Online/offline status.
- Current group.
- Current volume.
- Current playback state, where available.

### Group overview

Show:

- Existing groups.
- Which speakers belong to each group.
- Group leader.
- Group status.
- Group volume where available.

### Quick actions

The most important actions should be immediately accessible:

- Create group.
- Add speaker to group.
- Remove speaker from group.
- Adjust volume.
- Mute/unmute.
- Play/pause.
- Refresh device status.

Avoid requiring multiple navigation steps for everyday actions.

A possible navigation structure:

- Overview
- Speakers
- Groups
- Settings

Future modules can be added to the navigation dynamically.

## Visual direction

I want a clean, modern, understated infrastructure dashboard.

Think:

- Minimal.
- Fast.
- Dark/light theme support.
- Clean typography.
- Subtle status indicators.
- Good spacing.
- Functional rather than decorative.
- Excellent mobile usability.

Use a consistent component system.

Suggested technologies:

- React.
- Vite.
- TypeScript.
- Tailwind CSS.
- shadcn/ui.

Do not use excessive cards, gradients, animations, or decorative visualizations.

Prioritize information density and usability.

The mobile overview should be considerably simpler than the desktop administration interface.

---

# 5. SPOTIFY AND MUSIC WORKFLOW

I typically use Spotify from my phone to play music.

I do not want to replace Spotify or build a music streaming service.

The desired workflow is:

1. I open Spotify on my phone.
2. I select the appropriate HEOS speaker or available Spotify Connect target.
3. Spotify handles music playback.
4. I can open my Home Lab PWA to inspect speaker status, manage groups, and control volume or other supported playback functions.

The HEOS controller should complement Spotify rather than compete with it.

Important:

- Do not implement custom audio streaming.
- Do not attempt to download or relay Spotify audio.
- Do not assume that a PWA can directly control another installed application.
- Do not assume that Spotify Connect exposes every control through HEOS.
- Validate the actual Spotify Connect behaviour for my Denon Home models and firmware.

Potential future enhancement:

Spotify integration through officially supported Spotify APIs, OAuth, and playback-control capabilities where available.

This is explicitly outside the MVP.

---

# 6. TECHNICAL DISCOVERY: DENON HEOS

The first implementation challenge is understanding the HEOS protocol and establishing reliable communication.

Denon provides a HEOS CLI protocol.

Investigate the official HEOS CLI documentation and use it as the primary technical reference.

Relevant technologies include:

- TCP communication.
- HEOS CLI.
- SSDP / UPnP discovery.
- UDP multicast.
- JSON command responses.
- Player IDs.
- Group IDs.
- HEOS event notifications.

The standard HEOS CLI TCP port is 1255.

Investigate commands including:

- `heos://player/get_players`
- `heos://group/get_groups`

Also investigate the officially documented commands for:

- Volume management.
- Mute.
- Playback.
- Group creation.
- Group removal.
- Group membership.
- Playback state.
- Change event registration.

Do not assume that examples found online are correct for my particular speaker models or firmware.

Verify the official command format before implementation.

## Critical architectural consideration

HEOS discovery and control should be handled by the backend, not directly by browser JavaScript.

A browser cannot freely send SSDP multicast traffic or establish arbitrary raw TCP connections.

Therefore:

- The backend performs SSDP discovery.
- The backend handles HEOS TCP connections.
- The backend parses protocol responses.
- The frontend communicates with the backend through HTTP and WebSockets.

The application should ideally maintain one suitable HEOS controller connection and use the protocol's supported event mechanism.

Verify whether a single speaker can act as the controller for the other players.

Do not create unnecessary connections if the HEOS protocol already supports centralized control.

---

# 7. NETWORK ARCHITECTURE: LOCAL-FIRST, REMOTE-ACCESSIBLE

This is one of the most important design decisions.

I want the application to be accessible from anywhere, but the speakers are located on my private local network.

A remotely hosted web application cannot simply connect to private LAN IP addresses.

The architecture must explicitly account for this.

## Preferred initial architecture

Run a local Home Lab backend or agent on a device inside the same network as the HEOS speakers.

Potential hosts:

- MacBook during development.
- Raspberry Pi.
- Small Linux mini PC.
- Future dedicated home server.

Conceptually:

SMARTPHONE / MACBOOK
|
| HTTPS / WebSocket
|
HOME_LAB PWA
|
| API
|
LOCAL HOME_LAB BACKEND
|
| HEOS CLI / TCP 1255
|
DENON HOME SPEAKERS

The frontend should be served by the backend initially, keeping deployment and networking simple.

## Remote access requirement

I want to access my Home Lab dashboard from outside the apartment.

For example:

- From university.
- From another Wi-Fi network.
- While travelling.
- From a different device.

Evaluate the following options:

### Option A: VPN

Consider Tailscale or WireGuard.

This would allow my personal devices to connect securely to the Home Lab network without exposing its management interfaces publicly.

This is likely the best initial solution.

### Option B: Secure tunnel / remote gateway

For a future hosted architecture, consider an authenticated outbound tunnel.

A local Home Lab agent could maintain a secure outbound connection to a remote service.

The remote PWA could then communicate with the local agent through an authenticated gateway.

This would allow a remotely hosted dashboard to control local services without requiring the cloud server to connect directly to private network addresses.

### Option C: Publicly hosted control plane

Evaluate a hybrid architecture where:

- The PWA is hosted on a public domain.
- Authentication happens centrally.
- Local agents connect outbound.
- Commands are routed securely.
- Local devices remain private.

Do not choose a cloud-only architecture that assumes access to local speaker IP addresses.

## Security requirements

Never expose the HEOS TCP port directly to the public internet.

Never expose an unauthenticated administration API.

Use:

- Authentication.
- HTTPS.
- Secure session handling.
- Authorization.
- Restricted API access.
- Secure secrets storage.
- Rate limiting where appropriate.

Start with VPN-based remote access unless another option has a clear advantage.

---

# 8. GUEST WI-FI PROBLEM: INVESTIGATE BEFORE BUILDING

Do not immediately assume that custom discovery will solve the problem.

We need a proper network proof of concept.

First determine:

1. Can my MacBook reach the speakers?
2. Can it discover the speakers through SSDP?
3. Can it connect to TCP port 1255?
4. Can one speaker return information about the other speakers?
5. Can the speakers communicate with each other?
6. Can HEOS create a group?
7. Does the group remain functional after creation?

Possible tests:

- IP discovery.
- ARP inspection.
- SSDP multicast discovery.
- TCP connectivity tests.
- Manual speaker IP configuration.
- HEOS CLI connection.
- Grouping tests.

A TCP test can be performed with:

`nc -vz SPEAKER_IP 1255`

Interpret results carefully.

A successful connection does not prove that the entire multi-room system works.

A timeout does not conclusively prove client isolation.

## Alternative network solution

Investigate whether a private travel router can solve the problem.

For example, a GL.iNet travel router.

Possible configuration:

LANDLORD GUEST WI-FI
|
| Wi-Fi WAN / Repeater
|
PRIVATE TRAVEL ROUTER
|
+-- Smartphone
+-- Denon Home 1
+-- Denon Home 2
+-- Future Home Lab server

The objective is to have my own devices communicate freely within a private local network while using the landlord's network only for upstream internet connectivity.

Verify captive portal compatibility, upstream access restrictions, NAT behaviour, and whether the devices remain mutually reachable.

Do not assume that this configuration bypasses restrictions imposed by the upstream network.

---

# 9. PROPOSED SOFTWARE ARCHITECTURE

Keep the architecture modular but practical.

Suggested stack:

Frontend:

- React.
- TypeScript.
- Vite.
- Tailwind CSS.
- shadcn/ui.
- PWA support.

Backend:

- Node.js.
- TypeScript.
- Fastify or Express.
- WebSockets.
- HEOS protocol adapter.

Database:

- SQLite initially.

Infrastructure:

- MacBook during development.
- Linux/Raspberry Pi deployment later.
- Optional Docker support when useful.
- Tailscale for initial remote access.

Use a clean separation between:

1. Frontend.
2. API layer.
3. HEOS domain logic.
4. Network discovery.
5. Persistence.
6. Infrastructure and deployment.

Potential project structure:

home_lab/
│
├── apps/
│ ├── web/
│ │ ├── src/
│ │ │ ├── components/
│ │ │ ├── features/
│ │ │ │ └── heos/
│ │ │ ├── pages/
│ │ │ ├── hooks/
│ │ │ └── lib/
│ │ └── public/
│ │
│ └── server/
│ ├── src/
│ │ ├── api/
│ │ ├── core/
│ │ ├── modules/
│ │ │ └── heos/
│ │ ├── discovery/
│ │ ├── database/
│ │ ├── networking/
│ │ └── websocket/
│ └── tests/
│
├── packages/
│ ├── shared/
│ └── heos-client/
│
├── infrastructure/
│ ├── deployment/
│ └── documentation/
│
└── README.md

Adjust this structure as necessary based on the actual repository and development environment.

Do not create unnecessary packages or abstractions.

---

# 10. CORE HEOS DATA MODEL

Design sensible internal models for:

## Player

- Player ID.
- Name.
- Model.
- Firmware.
- IP address.
- Online status.
- Group ID.
- Volume.
- Mute state.
- Playback state.
- Last seen timestamp.

## Group

- Group ID.
- Group name, when available.
- Group leader.
- Member player IDs.
- Group state.

## Connection

- Connection status.
- Connected player.
- Last successful connection.
- Reconnection state.
- Last error.

The backend should maintain the authoritative current state.

The frontend should receive live updates through WebSockets.

Avoid unnecessary polling if HEOS supports event notifications.

Use sensible polling only as a fallback.

---

# 11. API DESIGN

Create a clean internal API.

Potential endpoints:

GET /api/health

GET /api/devices

POST /api/discovery/scan

GET /api/groups

POST /api/groups

DELETE /api/groups/:id

POST /api/devices/:id/volume

POST /api/devices/:id/mute

POST /api/devices/:id/playback

GET /api/system/status

WebSocket:

/ws

The exact endpoint contracts may change during implementation.

Use proper validation, meaningful error responses, and clear separation between HTTP requests and HEOS protocol operations.

Do not allow the frontend to send arbitrary raw HEOS commands.

The backend should expose safe, well-defined operations.

---

# 12. DEVELOPMENT ROADMAP

Build incrementally.

Do not attempt to implement the entire system in one step.

## MILESTONE 1 — Network & HEOS Proof of Concept

Highest priority.

- Investigate my network environment.
- Implement SSDP discovery.
- Support manual IP entry.
- Test TCP 1255.
- Connect to at least one Denon Home speaker.
- Execute `get_players`.
- Execute `get_groups`.
- Verify that all speakers can be identified.
- Test volume control.
- Test group creation.

Definition of Done:

A small Node.js application can identify my speakers and successfully communicate with them using the HEOS CLI.

Do not move to complex UI development before this is demonstrated.

## MILESTONE 2 — HEOS Engine

Build a reusable HEOS service.

Implement:

- Discovery.
- Connection manager.
- Protocol parser.
- Player manager.
- Group manager.
- Volume control.
- Playback controls.
- Event handling.
- Reconnection.
- Error handling.

Definition of Done:

I can create and manage speaker groups programmatically.

## MILESTONE 3 — Mobile-First PWA

Build the actual user-facing application.

Priorities:

1. Installable PWA.
2. Excellent mobile overview.
3. Device cards.
4. Group management.
5. Volume controls.
6. Playback controls.
7. Live status.
8. Responsive desktop dashboard.

Definition of Done:

I can install the application on my phone and control the HEOS system through the dashboard.

## MILESTONE 4 — Persistence & Deployment

- SQLite.
- Device persistence.
- Configuration management.
- Automatic backend startup.
- Deployment to Linux/Raspberry Pi.
- PWA installation.
- Health monitoring.
- Basic operational logs.

Definition of Done:

The system survives restarts and works without manually configuring speaker IP addresses every time.

## MILESTONE 5 — Remote Access

- Tailscale or WireGuard.
- Authentication.
- Secure HTTPS.
- Remote mobile access.
- Connection status.
- Appropriate access restrictions.

Definition of Done:

I can safely access the Home Lab dashboard when I am outside my apartment.

## MILESTONE 6 — Home Lab Expansion

Only after the HEOS module is reliable.

Prepare extension points for storage, networking, servers, and automation.

Do not implement these modules as part of the initial MVP.

---

# 13. TESTING AND RELIABILITY

I want a system that works in real-world conditions.

Include:

- Unit tests for HEOS command parsing.
- Unit tests for data models.
- Mock HEOS responses.
- Integration tests for the backend.
- Tests for reconnect behaviour.
- Tests for unavailable speakers.
- Tests for invalid commands.
- Tests for grouping and ungrouping.
- Tests for frontend state updates.

Make the HEOS client testable without actual hardware.

Do not confuse mocked functionality with real hardware integration.

Clearly label mocked data in development environments.

The application must never present fake device states as real connected devices.

---

# 14. FUTURE STORAGE AND HOME LAB MODULES

I intend to expand the system with storage and potentially a dedicated server.

Keep this future development in mind.

For example, I may eventually want:

- NAS overview.
- Disk usage.
- Storage pool health.
- Backup status.
- File server monitoring.
- Container status.
- CPU/RAM usage.
- Network throughput.
- Service availability.

The platform should eventually support multiple independent modules with a shared dashboard and navigation system.

However:

Do not build a generic enterprise-grade plugin framework now.

Use lightweight modular boundaries that allow future expansion.

Avoid premature abstraction.

---

# 15. HOW I WANT YOU TO WORK

I want you to behave as a technical development partner, not simply generate a large amount of code.

Follow these principles:

1. Analyze the existing project environment before making changes.
2. Understand the actual networking constraints.
3. Verify external protocol details against official documentation.
4. Explain important architecture decisions.
5. Prefer working vertical slices over large incomplete implementations.
6. Avoid unnecessary dependencies.
7. Write maintainable TypeScript.
8. Use proper error handling.
9. Keep secrets and credentials out of source control.
10. Document setup and deployment.
11. Provide practical terminal commands when needed.
12. Never claim that a feature works without testing or an honest qualification.
13. Distinguish between implemented, mocked, tested, and unverified functionality.
14. Avoid implementing speculative features before the MVP works.

When encountering uncertainty, investigate it and make a reasoned recommendation.

Do not ask me to repeat information already supplied in this brief.

When something cannot yet be verified, identify the exact test needed.

If multiple architectural options exist, compare them briefly and recommend one.

Keep the implementation focused on practical functionality.

---

# 16. FIRST TASK — BEGIN HERE

Before building the complete application, I want you to:

### A. Analyze the project

Inspect the existing repository, available development tools, and current project structure.

Determine whether the project should be initialized from scratch or integrated into an existing Home Lab repository.

### B. Produce an architecture proposal

Explain:

- Recommended topology.
- PWA architecture.
- Local backend/agent architecture.
- HEOS protocol integration.
- Remote access strategy.
- Network limitations.
- Security model.
- Future expansion strategy.

### C. Define the first proof of concept

Provide an exact implementation plan for validating:

- Speaker IP discovery.
- TCP port 1255.
- HEOS CLI connectivity.
- Player retrieval.
- Group retrieval.
- Group creation.

### D. Start building the first working vertical slice

Once the architecture and network assumptions are clear, implement the smallest real working component.

The first objective is NOT a beautiful frontend.

The first objective is proving that the backend can actually communicate with the Denon Home speakers.

After that, build the HEOS Engine and then the mobile-first PWA.

---

# FINAL PRODUCT VISION

I want to eventually have a personal Home Lab application that I can install on my smartphone, open from my computer, and access securely from anywhere.

It should be my central interface for managing my own infrastructure.

The first experience should be extremely simple:

I open the app.

I immediately see my Home Lab status.

I see my Denon Home speakers.

I see whether they are online.

I can create a multi-room group.

I can control volume and playback.

I continue using Spotify as my primary music application.

Later, the same platform grows to include storage, servers, networking, and other personal infrastructure.

**Build this as a real, local-first, modular Home Lab platform — starting with a reliable HEOS controller and an excellent mobile PWA.**
