# Kanso — Personal OS

Minimalist, fast, Dark Mode Personal OS (PWA-ready) engineered around two principles:
1. **Strict Workspace Isolation** between **Work** (`#3B82F6`) and **Personal** (`#10B981`) life.
2. **Zero-Friction Quick Capture** into a single workspace-scoped Inbox with offline queue support.

## Tech Stack
- **Framework:** Next.js 16 (App Router) + React 19 + TypeScript
- **Styling:** Tailwind CSS v4 + Lucide Icons + Inter font
- **Database & ORM:** PostgreSQL (Supabase / local) + Prisma ORM
- **Validation & Tests:** Zod + Vitest

## Core Features
- **Workspace Switcher & Dynamic Theme (`Alt+1` / `Alt+2`):** Instant accent shift and strict server-side data isolation across projects, notes, inbox items, tasks, search, and exports.
- **Smart Quick Capture Bar (`Cmd/Ctrl + Enter`):** Supports inline `#Project`, `@09:00-10:30`, `!today`, `!tomorrow`, `!nextweek`, `!daily`, and `!weekly`, plus an IndexedDB offline queue that auto-syncs when reconnected.
- **Today Dashboard (`/`):** 2-column asymmetric layout with Drag-and-Drop Time Blocks, Priority Tasks, due dates & overdue badges, recurring tasks (`daily` / `weekly`), linked note chips, Pinned/Recent notes, and an integrated **Focus Timer**.
- **3-Pane Inbox Triage & Markdown Editor (`/inbox`, `/notes`):** Write / Split / Preview modes, interactive clickable checkboxes in Preview, `/` Slash Commands, `[[Wiki-Links]]`, Move to Project, Link to Task, Pin, and Delete.
- **Global Command Palette (`Cmd/Ctrl + K`):** Workspace-isolated PostgreSQL Full-Text Search (`tsvector`) with match highlighting and full keyboard navigation.
- **PWA & Privacy:** Installable PWA (`manifest.json`, PNG icons, Web Share Target `/share`, mobile bottom nav), Markdown `.zip` backup export per workspace, and optional single-user passcode lock (`KANSO_PASSCODE`).

## Local Setup
```bash
cp .env.example .env
# Fill in DATABASE_URL and DIRECT_URL (Supabase or local PostgreSQL)
npm install
npm run db:push
npm run db:seed
npm run dev
```

## Deploying to Vercel
1. Import the `BramastaDP/Kanso` repository in Vercel.
2. Add Environment Variables:
   - `DATABASE_URL` — Supabase Transaction Pooler (`:6543?pgbouncer=true`)
   - `DIRECT_URL` — Supabase Session Pooler (`:5432`)
   - `KANSO_PASSCODE` — Your private unlock passcode
   - `KANSO_AUTH_SECRET` — Random 32+ character signing secret
3. Deploy — `postinstall` & `build` automatically run `prisma generate && next build`.

## Scripts
- `npm run dev` — Start development server
- `npm run build` — Generate Prisma Client & build production bundle
- `npm run lint` — Run ESLint
- `npm test` — Run Vitest suite
- `npm run db:push` / `npm run db:seed` — Sync schema & seed sample workspaces
