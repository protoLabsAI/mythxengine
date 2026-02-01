/**
 * World Pack Import API
 *
 * POST /api/worlds/import
 * Upload a world pack JSON file to import into PayloadCMS.
 *
 * Body: JSON world pack data OR multipart form with 'file' field
 * Query params:
 *   - upsert=true: Update existing world pack instead of skipping
 *   - packId=xxx: Override the pack ID (create as new)
 *   - status=draft|published: Set status (default: published)
 */

import { NextRequest, NextResponse } from 'next/server'
import { getPayload } from 'payload'
import { z } from 'zod'
import config from '@payload-config'
import {
  importWorldPackFromJson,
  type ImportOptions,
} from '@/lib/world-pack-importer'

// Query params schema
const ImportQuerySchema = z.object({
  upsert: z.enum(['true', 'false']).optional().transform(v => v === 'true'),
  packId: z.string().min(1).optional(),
  status: z.enum(['draft', 'published', 'generating']).optional().default('published'),
})

export async function POST(req: NextRequest) {
  try {
    // Validate query params
    const queryParams = {
      upsert: req.nextUrl.searchParams.get('upsert') ?? undefined,
      packId: req.nextUrl.searchParams.get('packId') ?? undefined,
      status: req.nextUrl.searchParams.get('status') ?? undefined,
    }

    const queryResult = ImportQuerySchema.safeParse(queryParams)
    if (!queryResult.success) {
      return NextResponse.json(
        {
          error: 'Invalid query parameters',
          details: queryResult.error.format(),
        },
        { status: 400 }
      )
    }

    const { upsert, packId, status } = queryResult.data

    const payload = await getPayload({ config })

    const options: ImportOptions = {
      upsert,
      overridePackId: packId,
      status,
    }

    // Get JSON content - handle both raw JSON and multipart form
    let jsonString: string

    const contentType = req.headers.get('content-type') || ''

    if (contentType.includes('multipart/form-data')) {
      // Handle file upload
      const formData = await req.formData()
      const file = formData.get('file')

      if (!file || !(file instanceof File)) {
        return NextResponse.json(
          { error: 'No file provided. Use form field "file".' },
          { status: 400 }
        )
      }

      if (!file.name.endsWith('.json')) {
        return NextResponse.json(
          { error: 'File must be a .json file' },
          { status: 400 }
        )
      }

      jsonString = await file.text()
    } else {
      // Handle raw JSON body
      jsonString = await req.text()
    }

    if (!jsonString.trim()) {
      return NextResponse.json(
        { error: 'Empty request body' },
        { status: 400 }
      )
    }

    // Import the world pack
    const result = await importWorldPackFromJson(payload, jsonString, options)

    if (!result.success) {
      return NextResponse.json(
        {
          error: result.error,
          packId: result.packId,
        },
        { status: 400 }
      )
    }

    return NextResponse.json({
      success: true,
      packId: result.packId,
      action: result.action,
      message:
        result.action === 'created'
          ? `World pack "${result.packId}" imported successfully`
          : result.action === 'updated'
            ? `World pack "${result.packId}" updated successfully`
            : `World pack "${result.packId}" already exists (use ?upsert=true to update)`,
    })
  } catch (err) {
    console.error('World pack import error:', err)
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Import failed' },
      { status: 500 }
    )
  }
}

/**
 * GET /api/worlds/import
 * Returns usage instructions
 */
export async function GET() {
  return NextResponse.json({
    endpoint: '/api/worlds/import',
    method: 'POST',
    description: 'Import a world pack JSON file into PayloadCMS',
    usage: {
      'Raw JSON': {
        contentType: 'application/json',
        body: '{ "meta": { "id": "...", "name": "..." }, ... }',
      },
      'File Upload': {
        contentType: 'multipart/form-data',
        body: 'Form field "file" with .json file',
      },
    },
    queryParams: {
      upsert: 'true to update existing world pack (default: false)',
      packId: 'Override the pack ID from the file',
      status: 'draft | published (default: published)',
    },
    examples: {
      curl: {
        rawJson: 'curl -X POST http://localhost:3000/api/worlds/import -H "Content-Type: application/json" -d @world.json',
        fileUpload: 'curl -X POST http://localhost:3000/api/worlds/import -F "file=@world.json"',
        withUpsert: 'curl -X POST "http://localhost:3000/api/worlds/import?upsert=true" -d @world.json',
      },
    },
  })
}
