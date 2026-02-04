/**
 * Media Collection
 *
 * Handles file uploads for character portraits, world images, etc.
 */
import type { CollectionConfig } from 'payload'

/**
 * Entity types that can have associated images
 */
const ENTITY_TYPES: Array<{ label: string; value: string }> = [
  { label: 'World', value: 'world' },
  { label: 'Archetype', value: 'archetype' },
  { label: 'NPC', value: 'npc' },
  { label: 'Monster', value: 'monster' },
  { label: 'Location', value: 'location' },
  { label: 'Item', value: 'item' },
  { label: 'Encounter', value: 'encounter' },
  { label: 'Faction', value: 'faction' },
]

/**
 * Image roles for different visual contexts
 */
const IMAGE_ROLES: Array<{ label: string; value: string }> = [
  { label: 'Portrait', value: 'portrait' },
  { label: 'Full Body', value: 'fullBody' },
  { label: 'Icon', value: 'icon' },
  { label: 'Banner', value: 'banner' },
  { label: 'Scene', value: 'scene' },
  { label: 'Token', value: 'token' },
]

export const Media: CollectionConfig = {
  slug: 'media',
  admin: {
    useAsTitle: 'filename',
    group: 'System',
  },
  // TODO: Production - require auth for create/update/delete (prevent spam)
  access: {
    read: () => true,
    create: () => true,
    update: () => true,
    delete: () => true,
  },
  upload: {
    staticDir: 'media',
    mimeTypes: ['image/*', 'audio/*'],
    imageSizes: [
      {
        name: 'thumbnail',
        width: 150,
        height: 150,
        position: 'centre',
      },
      {
        name: 'card',
        width: 300,
        height: 300,
        position: 'centre',
      },
      {
        name: 'portrait',
        width: 400,
        height: 600,
        position: 'centre',
      },
      {
        name: 'banner',
        width: 1200,
        height: 400,
        position: 'centre',
      },
      {
        name: 'scene',
        width: 1024,
        height: 1024,
        position: 'centre',
      },
    ],
  },
  fields: [
    {
      name: 'alt',
      type: 'text',
      admin: {
        description: 'Alt text for accessibility',
      },
    },
    {
      name: 'caption',
      type: 'text',
      admin: {
        description: 'Image caption',
      },
    },
    // Session/Character context (for player-generated content)
    {
      name: 'sessionId',
      type: 'text',
      admin: {
        description: 'Associated game session ID (for generated images)',
      },
      index: true,
    },
    {
      name: 'characterId',
      type: 'text',
      admin: {
        description: 'Associated character ID (for character portraits)',
      },
      index: true,
    },
    // World Pack entity context
    {
      name: 'worldPackId',
      type: 'text',
      admin: {
        description: 'Associated world pack ID',
      },
      index: true,
    },
    {
      name: 'entityType',
      type: 'select',
      options: ENTITY_TYPES,
      admin: {
        description: 'Type of world pack entity this image represents',
      },
      index: true,
    },
    {
      name: 'entityId',
      type: 'text',
      admin: {
        description: 'ID of the entity within the world pack',
      },
      index: true,
    },
    {
      name: 'imageRole',
      type: 'select',
      options: IMAGE_ROLES,
      admin: {
        description: 'Role/purpose of this image (portrait, scene, icon, etc.)',
      },
      index: true,
    },
    // Generation metadata
    {
      name: 'generationPrompt',
      type: 'textarea',
      admin: {
        description: 'Prompt used to generate this image (for regeneration)',
      },
    },
    {
      name: 'generationSeed',
      type: 'number',
      admin: {
        description: 'Seed used for generation (for reproducibility)',
      },
    },
  ],
}
