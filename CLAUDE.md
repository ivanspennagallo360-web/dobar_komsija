# Dobar Komšija

## Tech stack
- **Next.js 16.4.6** (App Router, Turbopack), React 19.3, TypeScript (strict)
- **Supabase**: Postgres database and part of the backend
- **Supabase MCP**: connected with full read-write permissions (not read-only). Anything run through it changes the real project.
- **Tailwind CSS v4**: the only UI/styling tool, with no component library. Theme is configured in `app/globals.css` (`@theme`). There is no `tailwind.config.js`.
- Package manager: **npm**
-**git** is not being used, so do not ever mention any git action, command or anything related to that

## Commands
- `npm run dev`: dev server
- `npm run build`: production build
- `npm run lint`: ESLint

## Project notes
- `cacheComponents` and `partialPrefetching` are enabled in `next.config.ts`, so check the caching docs before fetching data.
- Next.js 16 renamed Middleware to **Proxy** (`proxy.ts`).
- Import alias `@/*` maps to the project root.

## Project Description

Always read this file @PROJECT_DESCRIPTION.md

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
