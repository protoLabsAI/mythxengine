/**
 * Users Collection
 *
 * Handles authentication and basic user roles for the admin interface.
 * Anonymous sessions are supported - no login required for gameplay.
 */
import type { CollectionConfig } from 'payload'

export const Users: CollectionConfig = {
  slug: 'users',
  admin: {
    useAsTitle: 'email',
    defaultColumns: ['email', 'roles', 'createdAt'],
  },
  auth: true,
  access: {
    read: ({ req }) => Boolean(req.user),
    create: ({ req }) => {
      // Allow first user creation (for initial setup)
      // After that, only admins can create
      return true // Simplify for now, add admin check later
    },
    update: ({ req }) => Boolean(req.user),
    delete: ({ req }) =>
      Boolean(req.user?.roles?.includes('admin')),
  },
  fields: [
    {
      name: 'roles',
      type: 'select',
      hasMany: true,
      required: true,
      defaultValue: ['player'],
      saveToJWT: true,
      options: [
        { label: 'Admin', value: 'admin' },
        { label: 'GM', value: 'gm' },
        { label: 'Player', value: 'player' },
      ],
    },
  ],
}
