import React, { useEffect, useMemo, useState } from 'react';
import {
  Download,
  FileText,
  Lock,
  MessageSquare,
  Paperclip,
  Pencil,
  Plus,
  Search,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import { PRIORITY_LABELS, formatDateFR, formatDateISO } from '../lib/defaults';
import {
  addActivityComment,
  deleteActivityAttachment,
  deleteActivityRecord,
  listActivityAttachments,
  listActivityComments,
  saveActivity,
  toggleActivityLock,
} from '../services/firestoreService';
import type {
  Activity,
  ActivityAttachment,
  ActivityCategory,
  ActivityComment,
  ActivityFormField,
  DirectoryProfile,
  Team,
} from '../types/capfinances';

interface ActivitiesPageProps {
  profile: DirectoryProfile;
  directory: DirectoryProfile[];
  teams: Team[];
  categories: ActivityCategory[];
  formFields: ActivityFormField[];
  activities: Activity[];
  initialSelectedActivityId?: string | null;
  onRefresh: () => Promise<void>;
}

const ALLOWED_MIME: ActivityAttachment['mimeType'][] = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
];
const MAX_FILE_BYTES = 600 * 1024; // 600 Ko par pièce jointe

export const ActivitiesPage: React.FC<ActivitiesPageProps> = ({
  profile,
  directory,
  teams,
  categories,
  formFields,
  activities,
  initialSelectedActivityId,
  onRefresh,
}) => {
  const isAdmin = profile.role === 'super_admin' || profile.role === 'admin';
  const isManager = profile.role === 'manager';

  const [searchTerm, setSearchTerm] = useState('');
  const [filterCat, setFilterCat] = useState('all');
  const [filterAuthor, setFilterAuthor] = useState('all');
  const [filterTeam, setFilterTeam] = useState('all');
  const [filterDate, setFilterDate] = useState('');

  // Modal création / édition
  const [showEditor, setShowEditor] = useState(false);
  const [editingActivity, setEditingActivity] = useState<Activity | null>(null);
  const [mode, setMode] = useState<'structured' | 'free'>('structured');
  const [categoryId, setCategoryId] = useState(categories[0]?.id || 'cat_r1');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [date, setDate] = useState(formatDateISO(new Date()));
  const [priority, setPriority] = useState<'low' | 'normal' | 'urgent'>('normal');
  const [status, setStatus] = useState<'recorded' | 'in_review' | 'validated'>('recorded');
  const [selectedTeamIds, setSelectedTeamIds] = useState<string[]>(profile.teamIds);
  const [formData, setFormData] = useState<Record<string, string | number | boolean>>({});
  const [pendingAttachments, setPendingAttachments] = useState<
    Array<{
      fileName: string;
      mimeType: ActivityAttachment['mimeType'];
      sizeBytes: number;
      dataUrl: string;
    }>
  >([]);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [actionError, setActionError] = useState('');

  // Panneau détails (commentaires + pièces jointes)
  const [detailActivityId, setDetailActivityId] = useState<string | null>(
    initialSelectedActivityId || null
  );
  const detailActivity = useMemo(
    () => (detailActivityId ? activities.find((a) => a.id === detailActivityId) || null : null),
    [activities, detailActivityId]
  );
  const [comments, setComments] = useState<ActivityComment[]>([]);
  const [attachments, setAttachments] = useState<ActivityAttachment[]>([]);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [newComment, setNewComment] = useState('');
  const [previewAttachment, setPreviewAttachment] = useState<ActivityAttachment | null>(null);

  useEffect(() => {
    if (initialSelectedActivityId) {
      setDetailActivityId(initialSelectedActivityId);
    }
  }, [initialSelectedActivityId]);

  const activeCategories = useMemo(
    () => categories.filter((c) => c.isActive).sort((a, b) => a.order - b.order),
    [categories]
  );

  const currentFields = useMemo(
    () =>
      formFields
        .filter((f) => f.categoryId === categoryId)
        .sort((a, b) => a.order - b.order),
    [formFields, categoryId]
  );

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return activities.filter((a) => {
      if (filterCat !== 'all' && a.categoryId !== filterCat) return false;
      if (filterAuthor !== 'all' && a.authorId !== filterAuthor) return false;
      if (filterTeam !== 'all' && !a.teamIds.includes(filterTeam)) return false;
      if (filterDate && a.date !== filterDate) return false;
      if (q) {
        const hay = `${a.title} ${a.description} ${a.authorName} ${a.categoryName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [activities, filterCat, filterAuthor, filterTeam, filterDate, searchTerm]);

  const openNewModal = () => {
    setEditingActivity(null);
    setMode('structured');
    setCategoryId(activeCategories[0]?.id || 'cat_r1');
    setTitle('');
    setDescription('');
    setDate(formatDateISO(new Date()));
    setPriority('normal');
    setStatus('recorded');
    setSelectedTeamIds(profile.teamIds);
    setFormData({});
    setPendingAttachments([]);
    setFormError('');
    setShowEditor(true);
  };

  const openEditModal = (act: Activity) => {
    setEditingActivity(act);
    setMode(act.mode);
    setCategoryId(act.categoryId);
    setTitle(act.title);
    setDescription(act.description);
    setDate(act.date);
    setPriority(act.priority);
    setStatus(act.status);
    setSelectedTeamIds(act.teamIds);
    setFormData({ ...act.formData });
    setPendingAttachments([]);
    setFormError('');
    setShowEditor(true);
  };

  const openDetails = async (act: Activity) => {
    setDetailActivityId(act.id);
    setLoadingDetails(true);
    setNewComment('');
    setActionError('');
    try {
      const [cList, aList] = await Promise.all([
        listActivityComments(act.id),
        listActivityAttachments(act.id),
      ]);
      setComments(cList);
      setAttachments(aList);
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : 'Impossible de charger les détails.');
    } finally {
      setLoadingDetails(false);
    }
  };

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setFormError('');
    if (!ALLOWED_MIME.includes(file.type as ActivityAttachment['mimeType'])) {
      setFormError('Type de fichier refusé. Formats acceptés : PDF, JPG, PNG, WebP uniquement.');
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setFormError('Fichier trop volumineux (limite maximale : 600 Ko par pièce jointe).');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setPendingAttachments((prev) => [
          ...prev,
          {
            fileName: file.name,
            mimeType: file.type as ActivityAttachment['mimeType'],
            sizeBytes: file.size,
            dataUrl: reader.result as string,
          },
        ]);
      }
    };
    reader.onerror = () => {
      setFormError('Impossible de lire le fichier sélectionné.');
    };
    reader.readAsDataURL(file);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    const cat = categories.find((c) => c.id === categoryId) || activeCategories[0];
    const catName = cat?.name || 'Activité';

    if (mode === 'free' && !description.trim() && !title.trim()) {
      setFormError('Veuillez décrire votre activité libre.');
      return;
    }
    if (mode === 'structured') {
      for (const f of currentFields) {
        if (f.type !== 'attachment' && f.required) {
          const val = formData[f.label];
          if (val === undefined || val === '' || val === false) {
            setFormError(`Le champ obligatoire « ${f.label} » doit être rempli.`);
            return;
          }
        }
      }
    }

    const computedTitle =
      title.trim() ||
      (mode === 'free'
        ? description.trim().slice(0, 75)
        : `${catName} — ${Object.values(formData).find((v) => typeof v === 'string' && v.trim()) || formatDateFR(date)}`);

    setSaving(true);
    try {
      await saveActivity({
        actor: profile,
        existingActivity: editingActivity,
        data: {
          teamIds: selectedTeamIds,
          categoryId: cat?.id || categoryId,
          categoryName: catName,
          mode,
          title: computedTitle,
          description: description.trim(),
          formData,
          priority,
          status,
          date,
        },
        pendingAttachments,
      });
      setShowEditor(false);
      setFeedback(editingActivity ? 'Activité modifiée avec succès.' : 'Activité enregistrée avec succès.');
      await onRefresh();
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Erreur lors de la sauvegarde.');
    } finally {
      setSaving(false);
    }
  };

  const canCommentOn = (act: Activity) =>
    isAdmin || isManager || act.authorId === profile.uid;

  const canEditActivity = (act: Activity) =>
    isAdmin || (act.authorId === profile.uid && !act.locked);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 bg-white border border-slate-200 rounded-xl p-5">
        <div>
          <h1 className="font-display text-xl font-bold text-slate-900">Activités commerciales</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Saisissez vos activités en mode structuré ou en saisie libre, joignez vos justificatifs PDF ou photos.
          </p>
        </div>
        <button
          type="button"
          onClick={openNewModal}
          className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 text-white text-xs font-medium rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          Nouvelle activité
        </button>
      </div>

      {actionError && (
        <div className="rounded-lg bg-red-50 border border-red-200 px-4 py-2.5 text-xs text-red-800 flex items-center justify-between">
          <span>{actionError}</span>
          <button type="button" onClick={() => setActionError('')} className="text-red-700 hover:underline">
            Fermer
          </button>
        </div>
      )}

      {feedback && (
        <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs text-emerald-800 flex items-center justify-between">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback('')} className="text-emerald-700 hover:underline">
            Fermer
          </button>
        </div>
      )}

      {/* Filtres */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Rechercher par contenu, titre, collaborateur…"
            className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:border-blue-600 focus:outline-none"
          />
        </div>
        <select
          value={filterCat}
          onChange={(e) => setFilterCat(e.target.value)}
          className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
        >
          <option value="all">Toutes catégories</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
        <select
          value={filterAuthor}
          onChange={(e) => setFilterAuthor(e.target.value)}
          className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
        >
          <option value="all">Tous collaborateurs</option>
          {directory
            .filter((u) => u.status === 'active')
            .map((u) => (
              <option key={u.uid} value={u.uid}>{u.displayName}</option>
            ))}
        </select>
        <select
          value={filterTeam}
          onChange={(e) => setFilterTeam(e.target.value)}
          className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
        >
          <option value="all">Toutes équipes</option>
          {teams.map((t) => (
            <option key={t.id} value={t.id}>{t.name}</option>
          ))}
        </select>
        <input
          type="date"
          value={filterDate}
          onChange={(e) => setFilterDate(e.target.value)}
          className="px-3 py-2 text-xs border border-slate-200 rounded-lg font-mono"
        />
        {filterDate && (
          <button
            type="button"
            onClick={() => setFilterDate('')}
            className="text-xs text-slate-500 hover:text-slate-800"
          >
            Effacer date
          </button>
        )}
      </div>

      {/* Liste des activités */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <p className="text-sm text-slate-600">Aucune activité ne correspond à vos filtres.</p>
            <button
              type="button"
              onClick={openNewModal}
              className="inline-flex items-center gap-2 px-4 py-2 bg-slate-900 text-white text-xs font-medium rounded-lg hover:bg-slate-800"
            >
              <Plus className="w-4 h-4" />
              Enregistrer une activité
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filtered.map((act) => (
              <div
                key={act.id}
                className="p-4 hover:bg-slate-50 transition-colors flex flex-wrap items-start justify-between gap-4"
              >
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openDetails(act)}
                      className="text-sm font-semibold text-slate-900 hover:text-blue-700 text-left"
                    >
                      {act.title}
                    </button>
                    {act.locked && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700">
                        <Lock className="w-3 h-3" />
                        Verrouillée
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500">
                    <span className="font-mono tabular-nums">{formatDateFR(act.date)}</span>
                    {' · '}
                    <span className="font-medium text-slate-700">{act.authorName}</span>
                    {' · '}
                    <span>{act.categoryName}</span>
                    {' · '}
                    <span>{act.mode === 'structured' ? 'Formulaire structuré' : 'Saisie libre'}</span>
                    {' · '}
                    <span className={act.priority === 'urgent' ? 'text-red-600 font-medium' : ''}>
                      Priorité {PRIORITY_LABELS[act.priority]}
                    </span>
                    {act.attachmentCount > 0 && ` · ${act.attachmentCount} pièce(s) jointe(s)`}
                  </p>
                  {act.description && (
                    <p className="text-xs text-slate-600 line-clamp-2">{act.description}</p>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => openDetails(act)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-white"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    Détails
                  </button>
                  {canEditActivity(act) && (
                    <button
                      type="button"
                      onClick={() => openEditModal(act)}
                      className="p-1.5 text-slate-500 hover:text-blue-700 border border-slate-200 rounded-lg hover:bg-white"
                      title="Modifier"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={async () => {
                        setActionError('');
                        try {
                          await toggleActivityLock({ actor: profile, activity: act });
                          await onRefresh();
                        } catch (err: unknown) {
                          setActionError(
                            err instanceof Error ? err.message : 'Impossible de modifier le verrouillage.'
                          );
                        }
                      }}
                      className="p-1.5 text-slate-500 hover:text-amber-700 border border-slate-200 rounded-lg hover:bg-white"
                      title={act.locked ? 'Déverrouiller' : 'Verrouiller'}
                    >
                      {act.locked ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                    </button>
                  )}
                  {canEditActivity(act) && (
                    <button
                      type="button"
                      onClick={async () => {
                        setActionError('');
                        try {
                          await deleteActivityRecord({ actor: profile, activity: act });
                          await onRefresh();
                        } catch (err: unknown) {
                          setActionError(
                            err instanceof Error ? err.message : 'Impossible de supprimer cette activité.'
                          );
                        }
                      }}
                      className="p-1.5 text-slate-500 hover:text-red-700 border border-slate-200 rounded-lg hover:bg-white"
                      title="Supprimer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Modal Saisie / Modification */}
      {showEditor && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 overflow-y-auto">
          <div className="w-full max-w-2xl bg-white border border-slate-200 rounded-xl shadow-2xl overflow-hidden my-6">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">
                {editingActivity ? 'Modifier l’activité' : 'Enregistrer une activité'}
              </h2>
              <button
                type="button"
                onClick={() => setShowEditor(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
              {/* Sélecteur des 2 modes */}
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setMode('structured')}
                  className={`flex-1 py-2 text-xs font-medium rounded-md transition-colors ${
                    mode === 'structured' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  Mode 1 : Formulaire structuré
                </button>
                <button
                  type="button"
                  onClick={() => setMode('free')}
                  className={`flex-1 py-2 text-xs font-medium rounded-md transition-colors ${
                    mode === 'free' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  Mode 2 : Saisie libre
                </button>
              </div>

              {formError && (
                <div className="rounded-lg bg-red-50 border border-red-200 p-3 text-xs text-red-800">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Catégorie</label>
                  <select
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                  >
                    {activeCategories.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Date</label>
                  <input
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    required
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Priorité</label>
                  <select
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as 'low' | 'normal' | 'urgent')}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="low">Faible</option>
                    <option value="normal">Normale</option>
                    <option value="urgent">Urgente</option>
                  </select>
                </div>
              </div>

              {isAdmin && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Statut</label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as Activity['status'])}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="recorded">Enregistrée</option>
                    <option value="in_review">En révision</option>
                    <option value="validated">Validée</option>
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Titre résumé {mode === 'structured' ? '(optionnel, généré automatiquement si vide)' : ''}
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ex. Rendez-vous patrimonial Mme Dupont"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>

              {mode === 'structured' && currentFields.length > 0 && (
                <div className="space-y-3 pt-2 border-t border-slate-100">
                  <p className="text-xs font-semibold text-slate-700">Champs de la catégorie</p>
                  {currentFields.map((f) => {
                    if (f.type === 'attachment') {
                      return (
                        <div key={f.id}>
                          <label className="block text-xs font-medium text-slate-700 mb-1">
                            {f.label} {f.required ? '*' : ''}
                          </label>
                          <input
                            type="file"
                            accept=".pdf,image/jpeg,image/png,image/webp"
                            onChange={handleFilePick}
                            className="text-xs"
                          />
                        </div>
                      );
                    }
                    if (f.type === 'checkbox') {
                      return (
                        <label key={f.id} className="flex items-center gap-2 text-xs text-slate-800">
                          <input
                            type="checkbox"
                            checked={Boolean(formData[f.label])}
                            onChange={(e) =>
                              setFormData({ ...formData, [f.label]: e.target.checked })
                            }
                          />
                          <span>{f.label} {f.required ? '*' : ''}</span>
                        </label>
                      );
                    }
                    if (f.type === 'select') {
                      return (
                        <div key={f.id}>
                          <label className="block text-xs font-medium text-slate-700 mb-1">
                            {f.label} {f.required ? '*' : ''}
                          </label>
                          <select
                            value={String(formData[f.label] || '')}
                            onChange={(e) =>
                              setFormData({ ...formData, [f.label]: e.target.value })
                            }
                            className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                          >
                            <option value="">Sélectionner…</option>
                            {f.options.map((opt) => (
                              <option key={opt} value={opt}>{opt}</option>
                            ))}
                          </select>
                        </div>
                      );
                    }
                    if (f.type === 'long_text') {
                      return (
                        <div key={f.id}>
                          <label className="block text-xs font-medium text-slate-700 mb-1">
                            {f.label} {f.required ? '*' : ''}
                          </label>
                          <textarea
                            rows={2}
                            value={String(formData[f.label] || '')}
                            placeholder={f.placeholder}
                            onChange={(e) =>
                              setFormData({ ...formData, [f.label]: e.target.value })
                            }
                            className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                          />
                        </div>
                      );
                    }
                    return (
                      <div key={f.id}>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          {f.label} {f.required ? '*' : ''}
                        </label>
                        <input
                          type={f.type === 'number' ? 'number' : f.type === 'date' ? 'date' : 'text'}
                          value={String(formData[f.label] || '')}
                          placeholder={f.placeholder}
                          onChange={(e) =>
                            setFormData({
                              ...formData,
                              [f.label]: f.type === 'number' ? Number(e.target.value) : e.target.value,
                            })
                          }
                          className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                        />
                      </div>
                    );
                  })}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {mode === 'free' ? 'Description libre de votre activité *' : 'Notes complémentaires'}
                </label>
                <textarea
                  rows={mode === 'free' ? 4 : 2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Ex. Déplacement chez Mme Dupont pour faire le point sur son dossier."
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>

              {teams.length > 0 && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Équipe(s) associée(s)
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {teams.map((t) => {
                      const active = selectedTeamIds.includes(t.id);
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() =>
                            setSelectedTeamIds((prev) =>
                              active ? prev.filter((x) => x !== t.id) : [...prev, t.id]
                            )
                          }
                          className={`px-3 py-1 text-xs rounded-lg border transition-colors ${
                            active
                              ? 'bg-slate-900 text-white border-slate-900'
                              : 'bg-white text-slate-600 border-slate-200'
                          }`}
                        >
                          {t.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Pièces jointes privées */}
              <div className="pt-2 border-t border-slate-100 space-y-2">
                <label className="block text-xs font-medium text-slate-700">
                  Joindre une photo ou un PDF privé (max. 600 Ko)
                </label>
                <label className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer">
                  <Paperclip className="w-3.5 h-3.5" />
                  Ajouter un fichier
                  <input
                    type="file"
                    accept=".pdf,image/jpeg,image/png,image/webp"
                    onChange={handleFilePick}
                    className="hidden"
                  />
                </label>
                {pendingAttachments.length > 0 && (
                  <ul className="space-y-1 text-xs text-slate-600">
                    {pendingAttachments.map((att, idx) => (
                      <li key={`${att.fileName}-${idx}`} className="flex items-center justify-between bg-slate-50 px-3 py-1.5 rounded-lg">
                        <span className="truncate">{att.fileName} ({Math.round(att.sizeBytes / 1024)} Ko)</span>
                        <button
                          type="button"
                          onClick={() =>
                            setPendingAttachments((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="text-red-600 hover:underline ml-2"
                        >
                          Retirer
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowEditor(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50"
                >
                  {saving ? 'Enregistrement…' : 'Enregistrer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Panneau Détails, Commentaires & Pièces jointes */}
      {detailActivity && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 overflow-y-auto">
          <div className="w-full max-w-2xl bg-white border border-slate-200 rounded-xl shadow-2xl overflow-hidden my-6">
            <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">{detailActivity.title}</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {detailActivity.authorName} · {formatDateFR(detailActivity.date)} · {detailActivity.categoryName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailActivityId(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-5 max-h-[75vh] overflow-y-auto">
              {detailActivity.description && (
                <p className="text-sm text-slate-700 whitespace-pre-wrap">{detailActivity.description}</p>
              )}

              {Object.keys(detailActivity.formData || {}).length > 0 && (
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  {Object.entries(detailActivity.formData).map(([k, v]) => (
                    <div key={k}>
                      <p className="text-slate-500">{k}</p>
                      <p className="font-medium text-slate-900">
                        {v === true ? 'Oui' : v === false ? 'Non' : String(v || '—')}
                      </p>
                    </div>
                  ))}
                </div>
              )}

              {/* Pièces jointes privées */}
              <div className="space-y-2">
                <h3 className="text-xs font-semibold text-slate-900">Documents joints privés</h3>
                {loadingDetails ? (
                  <p className="text-xs text-slate-400">Chargement…</p>
                ) : attachments.length === 0 ? (
                  <p className="text-xs text-slate-400">Aucune pièce jointe.</p>
                ) : (
                  <div className="space-y-2">
                    {attachments.map((att) => (
                      <div
                        key={att.id}
                        className="flex items-center justify-between p-2.5 border border-slate-200 rounded-lg text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <FileText className="w-4 h-4 text-blue-600 shrink-0" />
                          <span className="truncate font-medium text-slate-800">{att.fileName}</span>
                          <span className="text-slate-400 shrink-0">
                            ({Math.round(att.sizeBytes / 1024)} Ko)
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => setPreviewAttachment(att)}
                            className="text-blue-700 hover:underline font-medium"
                          >
                            Aperçu
                          </button>
                          <a
                            href={att.dataUrl}
                            download={att.fileName}
                            className="text-slate-700 hover:text-slate-900 inline-flex items-center gap-1"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </a>
                          {canEditActivity(detailActivity) && (
                            <button
                              type="button"
                              onClick={async () => {
                                setActionError('');
                                try {
                                  await deleteActivityAttachment({
                                    activity: detailActivity,
                                    attachmentId: att.id,
                                  });
                                  setAttachments((prev) => prev.filter((x) => x.id !== att.id));
                                  await onRefresh();
                                } catch (err: unknown) {
                                  setActionError(
                                    err instanceof Error ? err.message : 'Impossible de supprimer la pièce jointe.'
                                  );
                                }
                              }}
                              className="text-red-600 hover:underline"
                            >
                              Supprimer
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Zone de commentaires */}
              <div className="space-y-3 pt-3 border-t border-slate-200">
                <h3 className="text-xs font-semibold text-slate-900">Commentaires & Réponses</h3>
                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {comments.length === 0 ? (
                    <p className="text-xs text-slate-400">Aucun commentaire pour le moment.</p>
                  ) : (
                    comments.map((c) => (
                      <div key={c.id} className="bg-slate-50 rounded-lg p-3 text-xs space-y-1">
                        <p className="font-semibold text-slate-900">{c.authorName}</p>
                        <p className="text-slate-700">{c.content}</p>
                      </div>
                    ))
                  )}
                </div>
                {canCommentOn(detailActivity) && (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!newComment.trim()) return;
                      setActionError('');
                      try {
                        await addActivityComment({
                          activity: detailActivity,
                          actor: profile,
                          content: newComment,
                        });
                        setNewComment('');
                        const refreshed = await listActivityComments(detailActivity.id);
                        setComments(refreshed);
                      } catch (err: unknown) {
                        setActionError(
                          err instanceof Error ? err.message : 'Impossible d’ajouter le commentaire.'
                        );
                      }
                    }}
                    className="flex gap-2"
                  >
                    <input
                      type="text"
                      value={newComment}
                      onChange={(e) => setNewComment(e.target.value)}
                      placeholder="Ajouter un commentaire ou répondre…"
                      className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-lg"
                    />
                    <button
                      type="submit"
                      className="px-4 py-2 bg-slate-900 text-white text-xs font-medium rounded-lg hover:bg-slate-800"
                    >
                      Envoyer
                    </button>
                  </form>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Aperçu PDF / Image */}
      {previewAttachment && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/75 p-4"
          onClick={() => setPreviewAttachment(null)}
        >
          <div
            className="w-full max-w-3xl bg-white rounded-xl overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-900">{previewAttachment.fileName}</span>
              <button
                type="button"
                onClick={() => setPreviewAttachment(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 bg-slate-100 flex items-center justify-center max-h-[75vh] overflow-auto">
              {previewAttachment.mimeType === 'application/pdf' ? (
                <iframe
                  title={previewAttachment.fileName}
                  src={previewAttachment.dataUrl}
                  className="w-full h-[65vh] rounded border border-slate-200 bg-white"
                />
              ) : (
                <img
                  src={previewAttachment.dataUrl}
                  alt={previewAttachment.fileName}
                  className="max-h-[65vh] object-contain rounded"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
