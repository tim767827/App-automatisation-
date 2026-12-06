import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Lightbulb,
  PlayCircle,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  deleteHelpArticle,
  saveHelpArticle,
  saveHelpCategory,
  saveUserOnboarding,
} from '../services/firestoreService';
import type {
  DirectoryProfile,
  HelpArticle,
  HelpCategory,
  UserOnboarding,
  UserRole,
} from '../types/capfinances';

interface HelpCenterPageProps {
  profile: DirectoryProfile;
  helpCategories: HelpCategory[];
  helpArticles: HelpArticle[];
  onboarding: UserOnboarding;
  onStartTour: () => void;
  onRefresh: () => Promise<void>;
}

export const HelpCenterPage: React.FC<HelpCenterPageProps> = ({
  profile,
  helpCategories,
  helpArticles,
  onboarding,
  onStartTour,
  onRefresh,
}) => {
  const canManage =
    profile.role === 'super_admin' ||
    profile.role === 'admin' ||
    profile.permissions.canManageHelp;

  const [search, setSearch] = useState('');
  const [selectedCat, setSelectedCat] = useState('all');
  const [activeArticle, setActiveArticle] = useState<HelpArticle | null>(null);

  // CMS éditeur de tutoriel
  const [showEditor, setShowEditor] = useState(false);
  const [editingArt, setEditingArt] = useState<HelpArticle | null>(null);
  const [artCatId, setArtCatId] = useState(helpCategories[0]?.id || '');
  const [artTitle, setArtTitle] = useState('');
  const [artSummary, setArtSummary] = useState('');
  const [artStepsText, setArtStepsText] = useState('');
  const [artTips, setArtTips] = useState('');
  const [artWarnings, setArtWarnings] = useState('');
  const [artRoles, setArtRoles] = useState<UserRole[]>(['collaborator', 'manager', 'admin', 'super_admin']);
  const [artPublished, setArtPublished] = useState(true);

  const [newCatTitle, setNewCatTitle] = useState('');
  const [actionError, setActionError] = useState('');

  useEffect(() => {
    if (!artCatId && helpCategories[0]?.id) {
      setArtCatId(helpCategories[0].id);
    }
  }, [helpCategories, artCatId]);

  const visibleArticles = useMemo(() => {
    const q = search.trim().toLowerCase();
    return helpArticles.filter((a) => {
      if (!canManage && (!a.published || !a.targetRoles.includes(profile.role))) return false;
      if (selectedCat !== 'all' && a.categoryId !== selectedCat) return false;
      if (q) {
        const hay = `${a.title} ${a.summary} ${a.steps.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [helpArticles, canManage, profile.role, selectedCat, search]);

  const completedSet = new Set(onboarding.completedArticleIds || []);
  const trainingPercent =
    visibleArticles.length > 0
      ? Math.round(
          (visibleArticles.filter((a) => completedSet.has(a.id)).length / visibleArticles.length) *
            100
        )
      : 0;

  const markArticleRead = async (articleId: string) => {
    setActionError('');
    try {
      const next = Array.from(new Set([...(onboarding.completedArticleIds || []), articleId]));
      await saveUserOnboarding({
        uid: profile.uid,
        tourCompleted: onboarding.tourCompleted,
        tourDismissed: onboarding.tourDismissed,
        lastStep: onboarding.lastStep,
        completedArticleIds: next,
      });
      await onRefresh();
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : 'Impossible d’enregistrer la progression.');
    }
  };

  const openEditor = (art?: HelpArticle) => {
    setActionError('');
    setEditingArt(art || null);
    setArtCatId(art?.categoryId || helpCategories[0]?.id || '');
    setArtTitle(art?.title || '');
    setArtSummary(art?.summary || '');
    setArtStepsText(art ? art.steps.join('\n') : '');
    setArtTips(art?.tips || '');
    setArtWarnings(art?.warnings || '');
    setArtRoles(art?.targetRoles || ['collaborator', 'manager', 'admin', 'super_admin']);
    setArtPublished(art ? art.published : true);
    setShowEditor(true);
  };

  const handleSaveArticle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!artTitle.trim() || !artCatId) return;
    setActionError('');
    try {
      await saveHelpArticle({
        article: editingArt,
        categoryId: artCatId,
        title: artTitle,
        summary: artSummary,
        steps: artStepsText
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean),
        tips: artTips,
        warnings: artWarnings,
        targetRoles: artRoles.length > 0 ? artRoles : ['super_admin'],
        published: artPublished,
        order: editingArt?.order || helpArticles.length + 1,
      });
      setShowEditor(false);
      await onRefresh();
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : 'Erreur lors de la sauvegarde du tutoriel.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <BookOpen className="w-5 h-5 text-blue-600" />
          <div>
            <h1 className="font-display text-xl font-bold text-slate-900">
              Guide d’utilisation & Centre d’aide
            </h1>
            <p className="text-xs text-slate-500">
              Tutoriels étape par étape adaptés à votre rôle, accessibles sans aucune connaissance technique.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onStartTour}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
          >
            <PlayCircle className="w-4 h-4 text-blue-600" />
            Relancer la visite guidée
          </button>
          {canManage && (
            <button
              type="button"
              onClick={() => openEditor()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
            >
              <Plus className="w-4 h-4" />
              Ajouter un tutoriel
            </button>
          )}
        </div>
      </div>

      {actionError && (
        <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-2.5 text-xs text-red-900 flex items-center justify-between">
          <span>{actionError}</span>
          <button type="button" onClick={() => setActionError('')} className="hover:underline">
            Fermer
          </button>
        </div>
      )}

      {/* Suivi de formation & Barre de recherche */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher un tutoriel (ex. Excel, activité, tâche, mot de passe)…"
              className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:border-blue-600 focus:outline-none"
            />
          </div>
          <select
            value={selectedCat}
            onChange={(e) => setSelectedCat(e.target.value)}
            className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
          >
            <option value="all">Toutes les catégories</option>
            {helpCategories.map((c) => (
              <option key={c.id} value={c.id}>{c.title}</option>
            ))}
          </select>
        </div>

        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-4 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-900">Ma progression de formation</span>
            <span className="font-mono font-semibold text-blue-700 tabular-nums">
              {trainingPercent}%
            </span>
          </div>
          <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
            <div className="h-full bg-blue-600 rounded-full" style={{ width: `${trainingPercent}%` }} />
          </div>
        </div>
      </div>

      {canManage && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center gap-3">
          <span className="text-xs font-semibold text-slate-700">Ajouter une catégorie d’aide :</span>
          <input
            type="text"
            value={newCatTitle}
            onChange={(e) => setNewCatTitle(e.target.value)}
            placeholder="Nom de catégorie"
            className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg"
          />
          <button
            type="button"
            onClick={async () => {
              if (!newCatTitle.trim()) return;
              setActionError('');
              try {
                await saveHelpCategory({
                  title: newCatTitle,
                  description: 'Catégorie personnalisée Capfinances',
                  order: helpCategories.length + 1,
                });
                setNewCatTitle('');
                await onRefresh();
              } catch (err: unknown) {
                setActionError(
                  err instanceof Error ? err.message : 'Erreur lors de la création de la catégorie.'
                );
              }
            }}
            className="px-3 py-1.5 bg-slate-900 text-white text-xs font-medium rounded-lg hover:bg-slate-800"
          >
            Créer
          </button>
        </div>
      )}

      {/* Liste des fiches & lecteur de tutoriel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 space-y-3">
          {visibleArticles.map((art) => {
            const read = completedSet.has(art.id);
            const active = activeArticle?.id === art.id;
            return (
              <div
                key={art.id}
                onClick={() => setActiveArticle(art)}
                className={`p-4 rounded-xl border cursor-pointer transition-colors space-y-1.5 ${
                  active
                    ? 'bg-blue-50/70 border-blue-500'
                    : 'bg-white border-slate-200 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="text-sm font-semibold text-slate-900">{art.title}</p>
                  {read && <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />}
                </div>
                <p className="text-xs text-slate-500">{art.summary}</p>
                <div className="flex items-center justify-between pt-1">
                  <span className="text-[11px] text-slate-400">
                    {helpCategories.find((c) => c.id === art.categoryId)?.title || 'Guide'}
                    {!art.published ? ' · Brouillon' : ''}
                  </span>
                  {canManage && (
                    <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => openEditor(art)}
                        className="text-[11px] text-blue-700 hover:underline"
                      >
                        Modifier
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          setActionError('');
                          try {
                            await deleteHelpArticle(art.id);
                            if (activeArticle?.id === art.id) setActiveArticle(null);
                            await onRefresh();
                          } catch (err: unknown) {
                            setActionError(
                              err instanceof Error ? err.message : 'Impossible de supprimer ce tutoriel.'
                            );
                          }
                        }}
                        className="text-[11px] text-red-600 hover:underline"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
          {activeArticle ? (
            <div className="space-y-5">
              <div className="space-y-1">
                <p className="text-xs font-medium text-blue-700">
                  {helpCategories.find((c) => c.id === activeArticle.categoryId)?.title}
                </p>
                <h2 className="font-display text-xl font-bold text-slate-900">
                  {activeArticle.title}
                </h2>
                <p className="text-sm text-slate-600">{activeArticle.summary}</p>
              </div>

              <div className="space-y-2.5">
                <h3 className="text-xs font-semibold text-slate-900">Étapes à suivre</h3>
                <ol className="space-y-2.5">
                  {activeArticle.steps.map((st, idx) => (
                    <li key={idx} className="flex items-start gap-3 text-sm text-slate-700">
                      <span className="w-6 h-6 rounded-full bg-slate-900 text-white text-xs font-mono font-semibold flex items-center justify-center shrink-0">
                        {idx + 1}
                      </span>
                      <span className="pt-0.5">{st}</span>
                    </li>
                  ))}
                </ol>
              </div>

              {activeArticle.tips && (
                <div className="p-4 rounded-xl bg-blue-50 border border-blue-200 flex items-start gap-3 text-xs text-blue-900">
                  <Lightbulb className="w-4 h-4 shrink-0 mt-0.5 text-blue-700" />
                  <div>
                    <p className="font-semibold">Conseil pratique</p>
                    <p className="mt-0.5">{activeArticle.tips}</p>
                  </div>
                </div>
              )}

              {activeArticle.warnings && (
                <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 flex items-start gap-3 text-xs text-amber-900">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                  <div>
                    <p className="font-semibold">Attention — Action sensible</p>
                    <p className="mt-0.5">{activeArticle.warnings}</p>
                  </div>
                </div>
              )}

              <div className="pt-3 border-t border-slate-100 flex justify-end">
                <button
                  type="button"
                  onClick={() => markArticleRead(activeArticle.id)}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-emerald-600 text-white text-xs font-medium rounded-lg hover:bg-emerald-700"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {completedSet.has(activeArticle.id)
                    ? 'Tutoriel déjà validé'
                    : 'Marquer ce tutoriel comme consulté'}
                </button>
              </div>
            </div>
          ) : (
            <div className="py-16 text-center space-y-2">
              <BookOpen className="w-8 h-8 text-slate-300 mx-auto" />
              <p className="text-sm font-medium text-slate-700">
                Sélectionnez un tutoriel à gauche pour l’afficher étape par étape.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Éditeur CMS tutoriel (Admin) */}
      {showEditor && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 overflow-y-auto">
          <div className="w-full max-w-xl bg-white border border-slate-200 rounded-xl p-6 space-y-4 shadow-2xl my-6">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">
                {editingArt ? 'Modifier le tutoriel' : 'Ajouter un tutoriel'}
              </h3>
              <button type="button" onClick={() => setShowEditor(false)} className="p-1 text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveArticle} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Catégorie</label>
                  <select
                    value={artCatId}
                    onChange={(e) => setArtCatId(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                  >
                    {helpCategories.map((c) => (
                      <option key={c.id} value={c.id}>{c.title}</option>
                    ))}
                  </select>
                </div>
                <div className="flex items-end pb-2">
                  <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                    <input
                      type="checkbox"
                      checked={artPublished}
                      onChange={(e) => setArtPublished(e.target.checked)}
                    />
                    Publier immédiatement
                  </label>
                </div>
              </div>
              <input
                type="text"
                required
                value={artTitle}
                onChange={(e) => setArtTitle(e.target.value)}
                placeholder="Titre du tutoriel"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
              <input
                type="text"
                value={artSummary}
                onChange={(e) => setArtSummary(e.target.value)}
                placeholder="Résumé en 1 phrase"
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              />
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Étapes (1 ligne = 1 étape)
                </label>
                <textarea
                  rows={4}
                  value={artStepsText}
                  onChange={(e) => setArtStepsText(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                />
              </div>
              <input
                type="text"
                value={artTips}
                onChange={(e) => setArtTips(e.target.value)}
                placeholder="Conseil pratique (optionnel)"
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              />
              <input
                type="text"
                value={artWarnings}
                onChange={(e) => setArtWarnings(e.target.value)}
                placeholder="Avertissement action sensible (optionnel)"
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              />
              <div>
                <p className="text-xs font-medium text-slate-700 mb-1">Rôles autorisés à voir ce guide :</p>
                <div className="flex flex-wrap gap-3 text-xs">
                  {(['collaborator', 'manager', 'admin', 'super_admin'] as UserRole[]).map((r) => (
                    <label key={r} className="flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={artRoles.includes(r)}
                        onChange={() =>
                          setArtRoles((prev) =>
                            prev.includes(r) ? prev.filter((x) => x !== r) : [...prev, r]
                          )
                        }
                      />
                      <span>{r}</span>
                    </label>
                  ))}
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowEditor(false)} className="px-3 py-1.5 text-xs text-slate-600">
                  Annuler
                </button>
                <button type="submit" className="px-4 py-1.5 bg-blue-600 text-white text-xs font-medium rounded-lg">
                  Enregistrer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
