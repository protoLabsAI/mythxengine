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
    create: ({ req: _req }) => {
      // Allow first user creation (for initial setup)
      // After that, only admins can create
      // TODO: Production - check if any users exist, then require admin
      return true
    },
    update: ({ req, id }) => {
      // Users can update themselves, admins can update anyone
      if (!req.user) return false
      if (req.user.roles?.includes('admin')) return true
      return req.user.id === id
    },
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
      // Only admins can modify roles - prevents privilege escalation
      access: {
        update: ({ req }) => Boolean(req.user?.roles?.includes('admin')),
      },
    },
  ],
}
