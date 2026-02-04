/**
 * Media Collection
 *
 * Handles file uploads for character portraits, world images, etc.
 */
import type { CollectionConfig } from 'payload'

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
  ],
}
