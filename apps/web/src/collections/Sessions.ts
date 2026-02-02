/**
 * Sessions Collection
 *
 * Stores game session state. Each session represents an active or paused game.
 * State is stored as a JSON blob matching the SessionState type from @rpg-mcp/types.
 *
 * Features:
 * - Optimistic locking via seq field
 * - Event bus integration via afterChange hook
 * - Full session state persistence
 */
import type { CollectionConfig } from 'payload'
import { getEventBus, Channels, EventTypes } from '../server/eventBus'

export const Sessions: CollectionConfig = {
  slug: 'sessions',
  admin: {
    useAsTitle: 'sessionId',
    defaultColumns: ['sessionId', 'worldPackId', 'status', 'seq', 'updatedAt'],
    group: 'Game',
  },
  // TODO: Production - add auth and scope to session ownership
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
      unique: true,
      index: true,
      admin: {
        description: 'Unique session identifier (UUID)',
      },
    },
    {
      name: 'name',
      type: 'text',
      admin: {
        description: 'Display name for the session',
      },
    },
    {
      name: 'worldPackId',
      type: 'text',
      index: true,
      admin: {
        description: 'ID of the linked world pack',
      },
    },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'active',
      options: [
        { label: 'Active', value: 'active' },
        { label: 'Paused', value: 'paused' },
        { label: 'Completed', value: 'completed' },
      ],
    },
    // Optimistic locking
    {
      name: 'seq',
      type: 'number',
      required: true,
      defaultValue: 1,
      index: true,
      admin: {
        description: 'Sequence number for optimistic locking (increments on each update)',
      },
    },
    // Full session state blob
    {
      name: 'state',
      type: 'json',
      required: true,
      defaultValue: {},
      admin: {
        description: 'Complete SessionState from @rpg-mcp/types',
      },
    },
    // Game time
    {
      name: 'gameTime',
      type: 'group',
      fields: [
        { name: 'day', type: 'number', defaultValue: 1 },
        { name: 'hour', type: 'number', defaultValue: 6 },
        { name: 'minute', type: 'number', defaultValue: 0 },
      ],
    },
    // Metadata
    {
      name: 'metadata',
      type: 'group',
      fields: [
        {
          name: 'createdAt',
          type: 'date',
          admin: { readOnly: true },
        },
        {
          name: 'lastToolCall',
          type: 'date',
        },
        {
          name: 'totalToolCalls',
          type: 'number',
          defaultValue: 0,
        },
      ],
    },
  ],
  hooks: {
    beforeChange: [
      ({ data, operation, originalDoc }) => {
        if (!data.metadata) data.metadata = {}
        if (operation === 'create') {
          data.metadata.createdAt = new Date()
        }
        if (operation === 'update' && originalDoc) {
          // Optimistic locking: if client provides seq, validate it matches
          if (data.seq !== undefined && data.seq !== originalDoc.seq) {
            throw new Error(
              `Optimistic lock conflict: expected seq=${originalDoc.seq}, got seq=${data.seq}. ` +
              'Reload and retry.'
            )
          }
          // Increment seq for next update
          data.seq = (originalDoc.seq || 0) + 1
        }
        return data
      },
    ],
    afterChange: [
      async ({ doc }) => {
        // Publish state update to event bus
        try {
          const eventBus = getEventBus()
          eventBus.publish(Channels.state(doc.sessionId), {
            id: `state_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
            type: EventTypes.STATE_UPDATE,
            channel: Channels.state(doc.sessionId),
            timestamp: Date.now(),
            source: { type: 'server' },
            sessionId: doc.sessionId,
            payload: { session: doc },
          })
        } catch (err) {
          // Don't fail the operation if event bus fails
          console.error('[Sessions] Failed to publish event:', err)
        }
      },
    ],
  },
}
