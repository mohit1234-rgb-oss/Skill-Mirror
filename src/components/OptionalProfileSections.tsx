import React, { useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  FileText,
  Lock,
  Paperclip,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import {
  ALLOWED_ATTACHMENT_EXTENSIONS,
  OPTIONAL_SECTION_TEMPLATES,
  getTemplateMeta,
  isSafeHttpHref,
  normalizeOptionalSectionInput,
  validateAttachmentUploadInput,
} from '../shared/profileValidation.ts';
import type {
  OptionalProfileSection,
  OptionalProfileTemplateKey,
  SectionVisibility,
} from '../shared/types.ts';

interface DraftEntry {
  id: string;
  title: string;
  subtitle: string;
  period: string;
  url: string;
  description: string;
  tagsText: string;
  attachmentId: string | null;
  attachmentName: string | null;
  attachmentMime: string | null;
  attachmentSizeBytes: number | null;
}

function makeBlankDraftEntry(index: number): DraftEntry {
  return {
    id: `entry-${Date.now().toString(36)}-${index}`,
    title: '',
    subtitle: '',
    period: '',
    url: '',
    description: '',
    tagsText: '',
    attachmentId: null,
    attachmentName: null,
    attachmentMime: null,
    attachmentSizeBytes: null,
  };
}

interface OptionalProfileSectionsProps {
  onJumpToProjectsTab: () => void;
  onFocusPersonalIntro: () => void;
  onSuccessNotice: (msg: string) => void;
}

export function OptionalProfileSections({
  onJumpToProjectsTab,
  onFocusPersonalIntro,
  onSuccessNotice,
}: OptionalProfileSectionsProps) {
  const {
    workspace,
    saveOptionalSection,
    toggleOptionalSectionVisibility,
    deleteOptionalSection,
    uploadProfileAttachment,
    downloadProfileAttachment,
    deleteProfileAttachment,
  } = useApp();

  const sections = workspace?.optionalSections ?? [];
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [pickerOpen, setPickerOpen] = useState(false);

  // Modal / Drawer Editor state
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingSectionId, setEditingSectionId] = useState<string | undefined>(undefined);
  const [templateKey, setTemplateKey] = useState<OptionalProfileTemplateKey>('custom');
  const [sectionTitle, setSectionTitle] = useState('');
  const [sectionDescription, setSectionDescription] = useState('');
  const [visibility, setVisibility] = useState<SectionVisibility>('private');
  const [entries, setEntries] = useState<DraftEntry[]>([makeBlankDraftEntry(1)]);
  const [saving, setSaving] = useState(false);
  const [uploadingIndex, setUploadingIndex] = useState<number | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [sectionError, setSectionError] = useState<string | null>(null);
  const sessionUploadedIdsRef = useRef<Set<string>>(new Set());
  const pendingDeleteIdsRef = useRef<Set<string>>(new Set());

  function resetAttachmentTracking() {
    sessionUploadedIdsRef.current.clear();
    pendingDeleteIdsRef.current.clear();
  }

  function handleCancelEditor() {
    if (saving || uploadingIndex !== null) return;
    const tempUploads = Array.from(sessionUploadedIdsRef.current);
    resetAttachmentTracking();
    setEditorOpen(false);
    for (const attId of tempUploads) {
      void deleteProfileAttachment(attId).catch(() => {});
    }
  }

  const existingTemplateKeys = new Set(sections.map((s) => s.templateKey));
  const templateMeta = getTemplateMeta(templateKey);

  function toggleExpand(sectionId: string) {
    setExpandedIds((prev) => ({
      ...prev,
      [sectionId]: !(prev[sectionId] ?? true),
    }));
  }

  function openSuggestedTemplate(key: Exclude<OptionalProfileTemplateKey, 'custom'>) {
    const existing = sections.find((s) => s.templateKey === key);
    if (existing) {
      openEditSection(existing);
      setPickerOpen(false);
      return;
    }
    const meta = getTemplateMeta(key);
    setEditingSectionId(undefined);
    setTemplateKey(key);
    setSectionTitle(meta.title);
    setSectionDescription('');
    setVisibility('private'); // Always private by default
    setEntries([makeBlankDraftEntry(1)]);
    resetAttachmentTracking();
    setFormError(null);
    setSectionError(null);
    setPickerOpen(false);
    setEditorOpen(true);
  }

  function openCustomCreator() {
    setEditingSectionId(undefined);
    setTemplateKey('custom');
    setSectionTitle('');
    setSectionDescription('');
    setVisibility('private'); // Always private by default
    setEntries([makeBlankDraftEntry(1)]);
    resetAttachmentTracking();
    setFormError(null);
    setSectionError(null);
    setPickerOpen(false);
    setEditorOpen(true);
  }

  function openEditSection(sec: OptionalProfileSection, appendBlankEntry = false) {
    setSectionError(null);
    setEditingSectionId(sec.id);
    setTemplateKey(sec.templateKey);
    setSectionTitle(sec.title);
    setSectionDescription(sec.description);
    setVisibility(sec.visibility);
    const mapped: DraftEntry[] = sec.entries.map((entry) => ({
      id: entry.id,
      title: entry.title,
      subtitle: entry.subtitle,
      period: entry.period,
      url: entry.url,
      description: entry.description,
      tagsText: entry.tags.join(', '),
      attachmentId: entry.attachmentId,
      attachmentName: entry.attachmentName,
      attachmentMime: entry.attachmentMime,
      attachmentSizeBytes: entry.attachmentSizeBytes,
    }));
    if (appendBlankEntry || mapped.length === 0) {
      mapped.push(makeBlankDraftEntry(mapped.length + 1));
    }
    setEntries(mapped);
    resetAttachmentTracking();
    setFormError(null);
    setEditorOpen(true);
  }

  async function handleFileSelect(index: number, file: File | null) {
    if (!file) return;
    setFormError(null);
    const check = validateAttachmentUploadInput({
      filename: file.name,
      mimeType: file.type,
      sizeBytes: file.size,
    });
    if (!check.valid) {
      setFormError(check.error || 'Invalid attachment selected.');
      return;
    }

    setUploadingIndex(index);
    try {
      const oldAttachmentId = entries[index]?.attachmentId;
      const uploaded = await uploadProfileAttachment(file);
      sessionUploadedIdsRef.current.add(uploaded.attachmentId);
      if (oldAttachmentId) {
        if (sessionUploadedIdsRef.current.has(oldAttachmentId)) {
          sessionUploadedIdsRef.current.delete(oldAttachmentId);
          await deleteProfileAttachment(oldAttachmentId).catch(() => {});
        } else {
          pendingDeleteIdsRef.current.add(oldAttachmentId);
        }
      }
      setEntries((prev) =>
        prev.map((item, idx) =>
          idx === index
            ? {
                ...item,
                title: item.title.trim() ? item.title : uploaded.filename,
                attachmentId: uploaded.attachmentId,
                attachmentName: uploaded.filename,
                attachmentMime: uploaded.mimeType,
                attachmentSizeBytes: uploaded.sizeBytes,
              }
            : item,
        ),
      );
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to upload attachment.');
    } finally {
      setUploadingIndex(null);
    }
  }

  async function handleRemoveAttachment(index: number) {
    const target = entries[index];
    if (!target?.attachmentId) return;
    const attachmentId = target.attachmentId;
    setEntries((prev) =>
      prev.map((item, idx) =>
        idx === index
          ? {
              ...item,
              attachmentId: null,
              attachmentName: null,
              attachmentMime: null,
              attachmentSizeBytes: null,
            }
          : item,
      ),
    );
    if (sessionUploadedIdsRef.current.has(attachmentId)) {
      sessionUploadedIdsRef.current.delete(attachmentId);
      await deleteProfileAttachment(attachmentId).catch(() => {});
    } else {
      pendingDeleteIdsRef.current.add(attachmentId);
    }
  }

  function handleRemoveEntry(index: number) {
    const target = entries[index];
    if (target?.attachmentId) {
      const attId = target.attachmentId;
      if (sessionUploadedIdsRef.current.has(attId)) {
        sessionUploadedIdsRef.current.delete(attId);
        void deleteProfileAttachment(attId).catch(() => {});
      } else {
        pendingDeleteIdsRef.current.add(attId);
      }
    }
    setEntries((prev) => prev.filter((_, i) => i !== index));
  }

  async function handleSaveEditor(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    const payload = {
      id: editingSectionId,
      templateKey,
      title: sectionTitle,
      description: sectionDescription,
      visibility,
      isCustom: templateKey === 'custom',
      entries: entries.map((entry) => ({
        id: entry.id,
        title: entry.title,
        subtitle: entry.subtitle,
        period: entry.period,
        url: entry.url,
        description: entry.description,
        tags: entry.tagsText
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
        attachmentId: entry.attachmentId,
        attachmentName: entry.attachmentName,
        attachmentMime: entry.attachmentMime,
        attachmentSizeBytes: entry.attachmentSizeBytes,
      })),
    };

    const validated = normalizeOptionalSectionInput(payload);
    if (!validated.valid) {
      setFormError(validated.error || 'Please check the entered section details.');
      return;
    }

    setSaving(true);
    try {
      const savedId = await saveOptionalSection(payload);
      const toDelete = Array.from(pendingDeleteIdsRef.current);
      resetAttachmentTracking();
      for (const attId of toDelete) {
        void deleteProfileAttachment(attId).catch(() => {});
      }
      setExpandedIds((prev) => ({ ...prev, [savedId]: true }));
      setEditorOpen(false);
      onSuccessNotice(
        `Saved "${validated.section!.title}" (${visibility === 'private' ? 'Private · Only Me' : 'Visible on Summary'}). Your personal and academic fields remain untouched.`,
      );
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save optional section.');
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleVisibility(sec: OptionalProfileSection) {
    const nextVis: SectionVisibility = sec.visibility === 'private' ? 'visible' : 'private';
    setSectionError(null);
    try {
      await toggleOptionalSectionVisibility(sec.id, nextVis);
      onSuccessNotice(
        `"${sec.title}" is now ${nextVis === 'private' ? 'Private (visible only to you)' : 'Visible on your Profile Summary'}.`,
      );
    } catch (err) {
      setSectionError(err instanceof Error ? err.message : 'Unable to update section privacy.');
    }
  }

  async function handleDeleteSection(sec: OptionalProfileSection) {
    setSectionError(null);
    try {
      await deleteOptionalSection(sec.id);
      onSuccessNotice(`Removed optional section "${sec.title}".`);
    } catch (err) {
      setSectionError(err instanceof Error ? err.message : 'Unable to remove optional section.');
    }
  }

  return (
    <section
      aria-labelledby="optional-profile-heading"
      className="bg-white border border-slate-200 rounded-xl p-6 space-y-5 max-w-5xl"
    >
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 id="optional-profile-heading" className="font-display text-lg font-bold text-slate-900">
              4. Optional &amp; Custom Profile Details
            </h2>
            <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 whitespace-nowrap shrink-0">
              100% Voluntary
            </span>
          </div>
          <p className="text-xs text-slate-600 leading-relaxed max-w-2xl">
            Add whatever extra context you choose—internships, hackathons, research, languages, links, resume, or your own custom sections. Skipping optional details never blocks platform access or counts against your technical ability, and every added section defaults to <strong>Private (Only Me)</strong>.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setPickerOpen((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#0f1b33] hover:bg-[#172747] text-white text-xs font-semibold whitespace-nowrap"
          >
            <Plus className="w-4 h-4 text-teal-300" />
            <span>Add More About Yourself</span>
          </button>
        </div>
      </div>

      {sectionError && (
        <div
          role="alert"
          className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-900 flex items-center justify-between gap-3"
        >
          <span>{sectionError}</span>
          <button
            type="button"
            onClick={() => setSectionError(null)}
            className="px-2 py-1 rounded border border-rose-300 font-semibold hover:bg-rose-100 shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Picker Drawer: Suggested Sections + Create Custom Section */}
      {pickerOpen && (
        <div className="p-5 rounded-xl bg-slate-50 border border-slate-200 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-sm font-bold text-slate-900">
                Choose an Optional Section or Create Your Own
              </h3>
              <p className="text-xs text-slate-500">
                Pick any suggested topic below or build a custom section with your own title and entries.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setPickerOpen(false)}
              aria-label="Close optional section picker"
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {OPTIONAL_SECTION_TEMPLATES.map((tpl) => {
              const alreadyAdded = existingTemplateKeys.has(tpl.key);
              return (
                <button
                  key={tpl.key}
                  type="button"
                  onClick={() => openSuggestedTemplate(tpl.key)}
                  className="text-left p-3 rounded-lg border border-slate-200 bg-white hover:border-indigo-400 hover:bg-indigo-50/40 transition-colors space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900">{tpl.shortLabel}</span>
                    {alreadyAdded ? (
                      <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-teal-50 text-teal-800 border border-teal-200">
                        Added · Edit
                      </span>
                    ) : (
                      <Plus className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500 line-clamp-2">{tpl.helperDescription}</p>
                </button>
              );
            })}

            <button
              type="button"
              onClick={openCustomCreator}
              className="text-left p-3 rounded-lg border-2 border-dashed border-indigo-300 bg-indigo-50/50 hover:bg-indigo-50 transition-colors space-y-1"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-indigo-950">Create Custom Section</span>
                <Sparkles className="w-3.5 h-3.5 text-indigo-700 shrink-0" />
              </div>
              <p className="text-[11px] text-indigo-900/80">
                Enter your own section title, description, privacy setting, and multiple entries.
              </p>
            </button>
          </div>

          {/* Shortcuts to existing Personal Photo/Intro and Projects/Certifications */}
          <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center gap-3 text-xs text-slate-600">
            <span className="font-semibold text-slate-700">Already available:</span>
            <button
              type="button"
              onClick={() => {
                setPickerOpen(false);
                onFocusPersonalIntro();
              }}
              className="text-indigo-700 font-semibold hover:underline"
            >
              Profile Photo &amp; Personal Intro (above)
            </button>
            <span>·</span>
            <button
              type="button"
              onClick={() => {
                setPickerOpen(false);
                onJumpToProjectsTab();
              }}
              className="text-indigo-700 font-semibold hover:underline"
            >
              Projects &amp; Certifications Tab ({(workspace?.projects.length ?? 0) + (workspace?.certifications.length ?? 0)} saved)
            </button>
          </div>
        </div>
      )}

      {/* Render ONLY completed / added optional sections cleanly */}
      {sections.length === 0 ? (
        <div className="p-6 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-sm font-semibold text-slate-800">No optional sections added yet</p>
            <p className="text-xs text-slate-500">
              Your core profile works completely without extras. Whenever you want to highlight internships, links, languages, or a custom section, click &ldquo;Add More About Yourself&rdquo;.
            </p>
          </div>
          <button
            type="button"
            onClick={openCustomCreator}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-800 whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Create Custom Section</span>
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {sections.map((sec) => {
            const isExpanded = expandedIds[sec.id] ?? true;
            return (
              <article
                key={sec.id}
                className="border border-slate-200 rounded-xl overflow-hidden bg-slate-50/40"
              >
                <div className="p-4 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-display text-sm font-bold text-slate-900">{sec.title}</h3>
                      {sec.isCustom && (
                        <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200">
                          Custom
                        </span>
                      )}
                      <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                        {sec.entries.length} {sec.entries.length === 1 ? 'entry' : 'entries'}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleToggleVisibility(sec)}
                        title="Toggle privacy visibility for this section"
                        className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded border ${
                          sec.visibility === 'private'
                            ? 'bg-slate-100 text-slate-700 border-slate-300 hover:bg-slate-200'
                            : 'bg-teal-50 text-teal-800 border-teal-200 hover:bg-teal-100'
                        }`}
                      >
                        {sec.visibility === 'private' ? (
                          <>
                            <Lock className="w-3 h-3" />
                            <span>Private (Only Me)</span>
                          </>
                        ) : (
                          <>
                            <Eye className="w-3 h-3" />
                            <span>Visible on Summary</span>
                          </>
                        )}
                      </button>
                    </div>
                    {sec.description && (
                      <p className="text-xs text-slate-500 line-clamp-1">{sec.description}</p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditSection(sec, true)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Entry</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditSection(sec, false)}
                      aria-label={`Edit ${sec.title}`}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteSection(sec)}
                      aria-label={`Delete ${sec.title}`}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      aria-expanded={isExpanded}
                      aria-label={isExpanded ? `Collapse ${sec.title}` : `Expand ${sec.title}`}
                      onClick={() => toggleExpand(sec.id)}
                      className="p-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-600"
                    >
                      {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {isExpanded && (
                  <div className="p-4 border-t border-slate-200 space-y-3">
                    {sec.entries.length === 0 ? (
                      <p className="text-xs text-slate-500">
                        No entries yet. Click &ldquo;Add Entry&rdquo; to add details anytime.
                      </p>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {sec.entries.map((entry) => (
                          <div
                            key={entry.id}
                            className="p-3.5 rounded-lg bg-white border border-slate-200 space-y-2 text-xs"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <p className="font-bold text-slate-900 text-sm">{entry.title}</p>
                                {(entry.subtitle || entry.period) && (
                                  <p className="text-slate-500">
                                    {entry.subtitle}
                                    {entry.subtitle && entry.period ? ' · ' : ''}
                                    {entry.period}
                                  </p>
                                )}
                              </div>
                              {isSafeHttpHref(entry.url) && (
                                <a
                                  href={entry.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-indigo-700 hover:underline font-semibold shrink-0"
                                >
                                  <span>Link</span>
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              )}
                            </div>

                            {entry.description && (
                              <p className="text-slate-600 leading-relaxed">{entry.description}</p>
                            )}

                            {entry.attachmentId && entry.attachmentName && (
                              <div className="p-2 rounded-md bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
                                <span className="inline-flex items-center gap-1.5 text-slate-700 font-medium truncate">
                                  <FileText className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                                  <span className="truncate">{entry.attachmentName}</span>
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    downloadProfileAttachment(entry.attachmentId!, entry.attachmentName!)
                                  }
                                  className="inline-flex items-center gap-1 text-indigo-700 font-semibold hover:underline shrink-0"
                                >
                                  <Download className="w-3.5 h-3.5" />
                                  <span>Download</span>
                                </button>
                              </div>
                            )}

                            {entry.tags.length > 0 && (
                              <div className="flex flex-wrap gap-1.5 pt-0.5">
                                {entry.tags.map((tag) => (
                                  <span
                                    key={tag}
                                    className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 text-[11px]"
                                  >
                                    {tag}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Modal Editor for Adding / Editing Optional or Custom Section */}
      {editorOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="optional-editor-title"
          className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4 overflow-y-auto"
        >
          <div className="bg-white border border-slate-200 rounded-xl shadow-2xl max-w-2xl w-full p-6 space-y-5 my-8 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 id="optional-editor-title" className="font-display text-lg font-bold text-slate-900">
                  {editingSectionId
                    ? `Edit ${sectionTitle || 'Optional Section'}`
                    : templateKey === 'custom'
                      ? 'Create Custom Profile Section'
                      : `Add ${templateMeta.title}`}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">{templateMeta.helperDescription}</p>
              </div>
              <button
                type="button"
                onClick={handleCancelEditor}
                aria-label="Close section editor"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {formError && (
              <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-900">
                {formError}
              </div>
            )}

            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label htmlFor="opt-sec-title" className="block text-xs font-semibold text-slate-700">
                    Section Title
                  </label>
                  <input
                    id="opt-sec-title"
                    type="text"
                    required
                    minLength={2}
                    maxLength={100}
                    value={sectionTitle}
                    onChange={(e) => setSectionTitle(e.target.value)}
                    placeholder="e.g. Open Source Contributions"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="opt-sec-vis" className="block text-xs font-semibold text-slate-700">
                    Privacy &amp; Visibility Control
                  </label>
                  <select
                    id="opt-sec-vis"
                    value={visibility}
                    onChange={(e) => setVisibility(e.target.value as SectionVisibility)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                  >
                    <option value="private">Private (Only Me — Default)</option>
                    <option value="visible">Visible on My Profile Summary</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <label htmlFor="opt-sec-desc" className="block text-xs font-semibold text-slate-700">
                  Section Description (Optional)
                </label>
                <input
                  id="opt-sec-desc"
                  type="text"
                  maxLength={600}
                  value={sectionDescription}
                  onChange={(e) => setSectionDescription(e.target.value)}
                  placeholder="Optional overview note for this section..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>

              <div className="space-y-3 pt-2 border-t border-slate-200">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold text-slate-800">
                    Entries ({entries.length}/20)
                  </p>
                  <button
                    type="button"
                    disabled={entries.length >= 20}
                    onClick={() => setEntries((prev) => [...prev, makeBlankDraftEntry(prev.length + 1)])}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-indigo-300 bg-indigo-50 text-indigo-800 hover:bg-indigo-100 text-xs font-semibold disabled:opacity-50"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Another Entry</span>
                  </button>
                </div>

                {entries.map((entry, idx) => (
                  <div
                    key={entry.id}
                    className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-600">Entry #{idx + 1}</span>
                      {entries.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveEntry(idx)}
                          className="text-xs font-semibold text-rose-700 hover:underline"
                        >
                          Remove Entry
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div className="space-y-1 sm:col-span-2">
                        <label className="block text-[11px] font-semibold text-slate-700">
                          {templateMeta.entryTitleLabel} *
                        </label>
                        <input
                          type="text"
                          required
                          maxLength={140}
                          value={entry.title}
                          onChange={(e) =>
                            setEntries((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, title: e.target.value } : item)),
                            )
                          }
                          placeholder={templateMeta.entryTitlePlaceholder}
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="block text-[11px] font-semibold text-slate-700">
                          {templateMeta.subtitleLabel}
                        </label>
                        <input
                          type="text"
                          maxLength={140}
                          value={entry.subtitle}
                          onChange={(e) =>
                            setEntries((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, subtitle: e.target.value } : item)),
                            )
                          }
                          placeholder={templateMeta.subtitlePlaceholder}
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="block text-[11px] font-semibold text-slate-700">
                          {templateMeta.periodLabel}
                        </label>
                        <input
                          type="text"
                          maxLength={60}
                          value={entry.period}
                          onChange={(e) =>
                            setEntries((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, period: e.target.value } : item)),
                            )
                          }
                          placeholder={templateMeta.periodPlaceholder}
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
                        />
                      </div>

                      <div className="space-y-1 sm:col-span-2">
                        <label className="block text-[11px] font-semibold text-slate-700">
                          External Link (https://... Optional)
                        </label>
                        <input
                          type="text"
                          maxLength={400}
                          value={entry.url}
                          onChange={(e) =>
                            setEntries((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, url: e.target.value } : item)),
                            )
                          }
                          placeholder="https://github.com/..."
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
                        />
                      </div>

                      <div className="space-y-1 sm:col-span-2">
                        <label className="block text-[11px] font-semibold text-slate-700">
                          {templateMeta.tagsLabel}
                        </label>
                        <input
                          type="text"
                          value={entry.tagsText}
                          onChange={(e) =>
                            setEntries((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, tagsText: e.target.value } : item)),
                            )
                          }
                          placeholder={templateMeta.tagsPlaceholder}
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
                        />
                      </div>

                      <div className="space-y-1 sm:col-span-2">
                        <label className="block text-[11px] font-semibold text-slate-700">
                          Details / Description (Optional)
                        </label>
                        <textarea
                          rows={2}
                          maxLength={600}
                          value={entry.description}
                          onChange={(e) =>
                            setEntries((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, description: e.target.value } : item)),
                            )
                          }
                          placeholder="Optional summary of responsibilities, outcomes, or context..."
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
                        />
                      </div>

                      {(templateMeta.supportsAttachment || templateKey === 'custom' || entry.attachmentId) && (
                        <div className="sm:col-span-2 space-y-1.5 pt-1">
                          <label className="block text-[11px] font-semibold text-slate-700">
                            Optional File Attachment (PDF, PNG, JPG, WEBP, TXT, MD · Max 2 MB)
                          </label>
                          {entry.attachmentId && entry.attachmentName ? (
                            <div className="p-2.5 rounded-lg bg-white border border-slate-300 flex items-center justify-between gap-2 text-xs">
                              <span className="inline-flex items-center gap-1.5 text-slate-800 font-medium truncate">
                                <Paperclip className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                                <span className="truncate">
                                  {entry.attachmentName}
                                  {entry.attachmentSizeBytes
                                    ? ` (${Math.max(1, Math.round(entry.attachmentSizeBytes / 1024))} KB)`
                                    : ''}
                                </span>
                              </span>
                              <button
                                type="button"
                                onClick={() => handleRemoveAttachment(idx)}
                                className="text-rose-700 font-semibold hover:underline shrink-0"
                              >
                                Remove File
                              </button>
                            </div>
                          ) : (
                            <label className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer">
                              <Upload className="w-3.5 h-3.5 text-indigo-600" />
                              <span>
                                {uploadingIndex === idx ? 'Uploading file...' : 'Choose Resume / Portfolio File'}
                              </span>
                              <input
                                type="file"
                                accept={ALLOWED_ATTACHMENT_EXTENSIONS.join(',')}
                                disabled={uploadingIndex !== null}
                                onChange={(e) => {
                                  const file = e.target.files?.[0] ?? null;
                                  e.target.value = '';
                                  void handleFileSelect(idx, file);
                                }}
                                className="sr-only"
                              />
                            </label>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={saving || uploadingIndex !== null}
                onClick={handleCancelEditor}
                className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving || uploadingIndex !== null}
                onClick={handleSaveEditor}
                className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold disabled:opacity-60"
              >
                {saving ? 'Saving Section...' : 'Save Optional Section'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
