import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CheckCircle2, ChevronLeft, ChevronRight, Plus, Save, Sparkles, Trash2 } from 'lucide-react';
import { AppShell } from '../../components/AppShell.tsx';
import { useApp } from '../../context/AppContext.tsx';
import { levelToSelfDeclaredTag } from '../../shared/skillHelpers.ts';
import {
  PROFICIENCY_DESCRIPTIONS,
  PROFICIENCY_LABELS,
  type CareerCategory,
  type ProficiencyLevel,
  type SkillCatalogItem,
} from '../../shared/types.ts';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const CAREER_DOMAINS: CareerCategory[] = [
  'Software Engineering',
  'Data and Artificial Intelligence',
  'Cloud and Security',
  'Advanced Technical Careers',
];
const LEARNING_PREF_OPTIONS = [
  'Official Documentation',
  'Project-Based Labs',
  'Structured Online Courses',
  'Competitive / Coding Practice',
  'Technical Books',
];

export function OnboardingPage() {
  const { workspace, user, saveProfile, upsertSkill, addProject, deleteProject, addCertification, deleteCertification } =
    useApp();
  const navigate = useNavigate();

  const [step, setStep] = useState(1);
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Step 1: Personal & Academic
  const [fullName, setFullName] = useState(user?.fullName ?? '');
  const [college, setCollege] = useState('MIT Academy of Engineering (MITAOE), Alandi, Pune');
  const [department, setDepartment] = useState('Computer Engineering');
  const [degree, setDegree] = useState('B.Tech');
  const [academicYear, setAcademicYear] = useState('Third Year (TY)');
  const [semester, setSemester] = useState('Semester 5');
  const [cgpaOrPercentage, setCgpaOrPercentage] = useState('');

  // Step 2: Subjects, Projects, Certifications
  const [subjectsText, setSubjectsText] = useState('Data Structures & Algorithms, Database Management Systems');
  const [projTitle, setProjTitle] = useState('');
  const [projRole, setProjRole] = useState('');
  const [projStack, setProjStack] = useState('');
  const [projDesc, setProjDesc] = useState('');
  const [certTitle, setCertTitle] = useState('');
  const [certIssuer, setCertIssuer] = useState('');
  const [certDate, setCertDate] = useState('');

  // Step 3: Technical Skills filter
  const [skillCategoryFilter, setSkillCategoryFilter] = useState('All');

  // Step 4: Interests & Objectives
  const [interestsText, setInterestsText] = useState('');
  const [preferredDomains, setPreferredDomains] = useState<CareerCategory[]>(['Software Engineering']);
  const [careerObjectives, setCareerObjectives] = useState('');
  const [learningPreferences, setLearningPreferences] = useState<string[]>(['Official Documentation']);

  // Step 5: Availability
  const [dailyStudyHours, setDailyStudyHours] = useState(2);
  const [availableDays, setAvailableDays] = useState<string[]>(['Mon', 'Tue', 'Wed', 'Thu', 'Fri']);
  const [preferredDurationWeeks, setPreferredDurationWeeks] = useState(6);
  const [targetCompletionDate, setTargetCompletionDate] = useState('');

  useEffect(() => {
    const p = workspace?.profile;
    if (!p) return;
    setFullName(p.fullName || user?.fullName || '');
    setCollege(p.college || 'MIT Academy of Engineering (MITAOE), Alandi, Pune');
    setDepartment(p.department || 'Computer Engineering');
    setDegree(p.degree || 'B.Tech');
    setAcademicYear(p.academicYear || 'Third Year (TY)');
    setSemester(p.semester || 'Semester 5');
    setCgpaOrPercentage(p.cgpaOrPercentage || '');
    setSubjectsText(p.relevantSubjects.join(', '));
    setInterestsText(p.technicalInterests.join(', '));
    setPreferredDomains(p.preferredDomains.length ? p.preferredDomains : ['Software Engineering']);
    setCareerObjectives(p.careerObjectives || '');
    setLearningPreferences(p.learningPreferences.length ? p.learningPreferences : ['Official Documentation']);
    setDailyStudyHours(p.dailyStudyHours || 2);
    setAvailableDays(p.availableDays.length ? p.availableDays : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri']);
    setPreferredDurationWeeks(p.preferredDurationWeeks || 6);
    setTargetCompletionDate(p.targetCompletionDate || '');
    if (!p.onboardingCompleted && p.onboardingStep >= 1 && p.onboardingStep <= 5) {
      setStep(p.onboardingStep);
    }
  }, [workspace?.profile, user?.fullName]);

  const catalogSkills = workspace?.catalog.skills ?? [];
  const studentSkillsMap = new Map((workspace?.skills ?? []).map((s) => [s.skillId, s]));

  const filteredCatalogSkills = catalogSkills.filter(
    (s) => skillCategoryFilter === 'All' || s.category === skillCategoryFilter,
  );
  const skillCategories = ['All', ...Array.from(new Set(catalogSkills.map((s) => s.category)))];

  async function persistProgress(nextStep: number, markComplete = false) {
    if (fullName.trim().length < 2) {
      setErrorMsg('Please enter your full name (at least 2 characters).');
      return false;
    }
    setErrorMsg(null);
    setSaving(true);
    try {
      await saveProfile({
        fullName: fullName.trim(),
        phone: workspace?.profile?.phone ?? '',
        location: workspace?.profile?.location ?? '',
        bio: workspace?.profile?.bio ?? '',
        photoUrl: workspace?.profile?.photoUrl ?? '',
        graduationYear: workspace?.profile?.graduationYear ?? '',
        college: college.trim(),
        department: department.trim(),
        degree: degree.trim(),
        academicYear: academicYear.trim(),
        semester: semester.trim(),
        cgpaOrPercentage: cgpaOrPercentage.trim(),
        relevantSubjects: subjectsText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        technicalInterests: interestsText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        preferredDomains: preferredDomains.length > 0 ? preferredDomains : ['Software Engineering'],
        careerObjectives: careerObjectives.trim(),
        learningPreferences,
        dailyStudyHours,
        availableDays: availableDays.length > 0 ? availableDays : ['Mon'],
        preferredDurationWeeks,
        targetCompletionDate: targetCompletionDate.trim(),
        onboardingCompleted: markComplete,
        onboardingStep: nextStep,
      });
      setStatusMessage(
        markComplete
          ? 'Profile setup complete! Redirecting to your dashboard...'
          : 'Progress saved. You can resume or update anytime.',
      );
      return true;
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save onboarding progress.');
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function handleNext() {
    const next = Math.min(5, step + 1);
    const ok = await persistProgress(next, false);
    if (ok) {
      setStep(next);
      setStatusMessage(null);
    }
  }

  async function handleFinish() {
    const ok = await persistProgress(5, true);
    if (ok) {
      setTimeout(() => navigate('/app/dashboard'), 400);
    }
  }

  async function handleSetSkill(item: SkillCatalogItem, level: ProficiencyLevel) {
    setErrorMsg(null);
    const existing = studentSkillsMap.get(item.id);
    try {
      await upsertSkill({
        skillDocId: existing?.id ?? item.id,
        skillId: item.id,
        skillName: item.name,
        category: item.category,
        proficiency: level,
        assessed: level > 0,
        notes: existing?.notes ?? '',
        selfDeclaredLevel: level,
        selfDeclaredTag: levelToSelfDeclaredTag(level),
        isCustom: false,
        mappedCatalogSkillId: item.id,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save skill rating.');
    }
  }

  async function handleAddProject(e: React.FormEvent) {
    e.preventDefault();
    if (projTitle.trim().length < 2) {
      setErrorMsg('Project title must be at least 2 characters.');
      return;
    }
    setErrorMsg(null);
    try {
      await addProject({
        title: projTitle.trim(),
        role: projRole.trim() || 'Developer',
        techStack: projStack
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        description: projDesc.trim().length >= 4 ? projDesc.trim() : 'Academic engineering project',
        url: '',
      });
      setProjTitle('');
      setProjRole('');
      setProjStack('');
      setProjDesc('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to add project.');
    }
  }

  async function handleDeleteProject(projectId: string) {
    setErrorMsg(null);
    try {
      await deleteProject(projectId);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to remove project.');
    }
  }

  async function handleAddCert(e: React.FormEvent) {
    e.preventDefault();
    if (certTitle.trim().length < 2 || certIssuer.trim().length < 2) {
      setErrorMsg('Certification title and issuer must each be at least 2 characters.');
      return;
    }
    setErrorMsg(null);
    try {
      await addCertification({
        title: certTitle.trim(),
        issuer: certIssuer.trim(),
        issuedDate: certDate.trim(),
        credentialUrl: '',
      });
      setCertTitle('');
      setCertIssuer('');
      setCertDate('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to add certification.');
    }
  }

  async function handleDeleteCert(certId: string) {
    setErrorMsg(null);
    try {
      await deleteCertification(certId);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to remove certification.');
    }
  }

  const stepsMeta = [
    { num: 1, label: 'Personal & Academic' },
    { num: 2, label: 'Coursework & Projects' },
    { num: 3, label: 'Technical Skills' },
    { num: 4, label: 'Interests & Goals' },
    { num: 5, label: 'Study Availability' },
  ];

  return (
    <AppShell
      title="Student Onboarding"
      breadcrumb={`SkillMirror / Onboarding / Step ${step} of 5`}
      actions={
        <button
          type="button"
          onClick={() => persistProgress(step, false)}
          disabled={saving}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0"
        >
          <Save className="w-3.5 h-3.5" />
          <span>{saving ? 'Saving...' : 'Save & Continue Later'}</span>
        </button>
      }
    >
      <div className="max-w-4xl mx-auto space-y-6">
        {/* Stepper Indicator */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
            <span>Onboarding Progress</span>
            <span className="font-mono tabular-nums text-teal-700">
              Step {step} of 5 ({Math.round((step / 5) * 100)}%)
            </span>
          </div>
          <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-teal-600 transition-all"
              style={{ width: `${(step / 5) * 100}%` }}
            />
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-1">
            {stepsMeta.map((meta) => (
              <button
                key={meta.num}
                type="button"
                onClick={() => setStep(meta.num)}
                className={`text-left px-2.5 py-2 rounded-lg border text-xs transition-colors ${
                  step === meta.num
                    ? 'bg-[#0f1b33] text-white border-[#0f1b33] font-semibold'
                    : meta.num < step
                      ? 'bg-teal-50 text-teal-900 border-teal-200 font-medium'
                      : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
              >
                <span className="font-mono mr-1">{meta.num}.</span>
                {meta.label}
              </button>
            ))}
          </div>
        </div>

        {errorMsg && (
          <div className="p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-900 text-xs">
            {errorMsg}
          </div>
        )}
        {statusMessage && (
          <div className="p-3.5 rounded-lg bg-teal-50 border border-teal-200 text-teal-900 text-xs">
            {statusMessage}
          </div>
        )}

        {/* Step Content */}
        <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6">
          {step === 1 && (
            <div className="space-y-5">
              <div>
                <h2 className="font-display text-xl font-bold text-slate-900">
                  1. Personal & Academic Details
                </h2>
                <p className="text-sm text-slate-600 mt-1">
                  Only academic context needed for career alignment and study planning is collected.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-700">Full Name</label>
                  <input
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-700">Email</label>
                  <input
                    type="email"
                    disabled
                    value={workspace?.profile?.email ?? user?.email ?? ''}
                    className="w-full px-3 py-2.5 rounded-lg border border-slate-200 bg-slate-50 text-slate-500 text-sm"
                  />
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700">
                    College / Institution
                  </label>
                  <input
                    type="text"
                    value={college}
                    onChange={(e) => setCollege(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-700">
                    Department / Branch
                  </label>
                  <input
                    type="text"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    placeholder="e.g. Computer Engineering, IT, ENTC"
                    className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-700">Degree</label>
                  <input
                    type="text"
                    value={degree}
                    onChange={(e) => setDegree(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-700">Academic Year</label>
                  <select
                    value={academicYear}
                    onChange={(e) => setAcademicYear(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm bg-white"
                  >
                    <option>First Year (FY)</option>
                    <option>Second Year (SY)</option>
                    <option>Third Year (TY)</option>
                    <option>Final Year (B.Tech / BE)</option>
                    <option>Postgraduate / Other</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-700">Semester</label>
                  <select
                    value={semester}
                    onChange={(e) => setSemester(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm bg-white"
                  >
                    {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => (
                      <option key={s} value={`Semester ${s}`}>
                        Semester {s}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700">
                    CGPA or Percentage (Optional)
                  </label>
                  <input
                    type="text"
                    value={cgpaOrPercentage}
                    onChange={(e) => setCgpaOrPercentage(e.target.value)}
                    placeholder="e.g. 8.4 CGPA or 78%"
                    className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-6">
              <div>
                <h2 className="font-display text-xl font-bold text-slate-900">
                  2. Coursework, Academic Projects & Certifications
                </h2>
                <p className="text-sm text-slate-600 mt-1">
                  List completed engineering subjects and projects so SkillMirror credits your practical context.
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  Relevant Completed / Current Subjects (comma-separated)
                </label>
                <input
                  type="text"
                  value={subjectsText}
                  onChange={(e) => setSubjectsText(e.target.value)}
                  placeholder="Data Structures, DBMS, Operating Systems, Computer Networks"
                  className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm"
                />
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-2 border-t border-slate-100">
                <form onSubmit={handleAddProject} className="space-y-3">
                  <h3 className="text-sm font-bold text-slate-900">Add Academic / Personal Project</h3>
                  <input
                    type="text"
                    value={projTitle}
                    onChange={(e) => setProjTitle(e.target.value)}
                    placeholder="Project title (e.g. Campus Library API)"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={projRole}
                      onChange={(e) => setProjRole(e.target.value)}
                      placeholder="Role (e.g. Backend)"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                    />
                    <input
                      type="text"
                      value={projStack}
                      onChange={(e) => setProjStack(e.target.value)}
                      placeholder="Stack (Node.js, SQL)"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                    />
                  </div>
                  <textarea
                    rows={2}
                    value={projDesc}
                    onChange={(e) => setProjDesc(e.target.value)}
                    placeholder="Brief description of what you built"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Project</span>
                  </button>

                  {(workspace?.projects ?? []).length > 0 && (
                    <ul className="space-y-2 pt-2">
                      {workspace!.projects.map((p) => (
                        <li
                          key={p.id}
                          className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex items-start justify-between gap-2 text-xs"
                        >
                          <div>
                            <p className="font-semibold text-slate-800">{p.title}</p>
                            <p className="text-slate-500">{p.techStack.join(' · ')}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleDeleteProject(p.id)}
                            aria-label={`Remove ${p.title}`}
                            className="text-slate-400 hover:text-rose-600 p-1"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </form>

                <form onSubmit={handleAddCert} className="space-y-3">
                  <h3 className="text-sm font-bold text-slate-900">Add Certification (Optional)</h3>
                  <input
                    type="text"
                    value={certTitle}
                    onChange={(e) => setCertTitle(e.target.value)}
                    placeholder="Certificate title"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={certIssuer}
                      onChange={(e) => setCertIssuer(e.target.value)}
                      placeholder="Issuer (e.g. NPTEL, AWS)"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                    />
                    <input
                      type="text"
                      value={certDate}
                      onChange={(e) => setCertDate(e.target.value)}
                      placeholder="Year / Month"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                    />
                  </div>
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Certification</span>
                  </button>

                  {(workspace?.certifications ?? []).length > 0 && (
                    <ul className="space-y-2 pt-2">
                      {workspace!.certifications.map((c) => (
                        <li
                          key={c.id}
                          className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex items-start justify-between gap-2 text-xs"
                        >
                          <div>
                            <p className="font-semibold text-slate-800">{c.title}</p>
                            <p className="text-slate-500">
                              {c.issuer} {c.issuedDate ? `· ${c.issuedDate}` : ''}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleDeleteCert(c.id)}
                            aria-label={`Remove ${c.title}`}
                            className="text-slate-400 hover:text-rose-600 p-1"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </form>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                  <div>
                    <h2 className="font-display text-xl font-bold text-slate-900">
                      3. Technical Skills Inventory
                    </h2>
                    <p className="text-sm text-slate-600 mt-1">
                      Rate skills you know from 1 (Beginner) to 5 (Proficient). Leave unknown skills as{' '}
                      <strong>Unassessed</strong>—never confuse unknown with Beginner.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <Link
                      to="/app/assessments?mode=fresher"
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-teal-50 border border-teal-200 text-teal-900 text-xs font-semibold hover:bg-teal-100 whitespace-nowrap"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-teal-700" />
                      <span>Starting Fresh? Try Discovery</span>
                    </Link>
                    <select
                      value={skillCategoryFilter}
                      onChange={(e) => setSkillCategoryFilter(e.target.value)}
                      className="px-3 py-2 rounded-lg border border-slate-300 text-xs font-medium bg-white"
                    >
                      {skillCategories.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

              <div className="grid grid-cols-1 gap-3 max-h-[460px] overflow-y-auto pr-1">
                {filteredCatalogSkills.map((sk) => {
                  const existing = studentSkillsMap.get(sk.id);
                  const currentLevel: ProficiencyLevel =
                    existing && existing.assessed ? existing.proficiency : 0;

                  return (
                    <div
                      key={sk.id}
                      className="p-3.5 rounded-lg border border-slate-200 bg-slate-50/70 flex flex-col md:flex-row md:items-center justify-between gap-3"
                    >
                      <div className="space-y-0.5 min-w-0">
                        <p className="text-sm font-semibold text-slate-900">{sk.name}</p>
                        <p className="text-xs text-slate-500">
                          {sk.category} · {sk.description}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1 shrink-0">
                        {([0, 1, 2, 3, 4, 5] as ProficiencyLevel[]).map((lvl) => {
                          const selected = currentLevel === lvl;
                          return (
                            <button
                              key={lvl}
                              type="button"
                              title={PROFICIENCY_DESCRIPTIONS[lvl]}
                              onClick={() => handleSetSkill(sk, lvl)}
                              className={`px-2.5 py-1.5 rounded text-xs font-semibold border transition-colors whitespace-nowrap ${
                                selected
                                  ? lvl === 0
                                    ? 'bg-amber-100 border-amber-400 text-amber-950'
                                    : 'bg-teal-600 border-teal-600 text-white'
                                  : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'
                              }`}
                            >
                              {lvl === 0 ? 'Unassessed' : `${lvl}. ${PROFICIENCY_LABELS[lvl]}`}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-5">
              <div>
                <h2 className="font-display text-xl font-bold text-slate-900">
                  4. Technical Interests, Domains & Objectives
                </h2>
                <p className="text-sm text-slate-600 mt-1">
                  SkillMirror uses your preferred domains and interests as 10% of deterministic career alignment.
                </p>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-semibold text-slate-700">Preferred Career Domains</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {CAREER_DOMAINS.map((domain) => {
                    const checked = preferredDomains.includes(domain);
                    return (
                      <label
                        key={domain}
                        className={`flex items-center gap-2.5 p-3 rounded-lg border text-sm cursor-pointer ${
                          checked
                            ? 'bg-indigo-50 border-indigo-400 text-indigo-950 font-semibold'
                            : 'bg-white border-slate-200 text-slate-700'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setPreferredDomains((prev) =>
                              prev.includes(domain)
                                ? prev.filter((d) => d !== domain)
                                : [...prev, domain],
                            )
                          }
                          className="rounded border-slate-300 text-indigo-600"
                        />
                        <span>{domain}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  Technical Interests (comma-separated keywords)
                </label>
                <input
                  type="text"
                  value={interestsText}
                  onChange={(e) => setInterestsText(e.target.value)}
                  placeholder="e.g. REST APIs, Cloud Infrastructure, Machine Learning, Distributed Systems"
                  className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  Career & Learning Objectives
                </label>
                <textarea
                  rows={3}
                  value={careerObjectives}
                  onChange={(e) => setCareerObjectives(e.target.value)}
                  placeholder="Describe what kind of engineering systems or problems you want to prepare for..."
                  className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm"
                />
              </div>

              <div className="space-y-2">
                <p className="text-xs font-semibold text-slate-700">Learning Preferences</p>
                <div className="flex flex-wrap gap-2">
                  {LEARNING_PREF_OPTIONS.map((opt) => {
                    const active = learningPreferences.includes(opt);
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() =>
                          setLearningPreferences((prev) =>
                            prev.includes(opt) ? prev.filter((x) => x !== opt) : [...prev, opt],
                          )
                        }
                        className={`px-3 py-1.5 rounded-lg border text-xs font-semibold ${
                          active
                            ? 'bg-[#0f1b33] text-white border-[#0f1b33]'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {step === 5 && (
            <div className="space-y-5">
              <div>
                <h2 className="font-display text-xl font-bold text-slate-900">
                  5. Weekly Study Availability
                </h2>
                <p className="text-sm text-slate-600 mt-1">
                  Your study planner respects your weekly hour cap so generated roadmaps stay realistic alongside college lectures.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-700">
                    Daily Study Hours ({dailyStudyHours} hrs/day)
                  </label>
                  <input
                    type="range"
                    min={0.5}
                    max={8}
                    step={0.5}
                    value={dailyStudyHours}
                    onChange={(e) => setDailyStudyHours(Number(e.target.value))}
                    className="w-full accent-teal-600"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-700">
                    Preferred Study Horizon (Weeks)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={52}
                    value={preferredDurationWeeks}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setPreferredDurationWeeks(Number.isFinite(val) ? Math.max(1, Math.min(52, Math.round(val))) : 1);
                    }}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono tabular-nums"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-semibold text-slate-700">Available Study Days</p>
                <div className="flex flex-wrap gap-2">
                  {WEEKDAYS.map((day) => {
                    const active = availableDays.includes(day);
                    return (
                      <button
                        key={day}
                        type="button"
                        onClick={() =>
                          setAvailableDays((prev) =>
                            prev.includes(day)
                              ? prev.length > 1
                                ? prev.filter((d) => d !== day)
                                : prev
                              : [...prev, day],
                          )
                        }
                        className={`px-3.5 py-2 rounded-lg border text-xs font-semibold ${
                          active
                            ? 'bg-teal-600 text-white border-teal-600'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        {day}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  Target Completion Date (Optional)
                </label>
                <input
                  type="date"
                  value={targetCompletionDate}
                  onChange={(e) => setTargetCompletionDate(e.target.value)}
                  className="px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>

              <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between text-sm">
                <span className="font-medium text-slate-700">Estimated Weekly Study Capacity</span>
                <span className="font-mono font-bold text-teal-700 tabular-nums">
                  {(dailyStudyHours * availableDays.length).toFixed(1)} hrs / week
                </span>
              </div>
            </div>
          )}

          {/* Footer Navigation */}
          <div className="pt-5 border-t border-slate-200 flex items-center justify-between gap-4">
            <button
              type="button"
              onClick={() => setStep((s) => Math.max(1, s - 1))}
              disabled={step === 1 || saving}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>Previous</span>
            </button>

            {step < 5 ? (
              <button
                type="button"
                onClick={handleNext}
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold"
              >
                <span>{saving ? 'Saving...' : 'Save & Continue'}</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleFinish}
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{saving ? 'Finalizing...' : 'Complete Onboarding'}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
