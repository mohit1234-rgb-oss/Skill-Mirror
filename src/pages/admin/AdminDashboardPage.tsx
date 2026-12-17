import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Database, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { AppShell } from '../../components/AppShell.tsx';
import { useApp } from '../../context/AppContext.tsx';
import {
  type AdminOverviewData,
  type AdminUserListItem,
  deleteAdminCareerDoc,
  deleteAdminResourceDoc,
  loadAdminOverviewData,
  saveAdminCareerDoc,
  saveAdminResourceDoc,
  saveAdminSkillDoc,
  seedDefaultCatalogToFirestore,
  setAdminUserRoleDoc,
} from '../../lib/firestoreService.ts';
import { SEED_CAREERS, SEED_RESOURCES, SEED_SKILLS } from '../../shared/seedData.ts';
import {
  ALL_SKILL_CATEGORIES,
  type CareerCategory,
  type LearningResource,
  type ResourceAccessType,
  type ResourceType,
  type SkillCategory,
} from '../../shared/types.ts';

export function AdminDashboardPage() {
  const { user, workspace, publicCatalog, refreshPublicCatalog, refreshWorkspace } = useApp();
  const catalog = workspace?.catalog ?? publicCatalog;

  const [overview, setOverview] = useState<AdminOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);
  const [tab, setTab] = useState<'careers' | 'skills' | 'resources' | 'users'>('careers');
  const [notice, setNotice] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  // Career Form
  const [careerId, setCareerId] = useState('');
  const [careerTitle, setCareerTitle] = useState('');
  const [careerCategory, setCareerCategory] = useState<CareerCategory>('Software Engineering');
  const [careerDesc, setCareerDesc] = useState('');
  const [careerTechs, setCareerTechs] = useState('');
  const [careerSubjects, setCareerSubjects] = useState('');
  const [careerRequiredIds, setCareerRequiredIds] = useState('python, sql, git');

  // Skill Form
  const [skillId, setSkillId] = useState('');
  const [skillName, setSkillName] = useState('');
  const [skillCategory, setSkillCategory] = useState<SkillCategory>('Programming Languages');
  const [skillDesc, setSkillDesc] = useState('');
  const [skillPrereqs, setSkillPrereqs] = useState('');

  // Resource Form
  const [resId, setResId] = useState('');
  const [resTitle, setResTitle] = useState('');
  const [resProvider, setResProvider] = useState('');
  const [resUrl, setResUrl] = useState('');
  const [resDesc, setResDesc] = useState('');
  const [resType, setResType] = useState<ResourceType>('Documentation');
  const [resDifficulty, setResDifficulty] = useState<'Beginner' | 'Intermediate' | 'Advanced'>('Intermediate');
  const [resAccess, setResAccess] = useState<ResourceAccessType>('Free');
  const [resHours, setResHours] = useState(4);
  const [resSkills, setResSkills] = useState('sql');
  const [resCareers, setResCareers] = useState('backend-developer');
  const [resVerified, setResVerified] = useState(true);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const data = await loadAdminOverviewData();
      setOverview(data);
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Unable to load admin overview.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleSeedCatalog() {
    setSeeding(true);
    setErrMsg(null);
    setNotice(null);
    try {
      await seedDefaultCatalogToFirestore();
      await Promise.all([refreshPublicCatalog(), refreshWorkspace(), loadData()]);
      setNotice(
        `Default ${SEED_CAREERS.length} careers, ${SEED_SKILLS.length} skills, and ${SEED_RESOURCES.length} verified learning resources synced to Firestore.`,
      );
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Catalog seed failed.');
    } finally {
      setSeeding(false);
    }
  }

  async function handleSaveCareer(e: React.FormEvent) {
    e.preventDefault();
    setErrMsg(null);
    const reqList = careerRequiredIds
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
      .map((sid) => ({
        skillId: sid,
        requiredLevel: 3 as const,
        weight: 2 as const,
        importance: 'Core' as const,
      }));
    const normalizedCareerId = (careerId.trim() || careerTitle.trim()).toLowerCase();
    try {
      await saveAdminCareerDoc({
        id: normalizedCareerId,
        slug: normalizedCareerId,
        title: careerTitle.trim(),
        category: careerCategory,
        description: careerDesc.trim(),
        responsibilities: ['Design and build reliable engineering solutions'],
        requiredSkills: reqList.length > 0 ? reqList : [{ skillId: 'git', requiredLevel: 3, weight: 2, importance: 'Core' }],
        preferredSkills: [],
        technologies: careerTechs.split(',').map((s) => s.trim()).filter(Boolean),
        relevantSubjects: careerSubjects.split(',').map((s) => s.trim()).filter(Boolean),
        suggestedProjects: ['Build a tested portfolio application'],
        specialisations: [careerCategory],
      });
      await Promise.all([refreshPublicCatalog(), refreshWorkspace(), loadData()]);
      setCareerId('');
      setCareerTitle('');
      setCareerDesc('');
      setNotice('Career record saved to Firestore.');
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Failed to save career.');
    }
  }

  async function handleDeleteCareer(id: string) {
    setErrMsg(null);
    setNotice(null);
    try {
      await deleteAdminCareerDoc(id);
      await Promise.all([refreshPublicCatalog(), refreshWorkspace(), loadData()]);
      setNotice(`Removed career "${id}".`);
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Unable to delete career.');
    }
  }

  async function handleSaveSkill(e: React.FormEvent) {
    e.preventDefault();
    setErrMsg(null);
    setNotice(null);
    const normalizedSkillId = (skillId.trim() || skillName.trim()).toLowerCase();
    try {
      await saveAdminSkillDoc({
        id: normalizedSkillId,
        name: skillName.trim(),
        category: skillCategory,
        description: skillDesc.trim(),
        prerequisites: skillPrereqs.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean),
      });
      await Promise.all([refreshPublicCatalog(), refreshWorkspace(), loadData()]);
      setSkillId('');
      setSkillName('');
      setSkillDesc('');
      setSkillPrereqs('');
      setNotice('Skill record saved to Firestore.');
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Failed to save skill.');
    }
  }

  async function handleSaveResource(e: React.FormEvent) {
    e.preventDefault();
    setErrMsg(null);
    setNotice(null);
    const normalizedResId = (resId.trim() || resTitle.trim()).toLowerCase();
    try {
      await saveAdminResourceDoc({
        id: normalizedResId,
        title: resTitle.trim(),
        provider: resProvider.trim(),
        url: resUrl.trim(),
        description: resDesc.trim(),
        resourceType: resType,
        difficulty: resDifficulty,
        accessType: resAccess,
        estimatedHours: Number.isFinite(resHours) ? Math.max(0.5, Math.min(200, resHours)) : 1,
        skillIds: resSkills.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean),
        careerIds: resCareers.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean),
        verified: resVerified,
      });
      await Promise.all([refreshPublicCatalog(), refreshWorkspace(), loadData()]);
      setResId('');
      setResTitle('');
      setResProvider('');
      setResUrl('');
      setResDesc('');
      setNotice('Learning resource saved to Firestore.');
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Failed to save learning resource.');
    }
  }

  async function handleDeleteResource(resourceId: string, title: string) {
    setErrMsg(null);
    setNotice(null);
    try {
      await deleteAdminResourceDoc(resourceId);
      await Promise.all([refreshPublicCatalog(), refreshWorkspace(), loadData()]);
      setNotice(`Removed resource "${title}".`);
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Unable to delete learning resource.');
    }
  }

  async function handleToggleUserRole(target: AdminUserListItem) {
    if (!user) return;
    setErrMsg(null);
    setNotice(null);
    const nextRole = target.role === 'admin' ? 'student' : 'admin';
    try {
      await setAdminUserRoleDoc(target, nextRole, user.email);
      await loadData();
      setNotice(`Updated ${target.email} role to ${nextRole}.`);
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Unable to update user role.');
    }
  }

  return (
    <AppShell
      title="Administrator Console"
      breadcrumb="SkillMirror / Admin Portal"
      actions={
        <button
          type="button"
          onClick={handleSeedCatalog}
          disabled={seeding}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
        >
          <Database className="w-3.5 h-3.5" />
          <span>{seeding ? 'Syncing Catalog...' : 'Seed / Sync Default Catalog to Firestore'}</span>
        </button>
      }
    >
      <div className="space-y-6">
        {/* Stats Strip */}
        <section className="grid grid-cols-2 lg:grid-cols-5 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
            <p className="text-xs font-semibold text-slate-500">Registered Accounts</p>
            <p className="font-display text-2xl font-bold text-slate-900 font-mono tabular-nums">
              {loading ? '—' : overview?.stats.totalUsers ?? 0}
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
            <p className="text-xs font-semibold text-slate-500">Careers</p>
            <p className="font-display text-2xl font-bold text-slate-900 font-mono tabular-nums">
              {catalog.careers.length}
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
            <p className="text-xs font-semibold text-slate-500">Skills</p>
            <p className="font-display text-2xl font-bold text-slate-900 font-mono tabular-nums">
              {catalog.skills.length}
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
            <p className="text-xs font-semibold text-slate-500">Verified Resources</p>
            <p className="font-display text-2xl font-bold text-teal-700 font-mono tabular-nums">
              {catalog.resources.filter((r) => r.verified).length}/{catalog.resources.length}
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
            <p className="text-xs font-semibold text-slate-500">Firestore Seeded</p>
            <p className="font-display text-lg font-bold text-indigo-700">
              {overview?.stats.firestoreCatalogSeeded ? 'Synced' : 'Seed Pending'}
            </p>
          </div>
        </section>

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

        {/* Admin Tabs */}
        <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
          {[
            { id: 'careers', label: `Careers (${catalog.careers.length})` },
            { id: 'skills', label: `Skills (${catalog.skills.length})` },
            { id: 'resources', label: `Resources (${catalog.resources.length})` },
            { id: 'users', label: `Users & Roles (${overview?.users.length ?? 0})` },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id as typeof tab);
                setErrMsg(null);
                setNotice(null);
              }}
              className={`px-4 py-2 rounded-lg text-xs font-semibold ${
                tab === item.id
                  ? 'bg-[#0f1b33] text-white'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {tab === 'careers' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <form
              onSubmit={handleSaveCareer}
              className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-3 h-fit"
            >
              <h2 className="font-display text-base font-bold text-slate-900">Add / Update Career</h2>
              <input
                type="text"
                aria-label="Career slug ID"
                value={careerId}
                onChange={(e) => setCareerId(e.target.value)}
                placeholder="Slug ID (optional, e.g. platform-engineer)"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
              <input
                type="text"
                aria-label="Career title"
                required
                minLength={2}
                value={careerTitle}
                onChange={(e) => setCareerTitle(e.target.value)}
                placeholder="Career Title"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
              <select
                aria-label="Career category"
                value={careerCategory}
                onChange={(e) => setCareerCategory(e.target.value as CareerCategory)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
              >
                <option value="Software Engineering">Software Engineering</option>
                <option value="Data and Artificial Intelligence">Data and Artificial Intelligence</option>
                <option value="Cloud and Security">Cloud and Security</option>
                <option value="Advanced Technical Careers">Advanced Technical Careers</option>
              </select>
              <textarea
                rows={3}
                aria-label="Career description"
                required
                minLength={10}
                value={careerDesc}
                onChange={(e) => setCareerDesc(e.target.value)}
                placeholder="Role description (min 10 chars)"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
              <input
                type="text"
                aria-label="Required skill IDs"
                value={careerRequiredIds}
                onChange={(e) => setCareerRequiredIds(e.target.value)}
                placeholder="Required skill IDs (comma-separated)"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
              <input
                type="text"
                aria-label="Career technologies"
                value={careerTechs}
                onChange={(e) => setCareerTechs(e.target.value)}
                placeholder="Technologies (comma-separated)"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
              <input
                type="text"
                aria-label="Relevant academic subjects"
                value={careerSubjects}
                onChange={(e) => setCareerSubjects(e.target.value)}
                placeholder="Relevant subjects (comma-separated)"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Save Career to Firestore</span>
              </button>
            </form>

            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 divide-y divide-slate-100 max-h-[600px] overflow-y-auto">
              {catalog.careers.map((c) => (
                <div key={c.id} className="py-3 flex items-center justify-between gap-4 text-sm">
                  <div>
                    <p className="font-semibold text-slate-900">{c.title}</p>
                    <p className="text-xs text-slate-500">
                      {c.category} · {c.requiredSkills.length} req. skills
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteCareer(c.id)}
                    aria-label={`Delete ${c.title}`}
                    className="p-1.5 text-slate-400 hover:text-rose-600"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'skills' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <form
              onSubmit={handleSaveSkill}
              className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-3 h-fit"
            >
              <h2 className="font-display text-base font-bold text-slate-900">Add / Update Skill</h2>
              <input
                type="text"
                aria-label="Skill ID"
                value={skillId}
                onChange={(e) => setSkillId(e.target.value)}
                placeholder="Skill ID (e.g. graphql)"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
              <input
                type="text"
                aria-label="Skill name"
                required
                minLength={2}
                value={skillName}
                onChange={(e) => setSkillName(e.target.value)}
                placeholder="Skill Name"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
              <select
                aria-label="Skill category"
                value={skillCategory}
                onChange={(e) => setSkillCategory(e.target.value as SkillCategory)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
              >
                {ALL_SKILL_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
              <textarea
                rows={2}
                aria-label="Skill description"
                required
                minLength={4}
                value={skillDesc}
                onChange={(e) => setSkillDesc(e.target.value)}
                placeholder="Skill description (min 4 chars)"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
              <input
                type="text"
                aria-label="Prerequisite skill IDs"
                value={skillPrereqs}
                onChange={(e) => setSkillPrereqs(e.target.value)}
                placeholder="Prerequisite skill IDs (comma-separated)"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Save Skill to Firestore</span>
              </button>
            </form>

            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 divide-y divide-slate-100 max-h-[600px] overflow-y-auto">
              {catalog.skills.map((sk) => (
                <div key={sk.id} className="py-3 text-sm">
                  <p className="font-semibold text-slate-900">
                    {sk.name} <span className="font-mono text-xs text-slate-400">({sk.id})</span>
                  </p>
                  <p className="text-xs text-slate-500">
                    {sk.category}
                    {sk.prerequisites.length > 0 ? ` · Prereqs: ${sk.prerequisites.join(', ')}` : ''}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'resources' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <form
              onSubmit={handleSaveResource}
              className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-3 h-fit"
            >
              <h2 className="font-display text-base font-bold text-slate-900">
                Add / Update Learning Resource
              </h2>
              <input
                type="text"
                aria-label="Resource ID"
                value={resId}
                onChange={(e) => setResId(e.target.value)}
                placeholder="Resource ID (optional)"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
              <input
                type="text"
                aria-label="Resource title"
                required
                minLength={2}
                value={resTitle}
                onChange={(e) => setResTitle(e.target.value)}
                placeholder="Resource Title"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
              <input
                type="text"
                aria-label="Resource provider"
                required
                minLength={2}
                value={resProvider}
                onChange={(e) => setResProvider(e.target.value)}
                placeholder="Provider (e.g. MDN, PostgreSQL, MIT OCW)"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
              <input
                type="url"
                aria-label="Resource URL"
                required
                minLength={10}
                value={resUrl}
                onChange={(e) => setResUrl(e.target.value)}
                placeholder="https://..."
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
              <textarea
                rows={2}
                aria-label="Resource description"
                required
                minLength={5}
                value={resDesc}
                onChange={(e) => setResDesc(e.target.value)}
                placeholder="Description (min 5 chars)"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
              <div className="grid grid-cols-2 gap-2">
                <select
                  aria-label="Resource type"
                  value={resType}
                  onChange={(e) => setResType(e.target.value as ResourceType)}
                  className="px-2.5 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                >
                  {['Documentation', 'Course', 'Video Tutorial', 'Book', 'Coding Practice', 'Technical Article', 'Project Guide'].map(
                    (t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ),
                  )}
                </select>
                <select
                  aria-label="Resource difficulty"
                  value={resDifficulty}
                  onChange={(e) => setResDifficulty(e.target.value as typeof resDifficulty)}
                  className="px-2.5 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                >
                  <option value="Beginner">Beginner</option>
                  <option value="Intermediate">Intermediate</option>
                  <option value="Advanced">Advanced</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <select
                  aria-label="Resource access type"
                  value={resAccess}
                  onChange={(e) => setResAccess(e.target.value as ResourceAccessType)}
                  className="px-2.5 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                >
                  <option value="Free">Free</option>
                  <option value="Free Audit / Paid Certificate">Free Audit / Paid Certificate</option>
                  <option value="Freemium">Freemium</option>
                  <option value="Paid">Paid</option>
                </select>
                <input
                  type="number"
                  aria-label="Estimated learning hours"
                  min={0.5}
                  max={200}
                  step={0.5}
                  value={resHours}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setResHours(Number.isFinite(v) ? Math.max(0.5, Math.min(200, v)) : 0.5);
                  }}
                  className="px-2.5 py-2 rounded-lg border border-slate-300 text-xs font-mono"
                />
              </div>
              <input
                type="text"
                aria-label="Target skill IDs"
                value={resSkills}
                onChange={(e) => setResSkills(e.target.value)}
                placeholder="Skill IDs (comma-separated)"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
              <input
                type="text"
                aria-label="Target career IDs"
                value={resCareers}
                onChange={(e) => setResCareers(e.target.value)}
                placeholder="Career IDs (comma-separated)"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={resVerified}
                  onChange={(e) => setResVerified(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-600"
                />
                <span>Verified official / reputable link</span>
              </label>
              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Save Resource to Firestore</span>
              </button>
            </form>

            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 divide-y divide-slate-100 max-h-[600px] overflow-y-auto">
              {catalog.resources.map((r) => (
                <div key={r.id} className="py-3 flex items-start justify-between gap-4 text-sm">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900">{r.title}</p>
                    <p className="text-xs text-slate-500 truncate">
                      {r.provider} · {r.resourceType} · {r.verified ? 'Verified' : 'Unverified'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteResource(r.id, r.title)}
                    aria-label={`Delete ${r.title}`}
                    className="p-1.5 text-slate-400 hover:text-rose-600 shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'users' && (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="p-5 border-b border-slate-200 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-indigo-700" />
              <h2 className="font-display text-base font-bold text-slate-900">
                User Role Administration
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="py-3 px-4 font-semibold">Name</th>
                    <th className="py-3 px-4 font-semibold">Email</th>
                    <th className="py-3 px-4 font-semibold">Role</th>
                    <th className="py-3 px-4 font-semibold">Created</th>
                    <th className="py-3 px-4 font-semibold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(overview?.users ?? []).map((u) => (
                    <tr key={u.uid}>
                      <td className="py-3 px-4 font-medium text-slate-900">{u.fullName}</td>
                      <td className="py-3 px-4 text-slate-600">{u.email}</td>
                      <td className="py-3 px-4 font-mono text-xs font-semibold">
                        {u.role}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-500 tabular-nums">
                        {u.createdAt.slice(0, 10)}
                      </td>
                      <td className="py-3 px-4 text-right">
                        {u.uid !== user?.id && (
                          <button
                            type="button"
                            onClick={() => handleToggleUserRole(u)}
                            className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            {u.role === 'admin' ? 'Demote to Student' : 'Grant Admin'}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
