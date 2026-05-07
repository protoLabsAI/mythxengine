# Staging Rebuild & Redeploy

How to update the local staging stack (the demo at `localhost:3002` and `demo.mythxengine.com`) after PRs land on `main`.

## TL;DR

```bash
git -C /home/josh/dev/mythxengine pull --ff-only origin main
docker compose \
  -f /home/josh/dev/mythxengine/docker-compose.staging.yml \
  --env-file /home/josh/dev/mythxengine/.env.staging \
  --profile tunnel up -d --build
```

Verify:

```bash
docker images mythxengine-web | head -2          # CREATED should be < 1 min
docker ps --filter name=mythx-staging            # all "Up", web "(healthy)"
curl -sf -o /dev/null -w "HTTP %{http_code}\n" http://localhost:3002/
```

## Stack layout

`docker-compose.staging.yml` defines three services:

| Container                | Image                                        | Port  | Purpose                               |
| ------------------------ | -------------------------------------------- | ----- | ------------------------------------- |
| `mythx-staging-web`      | `mythxengine-web:staging` (built from local) | 3002  | Next.js app (Bun runtime)             |
| `mythx-staging-tunnel`   | `cloudflare/cloudflared`                     | —     | Exposes web on `demo.mythxengine.com` |
| `mythx-staging-imagegen` | `mythx-imagegen-bridge`                      | 18791 | Stable Diffusion sidecar (separate)   |

The `tunnel` profile is opt-in via `--profile tunnel`. Without it, only the web container starts on `localhost:3002`.

## Standard flow

1. **Pull main**

   ```bash
   git -C /home/josh/dev/mythxengine pull --ff-only origin main
   ```

2. **Rebuild + restart** — `up -d --build` re-runs the Dockerfile, swaps the container, and keeps the data volume:

   ```bash
   docker compose \
     -f /home/josh/dev/mythxengine/docker-compose.staging.yml \
     --env-file /home/josh/dev/mythxengine/.env.staging \
     --profile tunnel up -d --build
   ```

   Build takes ~5 min cold, ~2 min warm. Run in the background and check back when it returns.

3. **Verify**
   - Image age: `docker images mythxengine-web` → CREATED should be seconds, not hours.
   - Container health: `docker ps --filter name=mythx-staging` → all `Up`, web `(healthy)`.
   - HTTP: `curl -I http://localhost:3002/` → `HTTP/1.1 200`.
   - Tunnel: hit `demo.mythxengine.com` from a browser if you used `--profile tunnel`.
   - Server log: `docker logs mythx-staging-web --tail 10` → expect `Ready on http://0.0.0.0:3000`, `WebSocket server listening`, `Database: /data/mythx.db`, `[Service-WS] Service connected: imagegen`.

## Convenience wrapper

`scripts/staging.sh` wraps the compose command with env-file bootstrapping and arg passthrough:

```bash
./scripts/staging.sh                    # web only
./scripts/staging.sh --profile tunnel   # + Cloudflare tunnel
./scripts/staging.sh --profile imagegen # + imagegen sidecar
./scripts/staging.sh --no-build         # skip docker build (reuse cached image)
```

Note: the script's `--no-build` path can stall if a stale `docker compose up --build` is still running from a previous session. Use `up -d` directly if you hit that — see _Common pitfalls_.

## Common pitfalls

### "Cannot find module '@mythxengine/types'" during Docker build

**Symptom:** `pnpm turbo build --filter @mythxengine/web...` fails inside the Dockerfile with TS errors saying `engine` (or any downstream package) cannot find `@mythxengine/types`. Local `pnpm build` works fine.

**Cause:** TypeScript `composite: true` packages emit `tsconfig.tsbuildinfo` files. If those buildinfo files are copied into the Docker context but the matching `dist/` folders are excluded by `.dockerignore`, `tsc` reads the buildinfo and decides "already built — nothing to emit", producing zero output and breaking dependents.

**Fix:** ensure `.dockerignore` excludes both:

```
**/dist/
**/*.tsbuildinfo
```

We added this 2026-05-06; if you see this error after pulling, check that the `**/*.tsbuildinfo` line is still present.

### "No space left on device" / `.claude.json` corruption

**Symptom:** Container suddenly throws auth errors or "configuration file is corrupted" on what should be valid JSON. Manual writes to small files in `/home/automaker/` (or similar tmpfs-mounted home) succeed visually but get truncated.

**Cause:** A `tmpfs` mount with a small cap (e.g. 64M) fills up — usually with `~/.npm/_cacache`. Subsequent writes silently truncate.

**Fix on the host (ava):**

```bash
docker exec automaker-server df -h /home/automaker          # confirm 100% full
docker exec automaker-server find /home/automaker/.npm/_cacache -mindepth 1 -delete
```

This is a protomaker-side issue tracked in [protoLabsAI/protoMaker#3564](https://github.com/protoLabsAI/protoMaker/issues/3564). The mythxengine staging stack does not use a tmpfs cap and isn't affected; this only bites the automaker container.

### Stale `docker compose up --build` zombies

**Symptom:** Triggering a fresh rebuild produces no output and the image timestamp doesn't advance. `ps -ef | grep docker.*compose` shows multiple `up --build` processes running, some hours or days old.

**Cause:** A previous interactive `up --build` (without `-d`) was orphaned. It still holds the docker daemon lock for the project, blocking new builds.

**Fix:**

```bash
ps -ef | grep "docker.*compose.*staging" | grep -v grep   # identify PIDs
kill -9 <pid>...                                          # force-kill
# then rebuild
```

Always use `up -d --build` for staging (detached). Never run interactive `up --build` and Ctrl-C out of it — the orphaned process keeps the project lock.

### `up --build` succeeds but image hasn't refreshed

**Symptom:** Build completes, but `docker images mythxengine-web` still shows the old image age.

**Cause:** Compose detected no Dockerfile or context change (the `.dockerignore` already filters `node_modules/`, `.next/`, `dist/`, etc. — which means the build context hash doesn't change just because source files did, IF the changed files happen to match an ignore pattern). Or the build was cached at every layer.

**Fix:** force-recreate explicitly:

```bash
docker compose -f docker-compose.staging.yml --env-file .env.staging \
  --profile tunnel up -d --force-recreate --build
```

In practice this is rare — normal source changes invalidate the `COPY . .` layer and rebuild.

## When to wipe data

The web container mounts `/data` (sqlite + sessions + worlds) from a docker-managed volume `mythx-staging-data`. Rebuilds preserve it. To wipe:

```bash
docker compose -f docker-compose.staging.yml --env-file .env.staging --profile tunnel down -v
```

`-v` removes the data volume. Then `up -d --build` recreates an empty one. Use sparingly — this destroys all sessions and generated worlds in staging.

## Tunnel + DNS

The Cloudflare tunnel runs `cloudflared` with a credential file at `.env.staging`'s `CLOUDFLARE_TUNNEL_TOKEN`. Routes are configured in the Cloudflare dashboard (`demo.mythxengine.com → http://web:3000`). Restarting the tunnel container is rarely necessary; if `demo.mythxengine.com` 502s, check:

1. `docker logs mythx-staging-tunnel --tail 20`
2. The web container is `(healthy)` on `localhost:3002`
3. Cloudflare dashboard shows the tunnel as "active"
