/**
 * Worlds Collection
 *
 * Stores world packs (generated worlds) including all content.
 * Tracks generation status and progress for real-time UI updates.
 *
 * Generation phases:
 * - idle: No generation in progress
 * - seed: Creating world foundation
 * - wave1: Generating core content (archetypes, monsters, items, etc.)
 * - wave2: Generating narrative elements (situations, arcs)
 * - assembly: Combining into final pack
 * - complete: Generation finished successfully
 * - error: Generation failed
 */
import type { CollectionConfig } from 'payload'
import { getEventBus, Channels, EventTypes } from '../server/eventBus'

const PHASE_MESSAGES: Record<string, string> = {
  idle: 'Waiting to start...',
  seed: 'Creating world foundation...',
  wave1: 'Generating core content...',
  wave2: 'Building narrative elements...',
  assembly: 'Assembling world pack...',
  complete: 'World generation complete!',
  error: 'Generation failed',
}

export const Worlds: CollectionConfig = {
  slug: 'worlds',
  admin: {
    useAsTitle: 'name',
    defaultColumns: ['name', 'packId', 'generationPhase', 'status', 'updatedAt'],
    group: 'Game',
  },
  // TODO: Production - restrict write access to authenticated users
  access: {
    read: () => true,
    create: () => true,
    update: () => true,
    delete: () => true,
  },
  fields: [
    {
      name: 'packId',
      type: 'text',
      required: true,
      unique: true,
      index: true,
      admin: {
        description: 'Unique world pack identifier',
      },
    },
    {
      name: 'name',
      type: 'text',
      required: true,
      admin: {
        description: 'World name',
      },
    },
    {
      name: 'tagline',
      type: 'text',
      admin: {
        description: 'Short description of the world',
      },
    },
    {
      name: 'campaignSeed',
      type: 'textarea',
      admin: {
        description: 'Original prompt used to generate this world',
      },
    },
    {
      name: 'tier',
      type: 'select',
      defaultValue: 'medium',
      options: [
        { label: 'Small', value: 'small' },
        { label: 'Medium', value: 'medium' },
        { label: 'Large', value: 'large' },
      ],
      admin: {
        description: 'World content tier/size',
      },
    },
    // Aesthetic settings
    {
      name: 'aesthetic',
      type: 'json',
      defaultValue: {},
      admin: {
        description: 'Visual style, tone, themes, inspirations',
      },
    },
    // Game settings
    {
      name: 'settings',
      type: 'json',
      defaultValue: {},
      admin: {
        description: 'Lethality, magic level, technology level',
      },
    },
    // Compiled world pack data
    {
      name: 'compiled',
      type: 'json',
      admin: {
        description: 'Full WorldContentPack data (archetypes, monsters, items, etc.)',
      },
    },
    {
      name: 'checksum',
      type: 'text',
      admin: {
        description: 'SHA256 integrity hash of compiled data',
      },
    },
    // Status fields
    {
      name: 'status',
      type: 'select',
      defaultValue: 'generating',
      options: [
        { label: 'Generating', value: 'generating' },
        { label: 'Draft', value: 'draft' },
        { label: 'Published', value: 'published' },
      ],
    },
    {
      name: 'generationPhase',
      type: 'select',
      defaultValue: 'idle',
      options: [
        { label: 'Idle', value: 'idle' },
        { label: 'Seed', value: 'seed' },
        { label: 'Wave 1', value: 'wave1' },
        { label: 'Wave 2', value: 'wave2' },
        { label: 'Assembly', value: 'assembly' },
        { label: 'Complete', value: 'complete' },
        { label: 'Error', value: 'error' },
      ],
      admin: {
        description: 'Current generation phase',
      },
    },
    {
      name: 'generationProgress',
      type: 'number',
      defaultValue: 0,
      min: 0,
      max: 100,
      admin: {
        description: 'Generation progress percentage (0-100)',
      },
    },
    {
      name: 'generationError',
      type: 'textarea',
      admin: {
        description: 'Error message if generation failed',
        condition: (data) => data.generationPhase === 'error',
      },
    },
    // Metadata
    {
      name: 'createdAt',
      type: 'date',
      admin: { readOnly: true },
    },
  ],
  hooks: {
    beforeChange: [
      ({ data, operation }) => {
        if (operation === 'create') {
          data.createdAt = new Date()
        }
        return data
      },
    ],
    afterChange: [
      async ({ doc }) => {
        // Publish world gen progress updates when phase changes
        if (doc.generationPhase && doc.generationPhase !== 'idle') {
          try {
            const eventBus = getEventBus()
            eventBus.publish(Channels.worldGen(doc.packId), {
              id: `worldgen_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
              type: EventTypes.WORLDGEN_PROGRESS,
              channel: Channels.worldGen(doc.packId),
              timestamp: Date.now(),
              source: { type: 'server' },
              payload: {
                phase: doc.generationPhase,
                progress: doc.generationProgress || 0,
                message: PHASE_MESSAGES[doc.generationPhase] || 'Processing...',
                worldId: doc.packId,
                error: doc.generationError,
              },
            })
          } catch (err) {
            console.error('[Worlds] Failed to publish event:', err)
          }
        }
      },
    ],
  },
}
