# SkillMirror Firestore Security Specification (Phase 0)

## 1. Data Invariants
1. **Strict Ownership**: Every student subcollection document under `/users/{userId}/...` MUST belong to `request.auth.uid == userId` and carry a matching `userId == request.auth.uid` field that is immutable after creation.
2. **Non-Escalatable Roles**: Newly created `/users/{userId}` documents MUST force `role == 'student'` and forbid self-assignment of `role == 'admin'`. Users can NEVER create, modify, or delete `/adminUsers/{userId}` records unless already verified as the bootstrapped owner (`anjalisinhabanka1@gmail.com` with `email_verified == true`) or an existing verified admin in `/adminUsers`.
3. **Catalog Integrity**: Public catalog collections (`/skills`, `/careerCategories`, `/careers`, `/learningResources`) are read-only for students and unauthenticated visitors, and writable ONLY by verified administrators (`isAdmin()`).
4. **Master Gate Relational Sync**: Every `/users/{userId}/studyTasks/{taskId}` document MUST reference an existing `/users/{userId}/studyPlans/{planId}` belonging to the same user (`exists(...)` / `existsAfter(...)`).
5. **Temporal Integrity & Bounded Payloads**: `createdAt` is immutable and equals `request.time` on create; `updatedAt` equals `request.time` on create and update. All string fields enforce `.size()` limits, all arrays enforce `.size() <= MAX`, and all document IDs enforce `isValidId()`.
6. **PII Isolation**: `/users/{userId}` and `/users/{userId}/profiles/{profileId}` contain PII (`email`, `cgpaOrPercentage`, academic details) and strictly deny `get`/`list` to non-owners (only `isOwner(userId)` or `isAdmin()` may read `/users/{userId}`, while subcollection personal data is restricted strictly to `isOwner(userId)`).

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Privilege Escalation on Registration**: `POST /users/{uid}` with `{ role: "admin" }` -> **MUST DENY**.
2. **Admin Registry Self-Grant**: `POST /adminUsers/{uid}` by non-admin student -> **MUST DENY**.
3. **Email Spoofing Attack**: Request with unverified email matching bootstrapped admin (`email_verified: false`) -> **MUST DENY**.
4. **Cross-Student PII Read**: Student B reads `/users/{studentA}/profiles/main` -> **MUST DENY**.
5. **Cross-Student Skill Write**: Student B writes `/users/{studentA}/studentSkills/sql` with `userId: studentA` -> **MUST DENY**.
6. **Catalog Tampering by Student**: Authenticated student attempts `POST /careers/fake-role` -> **MUST DENY**.
7. **Shadow Field Injection**: Student updates `/users/{uid}/profiles/main` adding undeclared key `isVerified: true` -> **MUST DENY** via `hasOnly()`.
8. **Invalid ID Poisoning**: Creating `/users/{uid}/projects/../../evil` or 500-char ID -> **MUST DENY** via `isValidId()`.
9. **Orphaned Study Task**: Creating `/users/{uid}/studyTasks/{taskId}` pointing to nonexistent `planId` -> **MUST DENY** via `exists()/existsAfter()`.
10. **Immutable Field Overwrite**: Updating `/users/{uid}/studyPlans/{planId}` changing `createdAt` or `userId` -> **MUST DENY**.
11. **Terminal State Bypass**: Updating a `studyPlans/{planId}` document whose `status` is already `'completed'` without admin override -> **MUST DENY**.
12. **Unbounded Array / Type Poisoning**: Writing `techStack` with > 15 items or non-string first element, or `proficiency: 99` -> **MUST DENY**.

## 3. Personalized Career Platform Subcollections (Phase 2)
All new student subcollections live strictly under `/users/{userId}/...`, enforce `isOwner(userId)` read/write isolation, immutable `userId`/`createdAt`, bounded fields, and strict `hasOnly()` allowlists:
- `/users/{userId}/careerPreferences/{prefId}` (`prefId == 'main'`): stores `selectedCareerId`, `shortlistedCareerIds` (<= 8), `portfolioTagline`, `portfolioPublicSummary`, `careerHistory` (<= 10).
- `/users/{userId}/projectBlueprints/{blueprintId}`: stores career-aligned project blueprints with immutable `careerId`, milestone lists (<= 12), difficulty/status enums, and optional `linkedProjectId`.
- `/users/{userId}/jobApplications/{appId}`: stores student-tracked jobs & internships with status enum (`Saved | Applied | Assessment | Interview | Offer | Rejected`), immutable core job identifiers after create, and `http(s)`-validated `applyUrl`.
- `/users/{userId}/resumes/{resumeId}`: stores grounded ATS resume drafts with bounded entries (`projects`, `certifications`, `experienceEntries`, `skillsSummary`) and `lastTargetJd`.
- `/users/{userId}/mockInterviews/{interviewId}`: stores adaptive mock interview questions, responses, rubric breakdown, overall score (`0..100` or `null`), strengths, improvements, and drill plan.
- `/users/{userId}/studyTasks/{taskId}`: optionally stores `phase` strictly from the 7 canonical roadmap phases (`Foundations`, `Core Technical Skills`, `Practical Projects`, `Portfolio`, `ATS Resume`, `Mock Interviews`, `Job Preparation`).

