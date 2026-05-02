# M4: Polish & Launch

**Status**: ⏳ Pending M3 completion
**Duration**: 2-3 weeks
**Dependencies**: M3 must be complete
**Parallel Work**: Most phases can run simultaneously

---

## Overview

M4 prepares MythxEngine for public launch with demo experience, marketing pages, content, and launch checklist. This is the **go-to-market** milestone.

### Success Metric

**Definition of Done**: Public can discover, try demo, purchase, download, and play MythxEngine successfully. All launch blockers resolved.

---

## Phases

| Phase | File                                                         | Duration | Can Parallelize |
| ----- | ------------------------------------------------------------ | -------- | --------------- |
| 1     | [phase-1-demo-experience.md](./phase-1-demo-experience.md)   | 1 week   | Phase 2, 3, 4   |
| 2     | [phase-2-marketing-pages.md](./phase-2-marketing-pages.md)   | 1 week   | Phase 1, 3, 4   |
| 3     | [phase-3-content-creation.md](./phase-3-content-creation.md) | Ongoing  | Phase 1, 2, 4   |
| 4     | [phase-4-launch-prep.md](./phase-4-launch-prep.md)           | 1 week   | Phase 1, 2, 3   |

**All phases can run in parallel** - different skillsets

---

## Phase Summaries

### Phase 1: Demo Experience (1 week)

**Goal**: Hosted demo on our servers for try-before-buy

**Deliverables**:

- Prebuilt world: "The Dragon's Hoard"
- Pre-made character
- AI party members auto-join
- Time-limited session (15-30 min)
- Purchase CTA at end
- /demo route

**Owner**: Game Designer + Developer

---

### Phase 2: Marketing Pages (1 week)

**Goal**: Public-facing website for discovery and conversion

**Deliverables**:

- Landing page (hero, features, demo CTA)
- Pricing page (tiers, comparison)
- Download page (platform links)
- About page (team, vision)
- Docs (getting started, FAQ)

**Owner**: Designer + Copywriter

---

### Phase 3: Content Creation (Ongoing)

**Goal**: Blog posts, tutorials, showcases to drive traffic

**Deliverables**:

- Dev blog integration (Payload CMS)
- Tutorial videos (gameplay, world creation)
- World showcase gallery
- Community guidelines
- Social media assets

**Owner**: Content Creator

---

### Phase 4: Launch Prep (1 week)

**Goal**: Final checklist, legal, analytics, support

**Deliverables**:

- Legal docs (ToS, Privacy, EULA)
- Analytics integration (Plausible/privacy-respecting)
- Crash reporting (Sentry)
- Support system (Discord + email)
- Launch checklist 100%

**Owner**: Project Manager + Legal

---

## Success Criteria

M4 is **complete** when:

**Demo**:

- [ ] Demo world is playable by strangers
- [ ] Demo converts to downloads >15%
- [ ] Demo session completes in 15-30 min

**Marketing**:

- [ ] Landing page loads <3s
- [ ] Pricing page clear and compelling
- [ ] Download links work for all platforms
- [ ] Docs answer common questions

**Content**:

- [ ] 5+ blog posts published
- [ ] 2+ tutorial videos recorded
- [ ] World showcase has 10+ entries

**Launch**:

- [ ] Legal docs reviewed and approved
- [ ] Analytics tracking opt-in consent
- [ ] Crash reporting configured
- [ ] Support channels staffed
- [ ] Launch checklist 100% green

---

## Launch Checklist

### Technical

- [ ] Desktop app installs on all platforms
- [ ] License validation works
- [ ] Auto-updates configured
- [ ] No critical bugs (P0/P1)
- [ ] Performance meets targets
- [ ] WebSocket stable under load

### Legal & Compliance

- [ ] Privacy Policy published
- [ ] Terms of Service published
- [ ] EULA included in installer
- [ ] GDPR compliance verified
- [ ] Cookie consent implemented
- [ ] Age verification (if needed)

### Marketing & Sales

- [ ] Landing page live
- [ ] Pricing page live
- [ ] Payment provider configured (Gumroad/LemonSqueezy)
- [ ] Download links functional
- [ ] Social media accounts created
- [ ] Press kit available

### Support

- [ ] Discord server set up
- [ ] Email support configured
- [ ] FAQ published
- [ ] Bug report form live
- [ ] Feature request tracking

### Analytics & Monitoring

- [ ] Analytics installed (privacy-respecting)
- [ ] Crash reporting configured
- [ ] Performance monitoring
- [ ] Uptime monitoring (for demo server)
- [ ] Conversion funnel tracking

### Content

- [ ] 5+ blog posts published
- [ ] Tutorial videos uploaded
- [ ] World showcase populated
- [ ] Community guidelines published
- [ ] Social media content calendar

---

## Launch Risks

| Risk                                 | Probability | Impact | Mitigation                               |
| ------------------------------------ | ----------- | ------ | ---------------------------------------- |
| Demo server overloaded on launch day | MEDIUM      | HIGH   | CDN caching, rate limiting, scaling plan |
| Critical bug discovered post-launch  | MEDIUM      | HIGH   | Hotfix pipeline ready, rollback plan     |
| Payment provider issues              | LOW         | HIGH   | Test transactions, backup provider       |
| Poor conversion rate                 | MEDIUM      | MEDIUM | A/B test landing page, iterate on demo   |
| Support overwhelmed                  | MEDIUM      | MEDIUM | Auto-responses, Discord community help   |

---

## Workstream Assignments

| Workstream             | Owner           | Phases  | Duration |
| ---------------------- | --------------- | ------- | -------- |
| **Demo World Design**  | Game Designer   | Phase 1 | 1 week   |
| **Web Development**    | Frontend Dev    | Phase 2 | 1 week   |
| **Content Production** | Content Creator | Phase 3 | Ongoing  |
| **Launch Operations**  | PM + DevOps     | Phase 4 | 1 week   |

---

## Post-Launch (M5?)

After M4 completes, consider:

- **M5: Community Features** - Marketplace, creator tools
- **M6: Mobile App** - Native iOS/Android for players
- **M7: Advanced Features** - Voice, video, VTT integration

---

## Optional Enhancements (Defer if needed)

These were in the original PRD but can be post-launch:

- [ ] Loot reveal system (from `projects/loot-reveal-system/`)
- [ ] Audio/sound system (music, SFX, TTS)
- [ ] Accessibility features (screen reader, colorblind, etc.)
- [ ] Localization (i18n infrastructure)
- [ ] Community marketplace
- [ ] Self-hosted image generation (ComfyUI)

---

**Milestone Complete**: Launch! 🚀

---

## Related Documents

- **Vision**: `docs/dev/app-overhaul-prd.md`
- **Gap Analysis**: PRD Section "Gaps & Considerations" (lines 1120-1343)
