/**
 * Migration Script: JSON Files to PayloadCMS
 *
 * Migrates existing JSON-based session and world pack files to PayloadCMS.
 *
 * Usage:
 *   pnpm tsx src/scripts/migrate-json-to-payload.ts
 *
 * Options:
 *   --dry-run    Preview what would be migrated without making changes
 *   --data-dir   Custom data directory (default: ../../data)
 */

import 'dotenv/config'
import fs from 'fs/promises'
import path from 'path'
import { getPayload } from 'payload'
import config from '../payload.config'

/**
 * Session file structure - matches SessionState from @rpg-mcp/types
 */
interface SessionFile {
  metadata: {
    id: string
    name: string
    createdAt: string
    updatedAt: string
  }
  rng: { seed: number; cursor: number }
  seq: number
  characters: Record<string, unknown>
  npcs: Record<string, unknown>
  enemies: Record<string, unknown>
  combat: unknown | null
  notes: unknown[]
  flags: string[]
  worldState: Record<string, unknown>
  gameTime: { day: number; hour: number; minute: number }
  deadlines: unknown[]
  worldPackId?: string
}

interface WorldPackFile {
  meta: {
    id: string
    name: string
    tagline?: string
    tier?: string
    [key: string]: unknown
  }
  aesthetic?: unknown
  settings?: unknown
  archetypes?: unknown[]
  monsters?: unknown[]
  items?: unknown[]
  encounters?: unknown[]
  locations?: unknown[]
  npcs?: unknown[]
  narrative?: unknown
  situations?: unknown[]
  arcs?: unknown[]
}

async function migrateSessionFile(
  payload: Awaited<ReturnType<typeof getPayload>>,
  filePath: string,
  dryRun: boolean
): Promise<{ success: boolean; sessionId: string; error?: string }> {
  const content = await fs.readFile(filePath, 'utf-8')
  const data: SessionFile = JSON.parse(content)

  // Session ID is in metadata.id
  const sessionId = data.metadata?.id

  if (!sessionId) {
    console.log(`  Skipping file - no metadata.id found: ${path.basename(filePath)}`)
    return { success: false, sessionId: 'unknown', error: 'No metadata.id' }
  }

  console.log(`  Processing session: ${sessionId}`)

  if (dryRun) {
    console.log(`    [DRY RUN] Would create session with ${Object.keys(data.characters || {}).length} characters`)
    return { success: true, sessionId }
  }

  try {
    // Check if session already exists
    const existing = await payload.find({
      collection: 'sessions',
      where: { sessionId: { equals: sessionId } },
      limit: 1,
    })

    if (existing.docs.length > 0) {
      console.log(`    Skipping - session already exists`)
      return { success: true, sessionId }
    }

    // Create the session
    await payload.create({
      collection: 'sessions',
      data: {
        sessionId,
        worldPackId: data.worldPackId || undefined,
        state: data,
        status: 'active',
        seq: data.seq || 1,
        gameTime: data.gameTime,
        metadata: {
          createdAt: data.metadata?.createdAt ? new Date(data.metadata.createdAt) : new Date(),
          totalToolCalls: 0,
        },
      },
    })

    console.log(`    Created session successfully`)
    return { success: true, sessionId }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error'
    console.error(`    Error: ${message}`)
    return { success: false, sessionId, error: message }
  }
}

async function migrateWorldPackFile(
  payload: Awaited<ReturnType<typeof getPayload>>,
  filePath: string,
  dryRun: boolean
): Promise<{ success: boolean; packId: string; error?: string }> {
  const content = await fs.readFile(filePath, 'utf-8')
  const data: WorldPackFile = JSON.parse(content)
  const packId = data.meta.id

  console.log(`  Processing world pack: ${packId}`)

  if (dryRun) {
    console.log(`    [DRY RUN] Would create world pack "${data.meta.name}"`)
    return { success: true, packId }
  }

  try {
    // Check if world pack already exists
    const existing = await payload.find({
      collection: 'worlds',
      where: { packId: { equals: packId } },
      limit: 1,
    })

    if (existing.docs.length > 0) {
      console.log(`    Skipping - world pack already exists`)
      return { success: true, packId }
    }

    // Create the world pack
    await payload.create({
      collection: 'worlds',
      data: {
        packId,
        name: data.meta.name,
        tagline: data.meta.tagline,
        tier: data.meta.tier || 'medium',
        aesthetic: data.aesthetic,
        settings: data.settings,
        compiled: data,
        status: 'published',
        generationPhase: 'complete',
        generationProgress: 100,
        createdAt: new Date(),
      },
    })

    console.log(`    Created world pack successfully`)
    return { success: true, packId }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error'
    console.error(`    Error: ${message}`)
    return { success: false, packId, error: message }
  }
}

async function main() {
  const args = process.argv.slice(2)
  const dryRun = args.includes('--dry-run')
  const dataDirArg = args.find((a) => a.startsWith('--data-dir='))
  const dataDir = dataDirArg
    ? dataDirArg.split('=')[1]
    : path.resolve(__dirname, '../../../../data')

  console.log('=== JSON to PayloadCMS Migration ===')
  console.log(`Data directory: ${dataDir}`)
  console.log(`Dry run: ${dryRun}`)
  console.log('')

  // Initialize Payload
  console.log('Initializing Payload...')
  const payload = await getPayload({ config })
  console.log('Payload initialized')
  console.log('')

  const results = {
    sessions: { migrated: 0, skipped: 0, failed: 0 },
    worlds: { migrated: 0, skipped: 0, failed: 0 },
  }

  // Migrate sessions
  console.log('Migrating sessions...')
  try {
    const files = await fs.readdir(dataDir)
    const sessionFiles = files.filter((f) => f.endsWith('.session.json'))

    if (sessionFiles.length === 0) {
      console.log('  No session files found')
    }

    for (const file of sessionFiles) {
      const filePath = path.join(dataDir, file)
      const result = await migrateSessionFile(payload, filePath, dryRun)

      if (result.success) {
        results.sessions.migrated++
      } else {
        results.sessions.failed++
      }
    }
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
      console.error('Error reading data directory:', err)
    } else {
      console.log('  Data directory not found, skipping sessions')
    }
  }
  console.log('')

  // Migrate world packs
  console.log('Migrating world packs...')
  const worldsDir = path.join(dataDir, 'worlds')
  try {
    const files = await fs.readdir(worldsDir)
    const worldFiles = files.filter((f) => f.endsWith('.world.json'))

    if (worldFiles.length === 0) {
      console.log('  No world pack files found')
    }

    for (const file of worldFiles) {
      const filePath = path.join(worldsDir, file)
      const result = await migrateWorldPackFile(payload, filePath, dryRun)

      if (result.success) {
        results.worlds.migrated++
      } else {
        results.worlds.failed++
      }
    }
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
      console.error('Error reading worlds directory:', err)
    } else {
      console.log('  Worlds directory not found, skipping')
    }
  }
  console.log('')

  // Print summary
  console.log('=== Migration Summary ===')
  console.log(`Sessions: ${results.sessions.migrated} migrated, ${results.sessions.failed} failed`)
  console.log(`Worlds: ${results.worlds.migrated} migrated, ${results.worlds.failed} failed`)

  if (dryRun) {
    console.log('')
    console.log('This was a dry run. Run without --dry-run to perform the migration.')
  }

  process.exit(results.sessions.failed + results.worlds.failed > 0 ? 1 : 0)
}

main().catch((err) => {
  console.error('Migration failed:', err)
  process.exit(1)
})
