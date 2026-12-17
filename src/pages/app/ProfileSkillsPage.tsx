import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  KeyRound,
  Lock,
  Plus,
  QrCode,
  Save,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserCircle,
} from 'lucide-react';
import { AppShell } from '../../components/AppShell.tsx';
import { OptionalProfileSections } from '../../components/OptionalProfileSections.tsx';
import { useApp } from '../../context/AppContext.tsx';
import {
  type TotpSecret,
  beginTotpMfaEnrollment,
  changeCurrentPassword,
  confirmTotpMfaEnrollment,
  formatMfaError,
  getEnrolledMfaFactors,
  reauthenticateActiveUser,
  unenrollMfaFactor,
} from '../../lib/firebase.ts';
import {
  findDuplicateSkill,
  inferSkillCategory,
  levelToSelfDeclaredTag,
  matchCatalogSkillExactOrAlias,
  normalizeSkillSlug,
  tagToDefaultLevel,
} from '../../shared/skillHelpers.ts';
import {
  ALL_SKILL_CATEGORIES,
  PROFICIENCY_DESCRIPTIONS,
  PROFICIENCY_LABELS,
  type CareerCategory,
  type ProficiencyLevel,
  type SelfDeclaredTag,
  type SkillCategory,
  type StudentSkill,
} from '../../shared/types.ts';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const CAREER_DOMAINS: CareerCategory[] = [
  'Software Engineering',
  'Data and Artificial Intelligence',
  'Cloud and Security',
  'Advanced Technical Careers',
];
const AVATAR_PRESETS = [
  '/avatars/avatar-1.svg',
  '/avatars/avatar-2.svg',
  '/avatars/avatar-3.svg',
  '/avatars/avatar-4.svg',
];
const SELF_DECLARED_TAGS: SelfDeclaredTag[] = ['Not Sure', 'Beginner', 'Intermediate', 'Advanced'];

export function ProfileSkillsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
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
    deleteEntireAccount,
  } = useApp();

  const initialTab = (searchParams.get('tab') as 'skills' | 'profile' | 'projects' | 'security') || 'skills';
  const [tab, setTab] = useState<'skills' | 'profile' | 'projects' | 'security'>(
    ['skills', 'profile', 'projects', 'security'].includes(initialTab) ? initialTab : 'skills',
  );
  const [notice, setNotice] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [avatarLoadError, setAvatarLoadError] = useState(false);

  // Flexible Skill Builder state
  const [editingDocId, setEditingDocId] = useState<string | null>(null);
  const [skillNameInput, setSkillNameInput] = useState('');
  const [skillCategoryInput, setSkillCategoryInput] = useState<SkillCategory>('Programming Languages');
  const [categoryTouched, setCategoryTouched] = useState(false);
  const [selfTagInput, setSelfTagInput] = useState<SelfDeclaredTag>('Intermediate');
  const [skillLevel, setSkillLevel] = useState<ProficiencyLevel>(3);
  const [skillNotes, setSkillNotes] = useState('');
  const [savingSkill, setSavingSkill] = useState(false);

  // Personal + Academic Profile fields
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [location, setLocation] = useState('');
  const [bio, setBio] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');
  const [graduationYear, setGraduationYear] = useState('');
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
  const [savingProfile, setSavingProfile] = useState(false);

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

  // Account Security: Password Change + 2FA/MFA + Deletion
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');

  const [mfaFactors, setMfaFactors] = useState(() => getEnrolledMfaFactors(firebaseUser));
  const [totpSetup, setTotpSetup] = useState<{
    secret: TotpSecret;
    secretKey: string;
    otpauthUrl: string;
    qrDataUrl: string;
  } | null>(null);
  const [totpDisplayName, setTotpDisplayName] = useState('Authenticator App');
  const [totpVerifyCode, setTotpVerifyCode] = useState('');
  const [mfaBusy, setMfaBusy] = useState(false);
  const [mfaReauthNeeded, setMfaReauthNeeded] = useState<{
    pendingAction: 'enable' | 'disable';
    factorUid?: string;
  } | null>(null);
  const [reauthPassword, setReauthPassword] = useState('');

  // Permanent Account Deletion modal
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deletePassword, setDeletePassword] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteModalErr, setDeleteModalErr] = useState<string | null>(null);

  const catalogSkills = workspace?.catalog.skills ?? [];

  useEffect(() => {
    const paramTab = searchParams.get('tab');
    if (paramTab && ['skills', 'profile', 'projects', 'security'].includes(paramTab)) {
      setTab(paramTab as typeof tab);
    }
  }, [searchParams]);

  useEffect(() => {
    setMfaFactors(getEnrolledMfaFactors(firebaseUser));
  }, [firebaseUser]);

  useEffect(() => {
    const p = workspace?.profile;
    if (!p) {
      if (user) {
        setFullName((prev) => prev || user.fullName || '');
      }
      return;
    }
    setFullName(p.fullName || user?.fullName || '');
    setPhone(p.phone ?? '');
    setLocation(p.location ?? '');
    setBio(p.bio ?? '');
    setPhotoUrl(p.photoUrl ?? '');
    setAvatarLoadError(false);
    setGraduationYear(p.graduationYear ?? '');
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
  }, [workspace?.profile, user]);

  const hasPasswordProvider = Boolean(
    firebaseUser?.providerData.some((p) => p.providerId === 'password'),
  );

  const matchingCatalogSuggestions = useMemo(() => {
    const q = skillNameInput.trim().toLowerCase();
    if (!q) return catalogSkills.slice(0, 8);
    return catalogSkills
      .filter((s) => s.name.toLowerCase().includes(q) || s.category.toLowerCase().includes(q))
      .slice(0, 8);
  }, [catalogSkills, skillNameInput]);

  const duplicateMatch = useMemo(() => {
    if (!skillNameInput.trim()) return null;
    return findDuplicateSkill(
      workspace?.skills ?? [],
      skillNameInput,
      editingDocId ?? undefined,
    );
  }, [editingDocId, skillNameInput, workspace?.skills]);

  function switchTab(next: typeof tab) {
    setTab(next);
    setSearchParams({ tab: next });
    setNotice(null);
    setErrMsg(null);
  }

  function handleSkillNameChange(val: string) {
    setSkillNameInput(val);
    if (!categoryTouched && val.trim().length >= 2) {
      setSkillCategoryInput(inferSkillCategory(val, catalogSkills));
    }
  }

  function handlePickSuggestion(name: string, category: SkillCategory) {
    setSkillNameInput(name);
    setSkillCategoryInput(category);
    setCategoryTouched(true);
  }

  function handleTagSelect(tag: SelfDeclaredTag) {
    setSelfTagInput(tag);
    setSkillLevel(tagToDefaultLevel(tag));
  }

  function handleBeginEditSkill(sk: StudentSkill) {
    setEditingDocId(sk.id);
    setSkillNameInput(sk.skillName);
    setSkillCategoryInput(sk.category);
    setCategoryTouched(true);
    const selfLvl = sk.selfDeclaredLevel ?? (sk.assessed ? sk.proficiency : 0);
    setSkillLevel(selfLvl);
    setSelfTagInput(sk.selfDeclaredTag ?? levelToSelfDeclaredTag(selfLvl));
    setSkillNotes(sk.notes ?? '');
    setNotice(null);
    setErrMsg(null);
  }

  function resetSkillForm() {
    setEditingDocId(null);
    setSkillNameInput('');
    setSkillCategoryInput('Programming Languages');
    setCategoryTouched(false);
    setSelfTagInput('Intermediate');
    setSkillLevel(3);
    setSkillNotes('');
  }

  async function submitSkillRecord(goToAssessment = false) {
    setErrMsg(null);
    setNotice(null);
    const cleanName = skillNameInput.trim();
    if (cleanName.length < 1 || cleanName.length > 100) {
      setErrMsg('Please enter a skill name (1 to 100 characters).');
      return;
    }

    const dup = findDuplicateSkill(
      workspace?.skills ?? [],
      cleanName,
      editingDocId ?? undefined,
    );

    const catalogMatch = matchCatalogSkillExactOrAlias(cleanName, catalogSkills);
    const targetDocId = editingDocId ?? dup?.id ?? (catalogMatch ? catalogMatch.id : normalizeSkillSlug(cleanName));
    const targetSkillId = dup?.skillId ?? (catalogMatch ? catalogMatch.id : normalizeSkillSlug(cleanName));
    const resolvedCategory = catalogMatch ? catalogMatch.category : skillCategoryInput;

    setSavingSkill(true);
    try {
      await upsertSkill({
        skillDocId: targetDocId,
        skillId: targetSkillId,
        skillName: catalogMatch ? catalogMatch.name : cleanName,
        category: resolvedCategory,
        proficiency: skillLevel,
        assessed: skillLevel > 0,
        notes: skillNotes.trim(),
        selfDeclaredTag: selfTagInput,
        selfDeclaredLevel: skillLevel,
        isCustom: !catalogMatch,
        mappedCatalogSkillId: catalogMatch?.id ?? null,
      });

      const savedLabel = catalogMatch ? catalogMatch.name : cleanName;
      resetSkillForm();

      if (goToAssessment) {
        navigate(`/app/assessments?skill=${encodeURIComponent(targetSkillId)}`);
        return;
      }

      setNotice(
        dup && !editingDocId
          ? `Updated existing "${savedLabel}" (${selfTagInput}) without overwriting any assessment score.`
          : `Saved "${savedLabel}" (${selfTagInput}) to your Skill Inventory.`,
      );
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Unable to save skill.');
    } finally {
      setSavingSkill(false);
    }
  }

  async function handleSaveSkillForm(e: React.FormEvent) {
    e.preventDefault();
    await submitSkillRecord(false);
  }

  async function handleQuickSelfDeclared(sk: StudentSkill, level: ProficiencyLevel) {
    setErrMsg(null);
    const nextTag = levelToSelfDeclaredTag(level);
    try {
      await upsertSkill({
        skillDocId: sk.id,
        skillId: sk.skillId,
        skillName: sk.skillName,
        category: sk.category,
        proficiency: level,
        assessed: level > 0,
        notes: sk.notes,
        selfDeclaredTag: nextTag,
        selfDeclaredLevel: level,
        isCustom: sk.isCustom,
        mappedCatalogSkillId: sk.mappedCatalogSkillId ?? null,
      });
      setNotice(
        `Updated self-declared level for ${sk.skillName} to ${nextTag} (${PROFICIENCY_LABELS[level]}).`,
      );
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Unable to update self-declared level.');
    }
  }

  async function handleDeleteSkill(skillDocId: string, skillName: string) {
    setErrMsg(null);
    try {
      await deleteSkill(skillDocId);
      if (editingDocId === skillDocId) resetSkillForm();
      setNotice(`Removed "${skillName}" from your skill inventory.`);
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Unable to remove skill.');
    }
  }

  async function handleSaveProfileForm(e: React.FormEvent) {
    e.preventDefault();
    setErrMsg(null);
    setNotice(null);

    if (fullName.trim().length < 2) {
      setErrMsg('Full name must be at least 2 characters.');
      return;
    }
    const cleanPhone = phone.trim();
    if (cleanPhone && !/^[+0-9()\-\s]{7,25}$/.test(cleanPhone)) {
      setErrMsg('Please enter a valid contact phone number (7–25 digits/symbols) or leave it blank.');
      return;
    }
    const cleanPhoto = photoUrl.trim();
    if (
      cleanPhoto &&
      !/^https?:\/\/.+$/i.test(cleanPhoto) &&
      !/^\/avatars\/[a-zA-Z0-9_-]+\.svg$/.test(cleanPhoto)
    ) {
      setErrMsg('Profile photo must be an https:// image URL or one of the preset avatars.');
      return;
    }

    setSavingProfile(true);
    try {
      await saveProfile({
        fullName: fullName.trim(),
        phone: cleanPhone,
        location: location.trim(),
        bio: bio.trim(),
        photoUrl: cleanPhoto,
        graduationYear: graduationYear.trim(),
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
      setNotice('Personal, academic, and study availability information saved.');
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Failed to update profile.');
    } finally {
      setSavingProfile(false);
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
      setNotice('Project added and Evidence proficiency track updated.');
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Unable to add project.');
    }
  }

  async function handleDeleteProject(projectId: string) {
    setErrMsg(null);
    try {
      await deleteProject(projectId);
      setNotice('Project removed and Evidence proficiency recalculated.');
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
      setNotice('Certification added and Evidence proficiency updated.');
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Unable to add certification.');
    }
  }

  async function handleDeleteCert(certId: string) {
    setErrMsg(null);
    try {
      await deleteCertification(certId);
      setNotice('Certification removed and Evidence proficiency recalculated.');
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

  async function handleBeginTotpSetup() {
    setErrMsg(null);
    setNotice(null);
    setMfaBusy(true);
    try {
      const setup = await beginTotpMfaEnrollment();
      setTotpSetup(setup);
      setTotpVerifyCode('');
      setMfaReauthNeeded(null);
    } catch (err) {
      const formatted = formatMfaError(err);
      if (formatted === 'REAUTH_REQUIRED') {
        setMfaReauthNeeded({ pendingAction: 'enable' });
      } else {
        setErrMsg(formatted);
      }
    } finally {
      setMfaBusy(false);
    }
  }

  async function handleConfirmTotpEnrollment(e: React.FormEvent) {
    e.preventDefault();
    if (!totpSetup) return;
    setErrMsg(null);
    setNotice(null);
    setMfaBusy(true);
    try {
      await confirmTotpMfaEnrollment(totpSetup.secret, totpVerifyCode, totpDisplayName);
      setMfaFactors(getEnrolledMfaFactors(firebaseUser));
      setTotpSetup(null);
      setTotpVerifyCode('');
      setNotice('Two-Step Verification (TOTP Authenticator) is now active on your account.');
    } catch (err) {
      setErrMsg(formatMfaError(err));
    } finally {
      setMfaBusy(false);
    }
  }

  async function handleDisableMfaFactor(factorUid: string) {
    setErrMsg(null);
    setNotice(null);
    setMfaBusy(true);
    try {
      await unenrollMfaFactor(factorUid);
      setMfaFactors(getEnrolledMfaFactors(firebaseUser));
      setNotice('Two-Step Verification factor removed from your account.');
    } catch (err) {
      const formatted = formatMfaError(err);
      if (formatted === 'REAUTH_REQUIRED') {
        setMfaReauthNeeded({ pendingAction: 'disable', factorUid });
      } else {
        setErrMsg(formatted);
      }
    } finally {
      setMfaBusy(false);
    }
  }

  async function handleReauthAndRetryMfa(e: React.FormEvent) {
    e.preventDefault();
    if (!mfaReauthNeeded) return;
    setErrMsg(null);
    setMfaBusy(true);
    try {
      await reauthenticateActiveUser(reauthPassword);
      setReauthPassword('');
      const pending = mfaReauthNeeded;
      setMfaReauthNeeded(null);
      if (pending.pendingAction === 'enable') {
        const setup = await beginTotpMfaEnrollment();
        setTotpSetup(setup);
      } else if (pending.pendingAction === 'disable' && pending.factorUid) {
        await unenrollMfaFactor(pending.factorUid);
        setMfaFactors(getEnrolledMfaFactors(firebaseUser));
        setNotice('Two-Step Verification factor removed from your account.');
      }
    } catch (err) {
      setErrMsg(formatMfaError(err));
    } finally {
      setMfaBusy(false);
    }
  }

  async function handlePermanentAccountDelete(e: React.FormEvent) {
    e.preventDefault();
    if (deleteConfirmText.trim() !== 'DELETE') {
      setDeleteModalErr('Please type DELETE in uppercase to confirm permanent account deletion.');
      return;
    }
    setDeleteModalErr(null);
    setDeletingAccount(true);
    try {
      await deleteEntireAccount(hasPasswordProvider ? deletePassword : undefined);
      setDeleteModalOpen(false);
      navigate('/', { replace: true });
    } catch (err) {
      setDeleteModalErr(formatMfaError(err));
    } finally {
      setDeletingAccount(false);
    }
  }

  const profile = workspace?.profile;
  const effectivePhotoUrl = photoUrl || profile?.photoUrl || '';
  const initials = (profile?.fullName || user?.fullName || 'S')
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  return (
    <AppShell
      title="Student Profile, Skills & Security"
      breadcrumb="SkillMirror / Profile & Skills"
      actions={
        <div className="flex items-center gap-3">
          <Link
            to="/app/assessments"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
          >
            <ClipboardCheck className="w-3.5 h-3.5" />
            <span>Skill Assessments</span>
          </Link>
          <span
            title="Tracks core onboarding items only — optional sections are completely voluntary and never affect technical skill ratings."
            className="font-mono text-xs font-semibold text-teal-700 tabular-nums hidden sm:inline"
          >
            {workspace?.profileCompletion.percentage ?? 0}% Core Setup
          </span>
        </div>
      }
    >
      <div className="space-y-6">
        {/* Student Identity Header Summary */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            {effectivePhotoUrl && !avatarLoadError ? (
              <img
                src={effectivePhotoUrl}
                alt={profile?.fullName || 'Student profile'}
                onError={() => setAvatarLoadError(true)}
                className="w-16 h-16 rounded-2xl object-cover border border-slate-200 bg-slate-100 shrink-0"
              />
            ) : (
              <div className="w-16 h-16 rounded-2xl bg-[#0f1b33] text-teal-300 font-display font-bold text-xl flex items-center justify-center shrink-0">
                {initials || <UserCircle className="w-8 h-8" />}
              </div>
            )}
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-lg font-bold text-slate-900 truncate">
                  {profile?.fullName || user?.fullName}
                </h2>
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                  {mfaFactors.length > 0 ? '2FA Active' : '2FA Off'}
                </span>
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                  {firebaseUser?.emailVerified ? 'Email Verified' : 'Email Unverified'}
                </span>
              </div>
              <p className="text-xs text-slate-600 truncate">
                {profile?.degree || 'B.Tech'} · {profile?.department || 'Engineering'}
                {profile?.graduationYear ? ` · Class of ${profile.graduationYear}` : ''}
                {profile?.location ? ` · ${profile.location}` : ''}
              </p>
              {profile?.bio && (
                <p className="text-xs text-slate-500 line-clamp-1">{profile.bio}</p>
              )}
              {(workspace?.optionalSections ?? []).some((sec) => sec.visibility === 'visible') && (
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  {workspace!.optionalSections
                    .filter((sec) => sec.visibility === 'visible')
                    .slice(0, 4)
                    .map((sec) => (
                      <button
                        key={sec.id}
                        type="button"
                        onClick={() => switchTab('profile')}
                        className="text-[11px] font-medium px-2 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200 hover:bg-indigo-100"
                      >
                        {sec.title} ({sec.entries.length})
                      </button>
                    ))}
                </div>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => switchTab('profile')}
              className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800"
            >
              Edit Profile Details
            </button>
            <Link
              to="/app/assessments?tab=overview"
              className="px-3.5 py-2 rounded-lg bg-[#0f1b33] hover:bg-[#172747] text-white text-xs font-semibold"
            >
              Skill Overview Report
            </Link>
          </div>
        </section>

        {/* Sub-navigation Tabs */}
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
          {[
            { id: 'skills', label: `Skills Inventory (${workspace?.skills.length ?? 0})` },
            { id: 'profile', label: 'Personal & Academic Info' },
            { id: 'projects', label: `Projects & Certs (${(workspace?.projects.length ?? 0) + (workspace?.certifications.length ?? 0)})` },
            { id: 'security', label: 'Account Security & Privacy' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => switchTab(item.id as typeof tab)}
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

        {/* TAB 1: FLEXIBLE SKILLS INVENTORY */}
        {tab === 'skills' && (
          <div className="space-y-6">
            {/* Fresher Support CTA */}
            <div className="bg-[#0f1b33] text-white rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <p className="text-xs font-semibold text-teal-300 uppercase tracking-wider flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Starting From Scratch?</span>
                </p>
                <p className="font-display text-base font-bold">
                  I don&apos;t have any skills yet — Help me discover my starting point.
                </p>
                <p className="text-xs text-slate-300">
                  Take a supportive timed baseline tailored to your degree and interests, then review and accept starter skills into your inventory.
                </p>
              </div>
              <Link
                to="/app/assessments?mode=fresher"
                className="px-4 py-2.5 rounded-lg bg-teal-500 hover:bg-teal-400 text-slate-950 text-xs font-bold whitespace-nowrap shrink-0 text-center"
              >
                Start Fresher Discovery
              </Link>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <form
                onSubmit={handleSaveSkillForm}
                className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4 h-fit"
              >
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-base font-bold text-slate-900">
                    {editingDocId ? 'Edit Skill Entry' : 'Add Any Skill (Catalog or Custom)'}
                  </h2>
                  {editingDocId && (
                    <button
                      type="button"
                      onClick={resetSkillForm}
                      className="text-xs font-semibold text-indigo-700 hover:underline"
                    >
                      Cancel Edit
                    </button>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="skill-name-input" className="block text-xs font-semibold text-slate-700">
                    Skill Name (Type any technical, analytical, design, or communication skill)
                  </label>
                  <input
                    id="skill-name-input"
                    type="text"
                    required
                    maxLength={100}
                    value={skillNameInput}
                    onChange={(e) => handleSkillNameChange(e.target.value)}
                    placeholder="e.g. Python, Public Speaking, Figma, Robotics, Financial Modeling..."
                    className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  />
                  {matchingCatalogSuggestions.length > 0 && !editingDocId && (
                    <div className="pt-1">
                      <p className="text-[11px] text-slate-500 mb-1.5">
                        Suggestions (or keep typing to add your own custom skill):
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {matchingCatalogSuggestions.map((s) => (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => handlePickSuggestion(s.name, s.category)}
                            className="px-2.5 py-1 rounded border border-slate-200 bg-slate-50 hover:bg-indigo-50 hover:border-indigo-300 text-xs text-slate-700 font-medium"
                          >
                            {s.name}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {duplicateMatch && (
                  <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-950">
                    <strong>{duplicateMatch.skillName}</strong> is already in your inventory (Self-Declared:{' '}
                    {duplicateMatch.selfDeclaredTag ?? 'Not Sure'}). Saving will update its self-declared details while preserving any existing Assessment score.
                  </div>
                )}

                <div className="space-y-1.5">
                  <label htmlFor="skill-category-select" className="block text-xs font-semibold text-slate-700">
                    Skill Category
                  </label>
                  <select
                    id="skill-category-select"
                    value={skillCategoryInput}
                    onChange={(e) => {
                      setSkillCategoryInput(e.target.value as SkillCategory);
                      setCategoryTouched(true);
                    }}
                    className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm bg-white"
                  >
                    {ALL_SKILL_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-2">
                  <p className="text-xs font-semibold text-slate-700">Self-Declared Level</p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                    {SELF_DECLARED_TAGS.map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => handleTagSelect(tag)}
                        className={`px-2.5 py-2 rounded-lg border text-xs font-semibold transition-colors ${
                          selfTagInput === tag
                            ? 'bg-indigo-600 text-white border-indigo-600'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        {tag}
                      </button>
                    ))}
                  </div>
                  <select
                    aria-label="Fine-grained proficiency scale"
                    value={skillLevel}
                    onChange={(e) => {
                      const lvl = Number(e.target.value) as ProficiencyLevel;
                      setSkillLevel(lvl);
                      setSelfTagInput(levelToSelfDeclaredTag(lvl));
                    }}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                  >
                    {([0, 1, 2, 3, 4, 5] as ProficiencyLevel[]).map((lvl) => (
                      <option key={lvl} value={lvl}>
                        {lvl === 0 ? '0 — Not Sure / Unassessed' : `${lvl} — ${PROFICIENCY_LABELS[lvl]}`}
                      </option>
                    ))}
                  </select>
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    {PROFICIENCY_DESCRIPTIONS[skillLevel]}
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="skill-notes-input" className="block text-xs font-semibold text-slate-700">
                    Context / Notes (Optional)
                  </label>
                  <input
                    id="skill-notes-input"
                    type="text"
                    maxLength={400}
                    value={skillNotes}
                    onChange={(e) => setSkillNotes(e.target.value)}
                    placeholder="e.g. Completed Sem 5 lab or club workshop"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>

                <div className="flex flex-col sm:flex-row gap-2 pt-1">
                  <button
                    type="submit"
                    disabled={savingSkill}
                    className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold disabled:opacity-60"
                  >
                    <Plus className="w-4 h-4" />
                    <span>{savingSkill ? 'Saving...' : editingDocId ? 'Update Skill' : 'Save Skill'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={savingSkill || !skillNameInput.trim()}
                    onClick={() => submitSkillRecord(true)}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg border border-teal-600 text-teal-800 bg-teal-50 hover:bg-teal-100 text-xs font-semibold disabled:opacity-50"
                  >
                    <ClipboardCheck className="w-4 h-4" />
                    <span>Save &amp; Assess</span>
                  </button>
                </div>
              </form>

              <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-base font-bold text-slate-900">
                      Your Skill Inventory (3 Proficiency Tracks)
                    </h2>
                    <p className="text-xs text-slate-500">
                      Self-Declared, Timed Assessment, and Project/Cert Evidence are tracked independently.
                    </p>
                  </div>
                  <Link
                    to="/app/assessments?tab=overview"
                    className="text-xs font-semibold text-indigo-700 hover:underline whitespace-nowrap shrink-0"
                  >
                    Consolidated Report
                  </Link>
                </div>

                {(workspace?.skills ?? []).length === 0 ? (
                  <div className="p-8 border border-dashed border-slate-300 rounded-lg text-center space-y-3">
                    <p className="text-sm font-semibold text-slate-700">No skills recorded yet</p>
                    <p className="text-xs text-slate-500 max-w-md mx-auto">
                      Add any technical or non-technical skill on the left, or launch the Fresher Discovery Assessment above if you are starting fresh.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {workspace!.skills.map((sk) => {
                      const selfLvl = sk.selfDeclaredLevel ?? (sk.assessed ? sk.proficiency : 0);
                      const hasAssessed = sk.assessedLevel !== null && sk.assessedLevel !== undefined && sk.assessedLevel > 0;
                      const hasEvidence = sk.evidenceLevel !== null && sk.evidenceLevel !== undefined && sk.evidenceLevel > 0;
                      return (
                        <div key={sk.id} className="py-4 space-y-2.5">
                          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <p className="text-sm font-bold text-slate-900">{sk.skillName}</p>
                                <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                                  {sk.category}
                                </span>
                                {sk.isCustom && (
                                  <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200">
                                    Custom Skill
                                  </span>
                                )}
                              </div>
                              {sk.notes && <p className="text-xs text-slate-500 mt-0.5">{sk.notes}</p>}
                            </div>

                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                              <Link
                                to={`/app/assessments?skill=${encodeURIComponent(sk.skillId)}`}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold"
                              >
                                <ClipboardCheck className="w-3.5 h-3.5" />
                                <span>{hasAssessed ? 'Retake Test' : 'Assess Skill'}</span>
                              </Link>
                              <button
                                type="button"
                                onClick={() => handleBeginEditSkill(sk)}
                                className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteSkill(sk.id, sk.skillName)}
                                aria-label={`Remove ${sk.skillName}`}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>

                          {/* 3 Explicit Non-Overwriting Proficiency Signals */}
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
                              <span className="text-slate-500 font-medium">Self-Declared</span>
                              <select
                                aria-label={`Self-declared proficiency for ${sk.skillName}`}
                                value={selfLvl}
                                onChange={(e) =>
                                  handleQuickSelfDeclared(sk, Number(e.target.value) as ProficiencyLevel)
                                }
                                className="font-mono font-semibold text-slate-900 bg-white border border-slate-300 rounded px-1.5 py-0.5 text-xs"
                              >
                                {([0, 1, 2, 3, 4, 5] as ProficiencyLevel[]).map((lvl) => (
                                  <option key={lvl} value={lvl}>
                                    {lvl === 0 ? 'Not Sure' : `L${lvl} ${PROFICIENCY_LABELS[lvl]}`}
                                  </option>
                                ))}
                              </select>
                            </div>

                            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
                              <span className="text-slate-500 font-medium">Assessed</span>
                              {hasAssessed ? (
                                <Link
                                  to={
                                    sk.latestReportId
                                      ? `/app/assessments?report=${encodeURIComponent(sk.latestReportId)}`
                                      : `/app/assessments?skill=${encodeURIComponent(sk.skillId)}`
                                  }
                                  className="font-mono font-bold text-teal-700 hover:underline tabular-nums"
                                >
                                  L{sk.assessedLevel}/5 ({PROFICIENCY_LABELS[sk.assessedLevel!]})
                                </Link>
                              ) : (
                                <span className="font-semibold text-amber-800">Not Assessed</span>
                              )}
                            </div>

                            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
                              <span className="text-slate-500 font-medium">Evidence</span>
                              <span className="font-mono font-semibold text-indigo-800 tabular-nums">
                                {hasEvidence
                                  ? `L${sk.evidenceLevel}/5 (${sk.evidenceCount ?? 0} proof)`
                                  : 'No proof yet'}
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          </div>
        )}

        {/* TAB 2: PERSONAL & ACADEMIC PROFILE */}
        {tab === 'profile' && (
          <form
            onSubmit={handleSaveProfileForm}
            className="bg-white border border-slate-200 rounded-xl p-6 space-y-8 max-w-5xl"
          >
            {/* Section A: Personal Information */}
            <div className="space-y-4">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900">
                  1. Personal Information
                </h2>
                <p className="text-xs text-slate-500">
                  Control how your identity appears across your SkillMirror workspace. Email is locked to your verified sign-in account.
                </p>
              </div>

              {/* Photo / Avatar Picker */}
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex flex-wrap items-center gap-4">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-slate-700 mr-1">Avatar:</span>
                    <button
                      type="button"
                      onClick={() => {
                        setPhotoUrl('');
                        setAvatarLoadError(false);
                      }}
                      className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold ${
                        photoUrl === ''
                          ? 'bg-[#0f1b33] text-white border-[#0f1b33]'
                          : 'bg-white text-slate-700 border-slate-300'
                      }`}
                    >
                      Initials
                    </button>
                    {AVATAR_PRESETS.map((preset, idx) => (
                      <button
                        key={preset}
                        type="button"
                        aria-label={`Select preset avatar ${idx + 1}`}
                        onClick={() => {
                          setPhotoUrl(preset);
                          setAvatarLoadError(false);
                        }}
                        className={`p-1 rounded-lg border transition-all ${
                          photoUrl === preset
                            ? 'border-indigo-600 ring-2 ring-indigo-600/30 bg-indigo-50'
                            : 'border-slate-300 bg-white hover:border-slate-400'
                        }`}
                      >
                        <img src={preset} alt={`Avatar ${idx + 1}`} className="w-8 h-8 rounded-md" />
                      </button>
                    ))}
                  </div>
                </div>
                <div className="space-y-1">
                  <label htmlFor="prof-photo-url" className="block text-xs font-semibold text-slate-700">
                    Or Optional Profile Photo URL (https://...)
                  </label>
                  <input
                    id="prof-photo-url"
                    type="text"
                    maxLength={400}
                    value={photoUrl}
                    onChange={(e) => {
                      setPhotoUrl(e.target.value);
                      setAvatarLoadError(false);
                    }}
                    placeholder="https://example.com/photo.jpg or leave preset"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label htmlFor="prof-fullname" className="block text-xs font-semibold text-slate-700">
                    Full Name
                  </label>
                  <input
                    id="prof-fullname"
                    type="text"
                    required
                    minLength={2}
                    maxLength={100}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="prof-email" className="block text-xs font-semibold text-slate-700">
                    Account Email (Read-only)
                  </label>
                  <input
                    id="prof-email"
                    type="email"
                    disabled
                    value={profile?.email || user?.email || ''}
                    className="w-full px-3 py-2.5 rounded-lg border border-slate-200 bg-slate-50 text-slate-500 text-sm"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="prof-phone" className="block text-xs font-semibold text-slate-700">
                    Contact Phone (Optional)
                  </label>
                  <input
                    id="prof-phone"
                    type="tel"
                    maxLength={30}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="e.g. +91 98765 43210"
                    className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="prof-location" className="block text-xs font-semibold text-slate-700">
                    Location / City
                  </label>
                  <input
                    id="prof-location"
                    type="text"
                    maxLength={120}
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="e.g. Pune, Maharashtra"
                    className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <div className="flex items-center justify-between">
                    <label htmlFor="prof-bio" className="block text-xs font-semibold text-slate-700">
                      Short Introduction / Bio
                    </label>
                    <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                      {bio.length}/600
                    </span>
                  </div>
                  <textarea
                    id="prof-bio"
                    rows={3}
                    maxLength={600}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder="Briefly introduce your engineering interests, learning focus, or current academic goals..."
                    className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
              </div>
            </div>

            {/* Section B: Academic Information */}
            <div className="space-y-4 pt-6 border-t border-slate-200">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900">
                  2. Academic Information & Interests
                </h2>
                <p className="text-xs text-slate-500">
                  Used to tailor Fresher Discovery questions, career alignment, and study workloads around college semesters.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5 sm:col-span-2">
                  <label htmlFor="prof-college" className="block text-xs font-semibold text-slate-700">
                    College / University
                  </label>
                  <input
                    id="prof-college"
                    type="text"
                    maxLength={160}
                    value={college}
                    onChange={(e) => setCollege(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="prof-degree" className="block text-xs font-semibold text-slate-700">
                    Degree
                  </label>
                  <input
                    id="prof-degree"
                    type="text"
                    maxLength={60}
                    value={degree}
                    onChange={(e) => setDegree(e.target.value)}
                    placeholder="e.g. B.Tech, B.E., B.Sc, MCA"
                    className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="prof-branch" className="block text-xs font-semibold text-slate-700">
                    Branch / Department
                  </label>
                  <input
                    id="prof-branch"
                    type="text"
                    maxLength={100}
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="prof-year" className="block text-xs font-semibold text-slate-700">
                    Academic Year
                  </label>
                  <input
                    id="prof-year"
                    type="text"
                    maxLength={60}
                    value={academicYear}
                    onChange={(e) => setAcademicYear(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="prof-sem" className="block text-xs font-semibold text-slate-700">
                    Semester
                  </label>
                  <input
                    id="prof-sem"
                    type="text"
                    maxLength={60}
                    value={semester}
                    onChange={(e) => setSemester(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="prof-grad-year" className="block text-xs font-semibold text-slate-700">
                    Expected Graduation Year
                  </label>
                  <input
                    id="prof-grad-year"
                    type="text"
                    maxLength={20}
                    value={graduationYear}
                    onChange={(e) => setGraduationYear(e.target.value)}
                    placeholder="e.g. 2027"
                    className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm font-mono tabular-nums"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="prof-cgpa" className="block text-xs font-semibold text-slate-700">
                    CGPA / Percentage (Optional)
                  </label>
                  <input
                    id="prof-cgpa"
                    type="text"
                    maxLength={40}
                    value={cgpaOrPercentage}
                    onChange={(e) => setCgpaOrPercentage(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <label htmlFor="prof-subjects" className="block text-xs font-semibold text-slate-700">
                    Relevant Subjects / Coursework (comma-separated)
                  </label>
                  <input
                    id="prof-subjects"
                    type="text"
                    value={subjectsText}
                    onChange={(e) => setSubjectsText(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <label htmlFor="prof-interests" className="block text-xs font-semibold text-slate-700">
                    Academic &amp; Technical Interests (comma-separated)
                  </label>
                  <input
                    id="prof-interests"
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
                  <label htmlFor="prof-objectives" className="block text-xs font-semibold text-slate-700">
                    Career &amp; Learning Objectives
                  </label>
                  <textarea
                    id="prof-objectives"
                    rows={3}
                    maxLength={800}
                    value={careerObjectives}
                    onChange={(e) => setCareerObjectives(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
              </div>
            </div>

            {/* Section C: Study Availability */}
            <div className="space-y-4 pt-6 border-t border-slate-200">
              <h2 className="font-display text-lg font-bold text-slate-900">
                3. Study Schedule &amp; Availability
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <label htmlFor="prof-daily-hours" className="block text-xs font-semibold text-slate-700">
                    Daily Study Hours ({dailyStudyHours}h)
                  </label>
                  <input
                    id="prof-daily-hours"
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
                <div className="space-y-1.5">
                  <label htmlFor="prof-plan-weeks" className="block text-xs font-semibold text-slate-700">
                    Preferred Horizon (Weeks)
                  </label>
                  <input
                    id="prof-plan-weeks"
                    type="number"
                    min={1}
                    max={52}
                    value={preferredDurationWeeks}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      setPreferredDurationWeeks(Number.isFinite(v) ? Math.max(1, Math.min(52, Math.round(v))) : 1);
                    }}
                    className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm font-mono tabular-nums"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="prof-target-date" className="block text-xs font-semibold text-slate-700">
                    Target Completion Date
                  </label>
                  <input
                    id="prof-target-date"
                    type="date"
                    value={targetCompletionDate}
                    onChange={(e) => setTargetCompletionDate(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div className="space-y-1.5 sm:col-span-3">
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
              </div>
            </div>

            <button
              type="submit"
              disabled={savingProfile}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold disabled:opacity-60"
            >
              <Save className="w-4 h-4" />
              <span>{savingProfile ? 'Saving Profile...' : 'Save Profile Changes'}</span>
            </button>
          </form>
        )}

        {tab === 'profile' && (
          <div className="mt-6">
            <OptionalProfileSections
              onJumpToProjectsTab={() => switchTab('projects')}
              onFocusPersonalIntro={() => {
                const el = document.getElementById('prof-bio');
                el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                el?.focus();
              }}
              onSuccessNotice={(msg) => {
                setErrMsg(null);
                setNotice(msg);
              }}
            />
          </div>
        )}

        {/* TAB 3: PROJECTS & CERTIFICATIONS */}
        {tab === 'projects' && (
          <div className="space-y-4">
            <div className="p-3.5 rounded-lg bg-indigo-50 border border-indigo-200 text-xs text-indigo-950 flex items-center gap-2.5">
              <Award className="w-4 h-4 text-indigo-700 shrink-0" />
              <span>
                Adding projects and certifications automatically updates the <strong>Evidence Proficiency</strong> track for matching skills in your inventory.
              </span>
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
                <h2 className="font-display text-lg font-bold text-slate-900">Academic &amp; Technical Projects</h2>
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
          </div>
        )}

        {/* TAB 4: ACCOUNT SECURITY & PRIVACY */}
        {tab === 'security' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Two-Step Verification (Real Firebase TOTP MFA) */}
            <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-lg bg-[#0f1b33] text-teal-300 flex items-center justify-center shrink-0">
                    <ShieldCheck className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="font-display text-lg font-bold text-slate-900">
                      Two-Step Verification (Authenticator App 2FA)
                    </h2>
                    <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                      Enforced directly by Firebase Authentication using TOTP (Google Authenticator, Authy, 1Password). Email verification is separate and does not count as 2FA.
                    </p>
                  </div>
                </div>
                <span
                  className={`px-2.5 py-1 rounded text-xs font-bold shrink-0 ${
                    mfaFactors.length > 0
                      ? 'bg-teal-100 text-teal-900 border border-teal-300'
                      : 'bg-slate-100 text-slate-700 border border-slate-200'
                  }`}
                >
                  {mfaFactors.length > 0 ? 'Enabled' : 'Disabled'}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                  <p className="text-slate-500">Email Verification Status</p>
                  <p className="font-semibold text-slate-900 mt-0.5">
                    {firebaseUser?.emailVerified
                      ? `Verified (${firebaseUser.email})`
                      : 'Not verified yet (required before 2FA enrollment)'}
                  </p>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                  <p className="text-slate-500">Sign-In Method</p>
                  <p className="font-semibold text-slate-900 mt-0.5">
                    {hasPasswordProvider ? 'Email & Password' : 'Google OAuth Sign-In'}
                  </p>
                </div>
              </div>

              {mfaReauthNeeded && (
                <form
                  onSubmit={handleReauthAndRetryMfa}
                  className="p-4 rounded-lg bg-amber-50 border border-amber-300 space-y-3"
                >
                  <p className="text-xs font-semibold text-amber-950">
                    Recent authentication required before modifying Two-Step Verification.
                  </p>
                  {hasPasswordProvider && (
                    <input
                      type="password"
                      required
                      value={reauthPassword}
                      onChange={(e) => setReauthPassword(e.target.value)}
                      placeholder="Enter current password to reauthenticate"
                      className="w-full px-3 py-2 rounded-lg border border-amber-300 bg-white text-sm"
                    />
                  )}
                  <div className="flex items-center gap-2">
                    <button
                      type="submit"
                      disabled={mfaBusy}
                      className="px-4 py-2 rounded-lg bg-amber-900 text-white text-xs font-semibold hover:bg-amber-800"
                    >
                      {hasPasswordProvider ? 'Verify Password & Continue' : 'Reauthenticate with Google'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setMfaReauthNeeded(null)}
                      className="px-3 py-2 rounded-lg border border-amber-300 text-xs font-semibold text-amber-900"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              )}

              {mfaFactors.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-slate-700">Enrolled Second Factors</p>
                  {mfaFactors.map((factor) => (
                    <div
                      key={factor.uid}
                      className="p-3.5 rounded-lg border border-teal-200 bg-teal-50/60 flex items-center justify-between gap-3"
                    >
                      <div className="text-xs">
                        <p className="font-bold text-slate-900">
                          {factor.displayName || 'Authenticator App (TOTP)'}
                        </p>
                        <p className="text-slate-600 font-mono">
                          Factor ID: {factor.factorId} · Enrolled{' '}
                          {factor.enrollmentTime ? factor.enrollmentTime.slice(0, 16) : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={mfaBusy}
                        onClick={() => handleDisableMfaFactor(factor.uid)}
                        className="px-3 py-1.5 rounded-lg border border-rose-300 bg-white text-rose-700 hover:bg-rose-50 text-xs font-semibold shrink-0"
                      >
                        Disable
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {!totpSetup ? (
                <button
                  type="button"
                  disabled={mfaBusy}
                  onClick={handleBeginTotpSetup}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold disabled:opacity-60"
                >
                  <QrCode className="w-4 h-4" />
                  <span>
                    {mfaBusy
                      ? 'Initializing TOTP...'
                      : mfaFactors.length > 0
                        ? 'Add Another Authenticator App'
                        : 'Enable Two-Step Verification (TOTP)'}
                  </span>
                </button>
              ) : (
                <form
                  onSubmit={handleConfirmTotpEnrollment}
                  className="p-5 rounded-xl border border-indigo-200 bg-indigo-50/40 space-y-4"
                >
                  <h3 className="font-display text-sm font-bold text-slate-900">
                    Scan QR Code with Your Authenticator App
                  </h3>
                  <div className="flex flex-col sm:flex-row items-start gap-4">
                    <img
                      src={totpSetup.qrDataUrl}
                      alt="TOTP Two-Factor Setup QR Code"
                      className="w-44 h-44 rounded-lg border border-slate-200 bg-white p-1.5 shrink-0"
                    />
                    <div className="space-y-2.5 text-xs flex-1 min-w-0">
                      <p className="text-slate-700 leading-relaxed">
                        Open Google Authenticator, Authy, or 1Password, scan this QR code, or enter the setup key manually:
                      </p>
                      <div className="p-2.5 rounded bg-white border border-slate-200 flex items-center justify-between gap-2">
                        <code className="font-mono text-xs font-semibold text-slate-900 break-all">
                          {totpSetup.secretKey}
                        </code>
                        <button
                          type="button"
                          onClick={() => navigator.clipboard?.writeText(totpSetup.secretKey)}
                          className="p-1.5 rounded border border-slate-200 text-slate-600 hover:bg-slate-50 shrink-0"
                          aria-label="Copy TOTP setup secret"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <p className="text-[11px] text-amber-900 bg-amber-50 border border-amber-200 rounded p-2">
                        <strong>Recovery Guidance:</strong> Save a backup of this setup key or sync your authenticator vault. If you lose your authenticator device, sign-in cannot proceed without contacting your Firebase project administrator to unenroll the lost factor.
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="block text-xs font-semibold text-slate-700">Device Label</label>
                      <input
                        type="text"
                        maxLength={40}
                        value={totpDisplayName}
                        onChange={(e) => setTotpDisplayName(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
                      />
                    </div>
                    <div className="space-y-1">
                      <label htmlFor="totp-enroll-code" className="block text-xs font-semibold text-slate-700">
                        Enter 6-Digit Code to Verify
                      </label>
                      <input
                        id="totp-enroll-code"
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]{6}"
                        maxLength={6}
                        required
                        value={totpVerifyCode}
                        onChange={(e) => setTotpVerifyCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        placeholder="123456"
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white font-mono text-sm tracking-widest"
                      />
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="submit"
                      disabled={mfaBusy || totpVerifyCode.length !== 6}
                      className="px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold disabled:opacity-60"
                    >
                      {mfaBusy ? 'Verifying Code...' : 'Verify & Activate 2FA'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setTotpSetup(null);
                        setTotpVerifyCode('');
                      }}
                      className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              )}

              <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600 space-y-1">
                <p className="font-semibold text-slate-800">Account Recovery &amp; Verification Policy</p>
                <p>
                  Email verification protects password resets and triggers verification notices. Real TOTP 2FA requires Firebase Identity Platform TOTP MFA to be enabled in Firebase Console → Authentication → Settings.
                </p>
              </div>
            </section>

            {/* Right Column: Password Change + Permanent Account Deletion */}
            <div className="lg:col-span-5 space-y-6">
              <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                <div className="flex items-center gap-2.5">
                  <KeyRound className="w-5 h-5 text-indigo-700" />
                  <h2 className="font-display text-base font-bold text-slate-900">Password Management</h2>
                </div>
                {hasPasswordProvider ? (
                  <form onSubmit={handlePasswordUpdate} className="space-y-3">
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
                      className="px-4 py-2 rounded-lg bg-[#0f1b33] hover:bg-[#172747] text-white text-xs font-semibold"
                    >
                      Update Password
                    </button>
                  </form>
                ) : (
                  <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg p-3.5">
                    You signed in with Google. Password management is handled through your Google Account security settings.
                  </p>
                )}
              </section>

              {/* Permanent Account Deletion */}
              <section className="bg-white border border-rose-200 rounded-xl p-6 space-y-4">
                <div className="flex items-start gap-2.5">
                  <ShieldAlert className="w-5 h-5 text-rose-700 shrink-0 mt-0.5" />
                  <div>
                    <h2 className="font-display text-base font-bold text-rose-950">
                      Permanent Account Deletion
                    </h2>
                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                      Permanently erase your SkillMirror account and all personal records. This action cannot be undone.
                    </p>
                  </div>
                </div>

                <div className="p-3 rounded-lg bg-rose-50/70 border border-rose-200 text-xs text-rose-950 space-y-1.5">
                  <p className="font-semibold">What will be permanently deleted:</p>
                  <ul className="list-disc pl-4 space-y-0.5 text-rose-900">
                    <li>Profile, contact, academic details &amp; saved photo link</li>
                    <li>Optional &amp; custom profile sections and uploaded resume/portfolio files</li>
                    <li>Skills inventory, projects &amp; certifications</li>
                    <li>Timed assessment attempts, drafts, individual &amp; fresher reports</li>
                    <li>Study plans, tasks, progress logs, saved careers &amp; resource bookmarks</li>
                    <li>Cloud SQL synchronized user rows &amp; your Firebase Authentication account</li>
                  </ul>
                  <p className="pt-1 text-[11px] text-slate-700">
                    <strong>Preserved / Retention Notice:</strong> Shared platform catalogs (public careers, skills, verified learning resources) and other students&apos; accounts are unaffected. Standard infrastructure HTTP logs are retained temporarily only as required for security auditing and expire automatically.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setDeleteModalOpen(true);
                    setDeleteConfirmText('');
                    setDeletePassword('');
                    setDeleteModalErr(null);
                  }}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>Delete Account Permanently</span>
                </button>
              </section>
            </div>
          </div>
        )}

        {/* Permanent Account Deletion Modal */}
        {deleteModalOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-account-title"
            className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4"
          >
            <form
              onSubmit={handlePermanentAccountDelete}
              className="bg-white border border-slate-200 rounded-xl shadow-2xl max-w-md w-full p-6 space-y-4"
            >
              <div className="flex items-start gap-3">
                <AlertTriangle className="w-6 h-6 text-rose-600 shrink-0" />
                <div>
                  <h3 id="delete-account-title" className="font-display text-lg font-bold text-slate-900">
                    Confirm Permanent Account Deletion
                  </h3>
                  <p className="text-xs text-slate-600 mt-1">
                    Reauthentication is required before erasing all Firestore collections, Cloud SQL rows, and your login credentials.
                  </p>
                </div>
              </div>

              {hasPasswordProvider ? (
                <div className="space-y-1">
                  <label htmlFor="delete-auth-pw" className="block text-xs font-semibold text-slate-700">
                    Current Password (Required for Reauthentication)
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="delete-auth-pw"
                      type="password"
                      required
                      value={deletePassword}
                      onChange={(e) => setDeletePassword(e.target.value)}
                      className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 text-sm"
                    />
                  </div>
                </div>
              ) : (
                <p className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700">
                  Clicking confirm will open a Google Sign-In popup to verify your identity before deleting your data.
                </p>
              )}

              <div className="space-y-1">
                <label htmlFor="delete-confirm-word" className="block text-xs font-semibold text-slate-700">
                  Type <code className="font-mono text-rose-700 font-bold">DELETE</code> to confirm
                </label>
                <input
                  id="delete-confirm-word"
                  type="text"
                  required
                  value={deleteConfirmText}
                  onChange={(e) => setDeleteConfirmText(e.target.value)}
                  placeholder="DELETE"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono text-sm"
                />
              </div>

              {deleteModalErr && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-900">
                  {deleteModalErr}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={deletingAccount}
                  onClick={() => {
                    setDeleteModalOpen(false);
                    setDeleteModalErr(null);
                  }}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={deletingAccount || deleteConfirmText.trim() !== 'DELETE'}
                  className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold disabled:opacity-50"
                >
                  {deletingAccount ? 'Deleting Account...' : 'Confirm Permanent Deletion'}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </AppShell>
  );
}
