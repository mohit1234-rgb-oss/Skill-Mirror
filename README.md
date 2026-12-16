# SkillMirror

**AI-Assisted Career, Skill-Gap and Personalized Study Planning Platform**

SkillMirror helps engineering students (initially designed for MIT Academy of Engineering — MITAOE, Maharashtra, India, and adaptable across universities) connect their current skills, coursework, and projects to structured engineering careers, transparent skill-gap diagnostics, verified learning resources, and weekly study schedules.

> **Disclaimer**: SkillMirror is an independent student-oriented platform (not officially affiliated with MITAOE). Alignment scores are deterministic estimates derived from user-supplied ratings and catalog requirements, and never guarantee employment, internships, or placements.

---

## Architecture

- **Frontend**: React 19, TypeScript, React Router, Tailwind CSS v4 (`Plus Jakarta Sans`, `DM Sans`, `JetBrains Mono`).
- **Authentication & Primary Document Store**: Firebase Authentication (Google Sign-In + Email/Password + Password Reset) and Cloud Firestore (`firebase-applet-config.json`, `asia-south1`) protected by `firestore.rules`.
- **Relational Store (Analytics & AI Logs)**: Cloud SQL PostgreSQL via Drizzle ORM (`src/db/schema.ts`, `src/db/repository.ts`).
- **Backend Server**: Express + TypeScript (`server.ts`, `server/routes.ts`) with Firebase Admin ID token verification (`server/middleware/auth.ts`) and Zod request validation.
- **AI Assistant**: Server-side `@google/genai` (`ai.interactions.create`, `gemini-4-hydrogen`) with strict JSON schema validation, per-user rate limiting, and deterministic fallback when `GEMINI_API_KEY` is absent.

## Key Modules

1. **Deterministic Career Matching (`src/shared/matching.ts`)**: `70% Required Skills + 15% Preferred Skills + 10% Interests & Domains + 5% Academic & Projects`. Separates `Unassessed` skills from `Beginner (1)`.
2. **Prerequisite-Aware Skill-Gap Analysis (`src/shared/skillGap.ts`)**: Computes gap size, priority tiers, unmet prerequisites, and ordered learning steps.
3. **Capacity-Capped Study Planner (`src/shared/studyPlanner.ts`)**: Generates weekly schedules matching daily hours and available weekdays, with task editing, reordering, and progress logging.
4. **Administrator Console (`/admin`)**: Owner-controlled role (`anjalisinhabanka1@gmail.com` or `adminUsers/{uid}`) for seeding the default 18 careers, 38 skills, and verified resources to Firestore, managing catalog entries, and administering roles.

## Verification & Commands

- Type check: `npm run lint`
- Production build: `npm run build`
- Deterministic engine unit tests: `npx tsx --test src/shared/engine.test.ts`
- Firestore security rules lint & unit tests: `npx eslint firestore.rules && npx tsx --test firestore.rules.test.ts`
- Start production server: `npm start`
