# Langfuse Setup Guide

Langfuse is an open-source LLM observability platform that provides prompt management, tracing, and analytics. This guide covers setting up Langfuse for the RPG MCP project.

## Why Langfuse?

- **Prompt Versioning**: Track changes to prompts over time
- **A/B Testing**: Test different prompt versions in production
- **Tracing**: See full execution traces with latency and token usage
- **Analytics**: Understand prompt performance and costs
- **Collaboration**: Team members can edit prompts without code changes

## Account Setup

### 1. Create Account

1. Go to [cloud.langfuse.com](https://cloud.langfuse.com)
2. Sign up with GitHub, Google, or email
3. Create a new organization (or join an existing one)

### 2. Create Project

1. Click "New Project"
2. Name it `rpg-mcp` (or your preferred name)
3. Note your project ID for reference

### 3. Get API Keys

1. Go to Project Settings → API Keys
2. Create a new API key pair
3. Save both keys securely:
   - **Public Key**: `pk-lf-...` (safe to expose in client-side code)
   - **Secret Key**: `sk-lf-...` (keep secret, server-side only)

## Environment Configuration

### Local Development

Create a `.env` file in the project root (already in `.gitignore`):

```bash
# .env
LANGFUSE_PUBLIC_KEY=pk-lf-xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx
LANGFUSE_SECRET_KEY=sk-lf-xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx
LANGFUSE_BASE_URL=https://cloud.langfuse.com  # Optional, this is default
```

### CI/CD

Add these as secrets in your CI/CD platform:

**GitHub Actions:**
```yaml
env:
  LANGFUSE_PUBLIC_KEY: ${{ secrets.LANGFUSE_PUBLIC_KEY }}
  LANGFUSE_SECRET_KEY: ${{ secrets.LANGFUSE_SECRET_KEY }}
```

**Vercel/Netlify:**
Add in project settings under Environment Variables.

## Uploading Prompts

### Manual Upload (Recommended for Initial Setup)

1. Go to Langfuse Dashboard → Prompts
2. Click "New Prompt"
3. Configure the prompt:
   - **Name**: `RPG MCP World Creator System`
   - **Type**: Text
   - **Labels**: `production`
   - **Tags**: `rpg-mcp`, `world-creator`
4. Paste content from `src/raw/world-creator/system.md`
5. Save

Repeat for each prompt:
- `RPG MCP World Creator System`
- `RPG MCP Seed Review`
- `RPG MCP Game Master System`
- `RPG MCP Action Resolution`
- `RPG MCP Combat Narration`
- `RPG MCP Tone Guide`

### Programmatic Upload (Optional)

You can use the Langfuse API to upload prompts programmatically:

```typescript
import { Langfuse } from 'langfuse';
import { readFileSync } from 'fs';

const langfuse = new Langfuse({
  publicKey: process.env.LANGFUSE_PUBLIC_KEY,
  secretKey: process.env.LANGFUSE_SECRET_KEY,
});

// Upload a prompt
await langfuse.createPrompt({
  name: 'RPG MCP World Creator System',
  prompt: readFileSync('src/raw/world-creator/system.md', 'utf-8'),
  labels: ['production'],
  tags: ['rpg-mcp', 'world-creator'],
});
```

## Verifying Setup

### 1. Run Codegen

```bash
cd packages/prompts
pnpm run codegen
```

If Langfuse is configured correctly, you'll see:
```
🔄 Generating prompt types...
📝 Found 6 prompts
   - RPG MCP World Creator System
   - RPG MCP Seed Review
   ...
✅ Generated src/generated/prompt-names.ts
```

If credentials are missing:
```
⚠️  Langfuse credentials not found, using default prompt list
```

### 2. Test Prompt Loading

```bash
pnpm run test:prompt
```

### 3. Check Langfuse Dashboard

After running any code that uses `executeTrackedPrompt`, you should see traces appear in the Langfuse dashboard under "Traces".

## Self-Hosted Langfuse (Optional)

For teams requiring data sovereignty or air-gapped environments:

### Docker Compose

```yaml
version: '3.8'
services:
  langfuse:
    image: langfuse/langfuse:latest
    ports:
      - "3000:3000"
    environment:
      - DATABASE_URL=postgresql://postgres:postgres@db:5432/langfuse
      - NEXTAUTH_SECRET=your-secret-here
      - NEXTAUTH_URL=http://localhost:3000
    depends_on:
      - db

  db:
    image: postgres:15
    environment:
      - POSTGRES_USER=postgres
      - POSTGRES_PASSWORD=postgres
      - POSTGRES_DB=langfuse
    volumes:
      - postgres_data:/var/lib/postgresql/data

volumes:
  postgres_data:
```

Then update your environment:
```bash
LANGFUSE_BASE_URL=http://localhost:3000
```

## Troubleshooting

### "Prompt not found in Langfuse"

1. Check the prompt name matches exactly (case-sensitive)
2. Verify the prompt has `production` label
3. Check API keys are correct

### "Failed to fetch prompt from Langfuse"

1. Check network connectivity
2. Verify `LANGFUSE_BASE_URL` is correct
3. Check API key permissions

### Traces not appearing

1. Ensure `flushAsync()` is called (done automatically by executor)
2. Check for errors in console
3. Verify secret key has write permissions

## Security Best Practices

1. **Never commit API keys** to version control
2. **Use environment variables** for all credentials
3. **Rotate keys** periodically
4. **Use separate keys** for development and production
5. **Limit key permissions** to only what's needed
