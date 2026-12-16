import React, { useEffect, useState } from 'react';
import { CheckCircle2, KeyRound, Plus, Save, Trash2 } from 'lucide-react';
import { AppShell } from '../../components/AppShell.tsx';
import { useApp } from '../../context/AppContext.tsx';
import { changeCurrentPassword } from '../../lib/firebase.ts';
import {
  PROFICIENCY_DESCRIPTIONS,
  PROFICIENCY_LABELS,
  type CareerCategory,
  type ProficiencyLevel,
} from '../../shared/types.ts';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const CAREER_DOMAINS: CareerCategory[] = [
  'Software Engineering',
  'Data and Artificial Intelligence',
  'Cloud and Security',
  'Advanced Technical Careers',
];

export function ProfileSkillsPage() {
  const {
    workspace,
    user,
    firebaseUser,
    saveProfile,
    upsertSkill,
    deleteSkill,
    addProject,
    deleteProject,
    addCertification,
    deleteCertification,
  } = useApp();

  const [tab, setTab] = useState<'skills' | 'profile' | 'projects' | 'security'>('skills');
  const [notice, setNotice] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  // Skill Add/Edit Form
  const [selectedSkillId, setSelectedSkillId] = useState('');
  const [skillLevel, setSkillLevel] = useState<ProficiencyLevel>(3);
  const [skillNotes, setSkillNotes] = useState('');

  // Profile fields
  const [fullName, setFullName] = useState('');
  const [college, setCollege] = useState('');
  const [department, setDepartment] = useState('');
  const [degree, setDegree] = useState('B.Tech');
  const [academicYear, setAcademicYear] = useState('Third Year (TY)');
  const [semester, setSemester] = useState('Semester 5');
  const [cgpaOrPercentage, setCgpaOrPercentage] = useState('');
  const [subjectsText, setSubjectsText] = useState('');
  const [interestsText, setInterestsText] = useState('');
  const [preferredDomains, setPreferredDomains] = useState<CareerCategory[]>(['Software Engineering']);
  const [careerObjectives, setCareerObjectives] = useState('');
  const [dailyStudyHours, setDailyStudyHours] = useState(2);
  const [availableDays, setAvailableDays] = useState<string[]>(['Mon', 'Tue', 'Wed', 'Thu', 'Fri']);
  const [preferredDurationWeeks, setPreferredDurationWeeks] = useState(6);
  const [targetCompletionDate, setTargetCompletionDate] = useState('');

  // Projects / Certifications
  const [projTitle, setProjTitle] = useState('');
  const [projRole, setProjRole] = useState('');
  const [projStack, setProjStack] = useState('');
  const [projDesc, setProjDesc] = useState('');
  const [projUrl, setProjUrl] = useState('');

  const [certTitle, setCertTitle] = useState('');
  const [certIssuer, setCertIssuer] = useState('');
  const [certDate, setCertDate] = useState('');
  const [certUrl, setCertUrl] = useState('');

  // Password Change
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');

  const catalogSkills = workspace?.catalog.skills ?? [];

  useEffect(() => {
    if (!selectedSkillId && catalogSkills.length > 0) {
      setSelectedSkillId(catalogSkills[0].id);
    }
  }, [catalogSkills, selectedSkillId]);

  useEffect(() => {
    const p = workspace?.profile;
    if (!p) return;
    setFullName(p.fullName);
    setCollege(p.college);
    setDepartment(p.department);
    setDegree(p.degree);
    setAcademicYear(p.academicYear);
    setSemester(p.semester);
    setCgpaOrPercentage(p.cgpaOrPercentage);
    setSubjectsText(p.relevantSubjects.join(', '));
    setInterestsText(p.technicalInterests.join(', '));
    setPreferredDomains(p.preferredDomains);
    setCareerObjectives(p.careerObjectives);
    setDailyStudyHours(p.dailyStudyHours);
    setAvailableDays(p.availableDays);
    setPreferredDurationWeeks(p.preferredDurationWeeks);
    setTargetCompletionDate(p.targetCompletionDate);
  }, [workspace?.profile]);

  const hasPasswordProvider = Boolean(
    firebaseUser?.providerData.some((p) => p.providerId === 'password'),
  );

  async function handleSaveSkillForm(e: React.FormEvent) {
    e.preventDefault();
    setErrMsg(null);
    const catalogItem = catalogSkills.find((s) => s.id === selectedSkillId);
    if (!catalogItem) return;
    try {
      await upsertSkill({
        skillId: catalogItem.id,
        skillName: catalogItem.name,
        category: catalogItem.category,
        proficiency: skillLevel,
        assessed: skillLevel > 0,
        notes: skillNotes,
      });
      setSkillNotes('');
      setNotice(`Saved ${catalogItem.name} as ${PROFICIENCY_LABELS[skillLevel]}.`);
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Unable to save skill.');
    }
  }

  async function handleQuickProficiency(skillId: string, level: ProficiencyLevel) {
    setErrMsg(null);
    const existing = workspace?.skills.find((s) => s.skillId === skillId);
    const catalogItem = catalogSkills.find((s) => s.id === skillId);
    if (!existing && !catalogItem) return;
    try {
      await upsertSkill({
        skillId,
        skillName: existing?.skillName ?? catalogItem!.name,
        category: existing?.category ?? catalogItem!.category,
        proficiency: level,
        assessed: level > 0,
        notes: existing?.notes ?? '',
      });
      setNotice(`Updated ${existing?.skillName ?? catalogItem?.name} to ${PROFICIENCY_LABELS[level]}.`);
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Unable to update skill proficiency.');
    }
  }

  async function handleDeleteSkill(skillDocId: string, skillName: string) {
    setErrMsg(null);
    try {
      await deleteSkill(skillDocId);
      setNotice(`Removed ${skillName} from your skill inventory.`);
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Unable to remove skill.');
    }
  }

  async function handleSaveProfileForm(e: React.FormEvent) {
    e.preventDefault();
    setErrMsg(null);
    setNotice(null);
    try {
      await saveProfile({
        fullName: fullName.trim() || user?.fullName || 'Student',
        college: college.trim(),
        department: department.trim(),
        degree: degree.trim(),
        academicYear: academicYear.trim(),
        semester: semester.trim(),
        cgpaOrPercentage: cgpaOrPercentage.trim(),
        relevantSubjects: subjectsText.split(',').map((s) => s.trim()).filter(Boolean),
        technicalInterests: interestsText.split(',').map((s) => s.trim()).filter(Boolean),
        preferredDomains: preferredDomains.length ? preferredDomains : ['Software Engineering'],
        careerObjectives: careerObjectives.trim(),
        learningPreferences: workspace?.profile?.learningPreferences ?? ['Official Documentation'],
        dailyStudyHours: Number.isFinite(dailyStudyHours) ? Math.max(0.5, Math.min(12, dailyStudyHours)) : 2,
        availableDays: availableDays.length ? availableDays : ['Mon'],
        preferredDurationWeeks: Number.isFinite(preferredDurationWeeks)
          ? Math.max(1, Math.min(52, Math.round(preferredDurationWeeks)))
          : 6,
        targetCompletionDate: targetCompletionDate.trim(),
        onboardingCompleted: workspace?.profile?.onboardingCompleted ?? true,
        onboardingStep: workspace?.profile?.onboardingStep ?? 5,
      });
      setNotice('Student profile and study availability updated.');
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Failed to update profile.');
    }
  }

  async function handleCreateProject(e: React.FormEvent) {
    e.preventDefault();
    setErrMsg(null);
    setNotice(null);
    if (projTitle.trim().length < 2) {
      setErrMsg('Project title must be at least 2 characters.');
      return;
    }
    try {
      await addProject({
        title: projTitle.trim(),
        role: projRole.trim() || 'Developer',
        techStack: projStack.split(',').map((s) => s.trim()).filter(Boolean),
        description: projDesc.trim().length >= 4 ? projDesc.trim() : 'Engineering project',
        url: projUrl.trim(),
      });
      setProjTitle('');
      setProjRole('');
      setProjStack('');
      setProjDesc('');
      setProjUrl('');
      setNotice('Project added to your profile.');
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Unable to add project.');
    }
  }

  async function handleDeleteProject(projectId: string) {
    setErrMsg(null);
    try {
      await deleteProject(projectId);
      setNotice('Project removed from your profile.');
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Unable to remove project.');
    }
  }

  async function handleCreateCert(e: React.FormEvent) {
    e.preventDefault();
    setErrMsg(null);
    setNotice(null);
    if (certTitle.trim().length < 2 || certIssuer.trim().length < 2) {
      setErrMsg('Certification title and issuer must each be at least 2 characters.');
      return;
    }
    try {
      await addCertification({
        title: certTitle.trim(),
        issuer: certIssuer.trim(),
        issuedDate: certDate.trim(),
        credentialUrl: certUrl.trim(),
      });
      setCertTitle('');
      setCertIssuer('');
      setCertDate('');
      setCertUrl('');
      setNotice('Certification added to your profile.');
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Unable to add certification.');
    }
  }

  async function handleDeleteCert(certId: string) {
    setErrMsg(null);
    try {
      await deleteCertification(certId);
      setNotice('Certification removed from your profile.');
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Unable to remove certification.');
    }
  }

  async function handlePasswordUpdate(e: React.FormEvent) {
    e.preventDefault();
    setErrMsg(null);
    setNotice(null);
    if (newPassword.length < 8) {
      setErrMsg('New password must be at least 8 characters.');
      return;
    }
    try {
      await changeCurrentPassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setNotice('Password updated successfully.');
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Unable to update password.');
    }
  }

  return (
    <AppShell
      title="Student Profile & Skills"
      breadcrumb="SkillMirror / Profile & Skills"
      actions={
        <span className="font-mono text-xs font-semibold text-teal-700 tabular-nums">
          {workspace?.profileCompletion.percentage ?? 0}% Profile Complete
        </span>
      }
    >
      <div className="space-y-6">
        {/* Sub-navigation Tabs */}
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
          {[
            { id: 'skills', label: `Skills (${workspace?.skills.length ?? 0})` },
            { id: 'profile', label: 'Academic & Availability' },
            { id: 'projects', label: `Projects & Certs (${(workspace?.projects.length ?? 0) + (workspace?.certifications.length ?? 0)})` },
            { id: 'security', label: 'Account Security' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id as typeof tab);
                setNotice(null);
                setErrMsg(null);
              }}
              className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                tab === item.id
                  ? 'bg-[#0f1b33] text-white'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {notice && (
          <div className="p-3.5 rounded-lg bg-teal-50 border border-teal-200 text-teal-900 text-xs flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-teal-700 shrink-0" />
            <span>{notice}</span>
          </div>
        )}
        {errMsg && (
          <div className="p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-900 text-xs">
            {errMsg}
          </div>
        )}

        {tab === 'skills' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <form
              onSubmit={handleSaveSkillForm}
              className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-4 h-fit"
            >
              <h2 className="font-display text-base font-bold text-slate-900">Add or Update Skill</h2>
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">Technical Skill</label>
                <select
                  value={selectedSkillId}
                  onChange={(e) => setSelectedSkillId(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm bg-white"
                >
                  {catalogSkills.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.category})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">Proficiency Level</label>
                <select
                  value={skillLevel}
                  onChange={(e) => setSkillLevel(Number(e.target.value) as ProficiencyLevel)}
                  className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm bg-white"
                >
                  {([0, 1, 2, 3, 4, 5] as ProficiencyLevel[]).map((lvl) => (
                    <option key={lvl} value={lvl}>
                      {lvl === 0 ? '0 — Unassessed (Not Evaluated)' : `${lvl} — ${PROFICIENCY_LABELS[lvl]}`}
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  {PROFICIENCY_DESCRIPTIONS[skillLevel]}
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">Notes (Optional)</label>
                <input
                  type="text"
                  value={skillNotes}
                  onChange={(e) => setSkillNotes(e.target.value)}
                  placeholder="e.g. Built coursework lab in Sem 5"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>

              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold"
              >
                <Plus className="w-4 h-4" />
                <span>Save Skill Rating</span>
              </button>
            </form>

            <section className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-bold text-slate-900">
                  Your Skill Inventory
                </h2>
                <span className="text-xs text-slate-500">
                  Unassessed skills remain separated from Beginner (1)
                </span>
              </div>

              {(workspace?.skills ?? []).length === 0 ? (
                <div className="p-8 border border-dashed border-slate-300 rounded-lg text-center text-sm text-slate-500">
                  No skills recorded yet. Select a skill on the left to record your proficiency or mark it unassessed.
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {workspace!.skills.map((sk) => (
                    <div
                      key={sk.id}
                      className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900">{sk.skillName}</p>
                        <p className="text-xs text-slate-500">
                          {sk.category}
                          {sk.notes ? ` · ${sk.notes}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <select
                          aria-label={`Proficiency for ${sk.skillName}`}
                          value={sk.assessed ? sk.proficiency : 0}
                          onChange={(e) =>
                            handleQuickProficiency(
                              sk.skillId,
                              Number(e.target.value) as ProficiencyLevel,
                            )
                          }
                          className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold ${
                            !sk.assessed || sk.proficiency === 0
                              ? 'bg-amber-50 border-amber-300 text-amber-950'
                              : 'bg-teal-50 border-teal-300 text-teal-900'
                          }`}
                        >
                          {([0, 1, 2, 3, 4, 5] as ProficiencyLevel[]).map((lvl) => (
                            <option key={lvl} value={lvl}>
                              {lvl === 0 ? 'Unassessed' : `${lvl}. ${PROFICIENCY_LABELS[lvl]}`}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => handleDeleteSkill(sk.id, sk.skillName)}
                          aria-label={`Remove ${sk.skillName}`}
                          className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        {tab === 'profile' && (
          <form
            onSubmit={handleSaveProfileForm}
            className="bg-white border border-slate-200 rounded-xl p-6 space-y-5 max-w-4xl"
          >
            <h2 className="font-display text-lg font-bold text-slate-900">
              Academic Profile, Interests & Study Availability
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">Full Name</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">College / University</label>
                <input
                  type="text"
                  value={college}
                  onChange={(e) => setCollege(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">Department</label>
                <input
                  type="text"
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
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
                <input
                  type="text"
                  value={academicYear}
                  onChange={(e) => setAcademicYear(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">Semester</label>
                <input
                  type="text"
                  value={semester}
                  onChange={(e) => setSemester(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">CGPA / Percentage</label>
                <input
                  type="text"
                  value={cgpaOrPercentage}
                  onChange={(e) => setCgpaOrPercentage(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  Daily Study Hours ({dailyStudyHours}h)
                </label>
                <input
                  type="number"
                  min={0.5}
                  max={12}
                  step={0.5}
                  value={dailyStudyHours}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setDailyStudyHours(Number.isFinite(v) ? Math.max(0.5, Math.min(12, v)) : 0.5);
                  }}
                  className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm font-mono tabular-nums"
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700">
                  Relevant Subjects (comma-separated)
                </label>
                <input
                  type="text"
                  value={subjectsText}
                  onChange={(e) => setSubjectsText(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700">
                  Technical Interests (comma-separated)
                </label>
                <input
                  type="text"
                  value={interestsText}
                  onChange={(e) => setInterestsText(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <p className="text-xs font-semibold text-slate-700">Preferred Domains</p>
                <div className="flex flex-wrap gap-2">
                  {CAREER_DOMAINS.map((dom) => {
                    const active = preferredDomains.includes(dom);
                    return (
                      <button
                        key={dom}
                        type="button"
                        onClick={() =>
                          setPreferredDomains((prev) =>
                            prev.includes(dom) ? prev.filter((d) => d !== dom) : [...prev, dom],
                          )
                        }
                        className={`px-3 py-1.5 rounded-lg border text-xs font-semibold ${
                          active
                            ? 'bg-indigo-600 text-white border-indigo-600'
                            : 'bg-white text-slate-700 border-slate-300'
                        }`}
                      >
                        {dom}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700">Career Objectives</label>
                <textarea
                  rows={3}
                  value={careerObjectives}
                  onChange={(e) => setCareerObjectives(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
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
                        className={`px-3 py-1.5 rounded-lg border text-xs font-semibold ${
                          active
                            ? 'bg-teal-600 text-white border-teal-600'
                            : 'bg-white text-slate-700 border-slate-300'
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
                  Preferred Plan Duration (Weeks)
                </label>
                <input
                  type="number"
                  min={1}
                  max={52}
                  value={preferredDurationWeeks}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setPreferredDurationWeeks(Number.isFinite(v) ? Math.max(1, Math.min(52, v)) : 1);
                  }}
                  className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm font-mono tabular-nums"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  Target Completion Date
                </label>
                <input
                  type="date"
                  value={targetCompletionDate}
                  onChange={(e) => setTargetCompletionDate(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm"
                />
              </div>
            </div>

            <button
              type="submit"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold"
            >
              <Save className="w-4 h-4" />
              <span>Save Profile Changes</span>
            </button>
          </form>
        )}

        {tab === 'projects' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
              <h2 className="font-display text-lg font-bold text-slate-900">Academic & Technical Projects</h2>
              <form onSubmit={handleCreateProject} className="space-y-3">
                <input
                  type="text"
                  required
                  minLength={2}
                  value={projTitle}
                  onChange={(e) => setProjTitle(e.target.value)}
                  placeholder="Project title"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={projRole}
                    onChange={(e) => setProjRole(e.target.value)}
                    placeholder="Your role"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                  <input
                    type="text"
                    value={projStack}
                    onChange={(e) => setProjStack(e.target.value)}
                    placeholder="Tech stack (React, PostgreSQL)"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <input
                  type="url"
                  value={projUrl}
                  onChange={(e) => setProjUrl(e.target.value)}
                  placeholder="Repository or demo URL (optional)"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
                <textarea
                  rows={2}
                  value={projDesc}
                  onChange={(e) => setProjDesc(e.target.value)}
                  placeholder="What did you implement or test?"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Project</span>
                </button>
              </form>

              <div className="divide-y divide-slate-100">
                {(workspace?.projects ?? []).map((p) => (
                  <div key={p.id} className="py-3 flex items-start justify-between gap-3 text-sm">
                    <div className="space-y-0.5">
                      <p className="font-semibold text-slate-900">{p.title}</p>
                      <p className="text-xs text-slate-500">
                        {p.role} · {p.techStack.join(' · ')}
                      </p>
                      <p className="text-xs text-slate-600">{p.description}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteProject(p.id)}
                      aria-label={`Remove ${p.title}`}
                      className="p-1.5 text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
              <h2 className="font-display text-lg font-bold text-slate-900">Certifications</h2>
              <form onSubmit={handleCreateCert} className="space-y-3">
                <input
                  type="text"
                  required
                  minLength={2}
                  value={certTitle}
                  onChange={(e) => setCertTitle(e.target.value)}
                  placeholder="Certification name"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={certIssuer}
                    onChange={(e) => setCertIssuer(e.target.value)}
                    placeholder="Issuer (e.g. NPTEL, Coursera)"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                  <input
                    type="text"
                    value={certDate}
                    onChange={(e) => setCertDate(e.target.value)}
                    placeholder="Issued (e.g. 2026)"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <input
                  type="url"
                  value={certUrl}
                  onChange={(e) => setCertUrl(e.target.value)}
                  placeholder="Credential URL (optional)"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Certification</span>
                </button>
              </form>

              <div className="divide-y divide-slate-100">
                {(workspace?.certifications ?? []).map((c) => (
                  <div key={c.id} className="py-3 flex items-start justify-between gap-3 text-sm">
                    <div>
                      <p className="font-semibold text-slate-900">{c.title}</p>
                      <p className="text-xs text-slate-500">
                        {c.issuer} {c.issuedDate ? `· ${c.issuedDate}` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteCert(c.id)}
                      aria-label={`Remove ${c.title}`}
                      className="p-1.5 text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {tab === 'security' && (
          <div className="bg-white border border-slate-200 rounded-xl p-6 max-w-lg space-y-4">
            <div className="flex items-center gap-2.5">
              <KeyRound className="w-5 h-5 text-indigo-700" />
              <h2 className="font-display text-lg font-bold text-slate-900">Account Security</h2>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Signed in as <strong>{user?.email}</strong> ({user?.role}). Passwords are managed securely via Firebase Authentication.
            </p>
            {hasPasswordProvider ? (
              <form onSubmit={handlePasswordUpdate} className="space-y-3 pt-2">
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-slate-700">Current Password</label>
                  <input
                    type="password"
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-slate-700">
                    New Password (min. 8 characters)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  className="px-4 py-2.5 rounded-lg bg-[#0f1b33] hover:bg-[#172747] text-white text-xs font-semibold"
                >
                  Update Password
                </button>
              </form>
            ) : (
              <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg p-3.5">
                You signed in with Google. Password management is handled through your Google Account security settings.
              </p>
            )}
          </div>
        )}
      </div>
    </AppShell>
  );
}
