import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const rulesText = fs.readFileSync(new URL('./firestore.rules', import.meta.url), 'utf8');

test('firestore.rules enforces global default deny and Eight Pillars primitives', () => {
  assert.match(rulesText, /rules_version = '2';/);
  assert.match(rulesText, /match \/\{document=\*\*\} \{\s*allow read, write: if false;/);
  assert.match(rulesText, /function isValidId\(id\)/);
  assert.match(rulesText, /request\.auth\.token\.email_verified == true/);
  assert.match(rulesText, /affectedKeys\(\)\.hasOnly\(/);
  assert.match(rulesText, /existsAfter\(\/databases\/\$\(database\)\/documents\/users\/\$\(userId\)\/studyPlans\//);
  assert.match(rulesText, /getAfter\(\/databases\/\$\(database\)\/documents\/users\/\$\(userId\)\/studyPlans\/\$\(incoming\(\)\.planId\)\)\.data\.status != 'completed'/);
  assert.match(rulesText, /get\(\/databases\/\$\(database\)\/documents\/users\/\$\(userId\)\/studyPlans\/\$\(existing\(\)\.planId\)\)\.data\.status != 'completed'/);
  assert.match(rulesText, /!existsAfter\(\/databases\/\$\(database\)\/documents\/users\/\$\(userId\)\/studyPlans\/\$\(existing\(\)\.planId\)\)/);
  assert.match(rulesText, /incoming\(\)\.role == 'student' \|\| isAdmin\(\)/);
  assert.match(rulesText, /existing\(\)\.status != 'completed'/);
});

test('firestore.rules covers every collection in firebase-blueprint.json', () => {
  const blueprint = JSON.parse(fs.readFileSync(new URL('./firebase-blueprint.json', import.meta.url), 'utf8')) as {
    firestore: Record<string, unknown>;
  };
  const paths = Object.keys(blueprint.firestore);
  assert.ok(paths.length >= 22);
  for (const colPath of paths) {
    const segment = colPath.split('/').filter((s) => !s.startsWith('{')).pop()!;
    assert.ok(
      rulesText.includes(`/${segment}/`),
      `Expected firestore.rules to declare match block for ${colPath}`,
    );
  }
});

test('firestore.rules validates careerPreferences, projectBlueprints, jobApplications, resumes, and mockInterviews cleanly', () => {
  assert.match(rulesText, /function isValidCareerPreferences\(data, userId, prefId\)/);
  assert.match(rulesText, /function isValidProjectBlueprint\(data, userId, blueprintId\)/);
  assert.match(rulesText, /function isValidJobApplication\(data, userId, appId\)/);
  assert.match(rulesText, /function isValidStudentResume\(data, userId, resumeId\)/);
  assert.match(rulesText, /function isValidMockInterview\(data, userId, interviewId\)/);
  assert.match(rulesText, /prefId == 'main'/);
});

