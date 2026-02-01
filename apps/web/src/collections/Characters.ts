/**
 * Characters Collection
 *
 * Stores character data including sheet, inventory, conditions.
 * Characters are linked to sessions and optionally to archetypes from world packs.
 */
import type { CollectionConfig } from 'payload'

export const Characters: CollectionConfig = {
  slug: 'characters',
  admin: {
    useAsTitle: 'name',
    defaultColumns: ['name', 'sessionId', 'archetypeId', 'isPlayer', 'updatedAt'],
    group: 'Game',
  },
  // TODO: Production - restrict to session participants and owners
  access: {
    read: () => true,
    create: () => true,
    update: () => true,
    delete: () => true,
  },
  fields: [
    {
      name: 'characterId',
      type: 'text',
      required: true,
      unique: true,
      index: true,
      admin: {
        description: 'Unique character identifier',
      },
    },
    {
      name: 'sessionId',
      type: 'text',
      required: true,
      index: true,
      admin: {
        description: 'Session this character belongs to',
      },
    },
    {
      name: 'name',
      type: 'text',
      required: true,
    },
    {
      name: 'archetypeId',
      type: 'text',
      admin: {
        description: 'Reference to archetype in world pack',
      },
    },
    // Character sheet as JSON blob
    {
      name: 'sheet',
      type: 'json',
      required: true,
      defaultValue: {
        hp: { current: 10, max: 10 },
        abilities: {},
        inventory: [],
        conditions: [],
        flags: [],
      },
      admin: {
        description: 'Character sheet: HP, abilities, inventory, conditions, flags',
      },
    },
    {
      name: 'portrait',
      type: 'upload',
      relationTo: 'media',
      admin: {
        description: 'Character portrait image',
      },
    },
    {
      name: 'isPlayer',
      type: 'checkbox',
      defaultValue: false,
      admin: {
        description: 'Whether this is a player character (vs NPC)',
      },
    },
    {
      name: 'playerId',
      type: 'text',
      admin: {
        description: 'Player ID if this is a player character',
        condition: (data) => data.isPlayer,
      },
    },
    {
      name: 'aiPersona',
      type: 'textarea',
      admin: {
        description: 'AI personality prompt for AI-controlled characters',
        condition: (data) => !data.isPlayer,
      },
    },
  ],
}
