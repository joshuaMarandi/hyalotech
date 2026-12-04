# Hyalotech web dashboard

Next.js (App Router), TypeScript strict, Tailwind CSS, shadcn/ui (Radix), next-intl,
Supabase SSR auth, TanStack Query, React Hook Form and Zod.

```bash
cp .env.example .env.local   # fill in NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY
npm install
npm run dev                  # http://localhost:3000
npm run check                # lint, typecheck, project rule check
npm run build && npm start   # production (standalone server)
```

Add UI components only through the shadcn CLI: `npx shadcn@latest add <name>`.
After adding, run `npm run check:rules`: generated components must not add
blur, gradients or shadows above `shadow-sm`.

| Path | Purpose |
|---|---|
| `src/app/(auth)` | Sign-in |
| `src/app/(app)` | Signed-in shell: sidebar, topbar, pages |
| `src/app/api/v1` | Versioned API |
| `src/components/ui` | shadcn/ui components |
| `src/components/layout` | Sidebar, topbar, command palette, language switch |
| `src/components/shared` | Page header, empty state, status badge, form error |
| `src/lib/navigation.ts` | Menu tree with permission module keys |
| `src/lib/validation.ts` | Zod schemas shared by client and server |
| `src/messages` | `en.json`, `sw.json` |
