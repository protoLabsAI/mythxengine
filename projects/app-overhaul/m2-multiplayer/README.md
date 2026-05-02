# M2: Multiplayer

**Status**: ⏳ Pending M1 completion
**Duration**: 3-4 weeks
**Dependencies**: M1 must be complete
**Parallel Work**: Phases can run in sequence only

---

## Overview

M2 enables Jackbox-style couch multiplayer where players use phones as controllers and a TV/monitor displays the shared view. This transforms MythxEngine from solo-only to a social game night experience.

### Success Metric

**Definition of Done**: 3+ players can join a session via phone QR scan, play simultaneously with real-time sync, and complete a 1-hour adventure together.

---

## Phases

| Phase | File                                                         | Duration | Sequential Dependency |
| ----- | ------------------------------------------------------------ | -------- | --------------------- |
| 1     | [phase-1-phone-view.md](./phase-1-phone-view.md)             | 2 weeks  | M1 complete           |
| 2     | [phase-2-dual-screen-sync.md](./phase-2-dual-screen-sync.md) | 1 week   | Phase 1               |
| 3     | [phase-3-qr-code-sharing.md](./phase-3-qr-code-sharing.md)   | 1 week   | Phase 2               |
| 4     | [phase-4-chat-system.md](./phase-4-chat-system.md)           | 1 week   | Phase 2 (optional)    |

**Critical Path**: Phase 1 → Phase 2 → Phase 3 (Phase 4 is optional)

---

## Why Sequential

Unlike M1 where phases could parallelize, M2 **must** be sequential:

```
Can't build dual-screen sync without phone view existing first
Can't test QR join flow without dual-screen working
Can't test chat without multiple devices connected
```

---

## Key Features

### Phone View (Phase 1)

- Mobile-optimized player interface
- Touch-friendly action buttons
- Swipe navigation
- Portrait orientation

### Dual-Screen Sync (Phase 2)

- WebSocket real-time updates
- Shared view on TV
- Player views on phones
- State consistency across devices

### QR Code Sharing (Phase 3)

- Session QR code generation
- Local network discovery
- Auth token security
- "Add Player" flow

### Chat System (Phase 4)

- Party channel (all players)
- GM channel (announcements)
- Whisper channel (private)
- OOC channel (out-of-character)

---

## Success Criteria

M2 is **complete** when:

- [ ] 3+ players join via QR scan successfully
- [ ] Phone + TV stay in sync during combat
- [ ] Players can take actions on phones, see results on TV
- [ ] Chat channels work (party/gm/whisper)
- [ ] Network interruptions handle gracefully
- [ ] WebSocket reconnects automatically

---

## Outputs for M3

M2 provides these foundations for M3 (Desktop):

- ✅ Multi-device architecture tested
- ✅ WebSocket infrastructure stable
- ✅ Local network discovery working
- ✅ Session sharing patterns proven
- ✅ QR code generation ready for desktop

---

**Next Milestone**: M3 desktop was retired — desktop now ships via Tauri (PR #214)
