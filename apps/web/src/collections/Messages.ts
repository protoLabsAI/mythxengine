/**
 * Messages Collection
 *
 * Stores chat messages for session history and replay.
 * Messages are indexed by sessionId for efficient querying.
 */
import type { CollectionConfig } from 'payload'

export const Messages: CollectionConfig = {
  slug: 'messages',
  admin: {
    useAsTitle: 'text',
    defaultColumns: ['sessionId', 'actorId', 'type', 'timestamp'],
    group: 'Game',
  },
  // TODO: Production - scope to session participants, restrict update/delete
  access: {
    read: () => true,
    create: () => true,
    update: () => true,
    delete: () => true,
  },
  fields: [
    {
      name: 'sessionId',
      type: 'text',
      required: true,
      index: true,
      admin: {
        description: 'Session this message belongs to',
      },
    },
    {
      name: 'actorId',
      type: 'text',
      required: true,
      admin: {
        description: 'Who sent the message (player ID, character ID, or "gm")',
      },
    },
    {
      name: 'text',
      type: 'textarea',
      required: true,
    },
    {
      name: 'type',
      type: 'select',
      required: true,
      defaultValue: 'roleplay',
      options: [
        { label: 'Roleplay', value: 'roleplay' },
        { label: 'Narrative', value: 'narrative' },
        { label: 'NPC', value: 'npc' },
        { label: 'System', value: 'system' },
        { label: 'OOC', value: 'ooc' },
      ],
    },
    {
      name: 'timestamp',
      type: 'date',
      required: true,
      defaultValue: () => new Date(),
      admin: {
        date: {
          displayFormat: 'yyyy-MM-dd HH:mm:ss',
        },
      },
    },
    // Optional metadata
    {
      name: 'metadata',
      type: 'json',
      admin: {
        description: 'Additional message metadata (dice rolls, etc.)',
      },
    },
  ],
}
