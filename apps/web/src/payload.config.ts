/**
 * PayloadCMS Configuration
 *
 * Main Payload configuration for rpg-mcp web app.
 * Provides admin UI at /admin and REST/GraphQL APIs.
 */
import { sqliteAdapter } from "@payloadcms/db-sqlite";
import { lexicalEditor } from "@payloadcms/richtext-lexical";
import path from "path";
import { buildConfig } from "payload";
import { fileURLToPath } from "url";
import sharp from "sharp";

// Collections
import { Users } from "./collections/Users";
import { Sessions } from "./collections/Sessions";
import { Characters } from "./collections/Characters";
import { Worlds } from "./collections/Worlds";
import { Messages } from "./collections/Messages";
import { Media } from "./collections/Media";
import { PushSubscriptions } from "./collections/PushSubscriptions";

const filename = fileURLToPath(import.meta.url);
const dirname = path.dirname(filename);

// Fail fast if PAYLOAD_SECRET is missing in production
const getPayloadSecret = (): string => {
  const secret = process.env.PAYLOAD_SECRET;
  if (secret) return secret;

  if (process.env.NODE_ENV === "production") {
    throw new Error("PAYLOAD_SECRET environment variable is required in production");
  }

  // Dev-only fallback
  console.warn("[Payload] Using default secret - set PAYLOAD_SECRET for production");
  return "DEV_ONLY_SECRET_CHANGE_IN_PRODUCTION";
};

export default buildConfig({
  admin: {
    user: Users.slug,
    importMap: {
      baseDir: path.resolve(dirname),
    },
    meta: {
      titleSuffix: "- MythxEngine",
    },
  },
  collections: [Users, Sessions, Characters, Worlds, Messages, Media, PushSubscriptions],
  editor: lexicalEditor(),
  secret: getPayloadSecret(),
  typescript: {
    outputFile: path.resolve(dirname, "payload-types.ts"),
  },
  db: sqliteAdapter({
    client: {
      url: process.env.DB_PATH || "file:./data/mythx.db",
    },
  }),
  sharp,
  plugins: [],
});
