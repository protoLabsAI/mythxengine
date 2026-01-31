/**
 * PayloadCMS Configuration
 *
 * Main Payload configuration for rpg-mcp web app.
 * Provides admin UI at /admin and REST/GraphQL APIs.
 */
import { mongooseAdapter } from '@payloadcms/db-mongodb'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import path from 'path'
import { buildConfig } from 'payload'
import { fileURLToPath } from 'url'
import sharp from 'sharp'

// Collections
import { Users } from './collections/Users'
import { Sessions } from './collections/Sessions'
import { Characters } from './collections/Characters'
import { Worlds } from './collections/Worlds'
import { Messages } from './collections/Messages'
import { Media } from './collections/Media'

const filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(filename)

export default buildConfig({
  admin: {
    user: Users.slug,
    importMap: {
      baseDir: path.resolve(dirname),
    },
    meta: {
      titleSuffix: '- RPG MCP',
    },
  },
  collections: [Users, Sessions, Characters, Worlds, Messages, Media],
  editor: lexicalEditor(),
  secret: process.env.PAYLOAD_SECRET || 'CHANGE_ME_IN_PRODUCTION_MIN_32_CHARS',
  typescript: {
    outputFile: path.resolve(dirname, 'payload-types.ts'),
  },
  db: mongooseAdapter({
    url: process.env.MONGODB_URI || 'mongodb://localhost:27017/rpg-mcp',
  }),
  sharp,
  plugins: [],
})
