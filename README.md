# LeadTrack – Smart Lead Management & Performance Tracking PWA

Multi-role CRM Progressive Web Application built for **Bluconn Internship Project**, designed **Android-first** with full tablet and desktop responsiveness.

## Stack
- **Frontend:** React 19, TypeScript (strict mode), HTML5, CSS3, React Router v7, Vite
- **UI & Charts:** Lucide React, Recharts
- **Backend:** Supabase (Auth, PostgreSQL, Row Level Security, Atomic RPCs) — schema & RLS in `supabase/migrations/`
- **PWA:** Web App Manifest (`public/manifest.webmanifest`), PNG/SVG icons, Service Worker (`public/sw.js`), Offline fallback (`public/offline.html`), Safe offline sync queue

## Demo Accounts (Local Browser Mode when `.env.local` is unconfigured)
Password for all demo accounts: **`LeadTrack@123`**
- Master Admin: `admin@leadtrack.demo`
- Development Officer (Team North): `rajesh.do@leadtrack.demo`
- Development Officer (Team South): `meera.do@leadtrack.demo`
- Agent (Team North): `arjun.agent@leadtrack.demo`
- Agent (Team South): `vikram.agent@leadtrack.demo`

## Scripts
```bash
npm install
npm run dev        # Development server
npm run typecheck  # Strict TypeScript check
npm test           # Vitest unit & RBAC rule tests
npm run build      # Production build (dist/)
```

## Documentation
- [REQUIREMENTS_TRACEABILITY_MATRIX.md](./REQUIREMENTS_TRACEABILITY_MATRIX.md)
- [DATABASE_ERD.md](./DATABASE_ERD.md)
- [DEPLOYMENT.md](./DEPLOYMENT.md)
