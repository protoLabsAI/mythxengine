/**
 * World Pack Importer
 *
 * Reusable logic for importing world packs into PayloadCMS.
 * Used by migration script and API endpoint.
 */

import type { Payload } from 'payload'

/**
 * World pack file structure - matches WorldContentPack from @rpg-mcp/types
 */
export interface WorldPackFile {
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

export interface ImportResult {
  success: boolean
  packId: string
  action: 'created' | 'updated' | 'skipped'
  error?: string
}

export interface ImportOptions {
  /** If true, update existing world pack instead of skipping */
  upsert?: boolean
  /** Override the pack ID (useful for creating new versions) */
  overridePackId?: string
  /** Set status (default: 'published') */
  status?: 'draft' | 'published' | 'generating'
}

/**
 * Validate world pack structure
 */
export function validateWorldPack(data: unknown): { valid: boolean; error?: string } {
  if (!data || typeof data !== 'object') {
    return { valid: false, error: 'Invalid JSON: expected object' }
  }

  const pack = data as Record<string, unknown>

  if (!pack.meta || typeof pack.meta !== 'object') {
    return { valid: false, error: 'Missing or invalid "meta" field' }
  }

  const meta = pack.meta as Record<string, unknown>

  if (!meta.id || typeof meta.id !== 'string') {
    return { valid: false, error: 'Missing or invalid "meta.id" field' }
  }

  if (!meta.name || typeof meta.name !== 'string') {
    return { valid: false, error: 'Missing or invalid "meta.name" field' }
  }

  return { valid: true }
}

/**
 * Import a world pack into PayloadCMS
 */
export async function importWorldPack(
  payload: Payload,
  data: WorldPackFile,
  options: ImportOptions = {}
): Promise<ImportResult> {
  const { upsert = false, overridePackId, status = 'published' } = options
  const packId = overridePackId || data.meta.id

  try {
    // Check if world pack already exists
    const existing = await payload.find({
      collection: 'worlds',
      where: { packId: { equals: packId } },
      limit: 1,
    })

    if (existing.docs.length > 0) {
      if (!upsert) {
        return { success: true, packId, action: 'skipped' }
      }

      // Update existing
      await payload.update({
        collection: 'worlds',
        id: existing.docs[0].id,
        data: {
          name: data.meta.name,
          tagline: data.meta.tagline,
          tier: data.meta.tier || 'medium',
          aesthetic: data.aesthetic,
          settings: data.settings,
          compiled: data,
          status,
          generationPhase: 'complete',
          generationProgress: 100,
        },
      })

      return { success: true, packId, action: 'updated' }
    }

    // Create new world pack (createdAt set by collection hook)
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
        status,
        generationPhase: 'complete',
        generationProgress: 100,
      },
    })

    return { success: true, packId, action: 'created' }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error'
    return { success: false, packId, action: 'skipped', error: message }
  }
}

/**
 * Parse and import world pack from JSON string
 */
export async function importWorldPackFromJson(
  payload: Payload,
  jsonString: string,
  options: ImportOptions = {}
): Promise<ImportResult> {
  // Parse JSON
  let data: unknown
  try {
    data = JSON.parse(jsonString)
  } catch {
    return {
      success: false,
      packId: 'unknown',
      action: 'skipped',
      error: 'Invalid JSON',
    }
  }

  // Validate structure
  const validation = validateWorldPack(data)
  if (!validation.valid) {
    return {
      success: false,
      packId: 'unknown',
      action: 'skipped',
      error: validation.error,
    }
  }

  // Import
  return importWorldPack(payload, data as WorldPackFile, options)
}
