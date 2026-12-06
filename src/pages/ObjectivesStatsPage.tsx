import React, { useEffect, useMemo, useState } from 'react';
import { Award, BarChart3, Plus, Target, Trash2, X } from 'lucide-react';
import { formatDateFR, formatDateISO, getConfiguredWeekRange, getMonthRange } from '../lib/defaults';
import { deleteObjective, saveObjective } from '../services/firestoreService';
import type {
  Activity,
  ActivityCategory,
  DirectoryProfile,
  GeneralSettingsData,
  Objective,
  Team,
} from '../types/capfinances';

interface ObjectivesStatsPageProps {
  profile: DirectoryProfile;
  directory: DirectoryProfile[];
  teams: Team[];
  categories: ActivityCategory[];
  activities: Activity[];
  objectives: Objective[];
  generalSettings: GeneralSettingsData;
  onRefresh: () => Promise<void>;
}

export const ObjectivesStatsPage: React.FC<ObjectivesStatsPageProps> = ({
  profile,
  directory,
  teams,
  categories,
  activities,
  objectives,
  generalSettings,
  onRefresh,
}) => {
  const isAdmin = profile.role === 'super_admin' || profile.role === 'admin';
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<Objective | null>(null);
  const [title, setTitle] = useState('');
  const [type, setType] = useState<'individual' | 'team'>('individual');
  const [targetUserId, setTargetUserId] = useState('');
  const [targetTeamId, setTargetTeamId] = useState('');
  const [metric, setMetric] = useState<'total_activities' | 'category_activities'>('total_activities');
  const [categoryId, setCategoryId] = useState(categories[0]?.id || '');
  const [targetValue, setTargetValue] = useState(10);
  const [periodType, setPeriodType] = useState<'week' | 'month' | 'custom'>('month');
  const monthDef = getMonthRange();
  const [startDate, setStartDate] = useState(monthDef.startDate);
  const [endDate, setEndDate] = useState(monthDef.endDate);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const activeUsers = useMemo(
    () => directory.filter((u) => u.status === 'active'),
    [directory]
  );

  useEffect(() => {
    if (!categoryId && categories[0]?.id) {
      setCategoryId(categories[0].id);
    }
  }, [categories, categoryId]);

  const calcDone = (obj: Objective) => {
    return activities.filter((a) => {
      if (a.date < obj.startDate || a.date > obj.endDate) return false;
      if (obj.type === 'individual' && a.authorId !== obj.targetUserId) return false;
      if (obj.type === 'team' && !a.teamIds.includes(obj.targetTeamId)) return false;
      if (obj.metric === 'category_activities' && obj.categoryId && a.categoryId !== obj.categoryId)
        return false;
      return true;
    }).length;
  };

  // Répartition réelle par catégorie
  const categoryStats = useMemo(() => {
    const map = new Map<string, { name: string; color: string; count: number }>();
    categories.forEach((c) => map.set(c.id, { name: c.name, color: c.color, count: 0 }));
    activities.forEach((a) => {
      const entry = map.get(a.categoryId);
      if (entry) entry.count++;
      else map.set(a.categoryId, { name: a.categoryName, color: '#2563EB', count: 1 });
    });
    const list = Array.from(map.values()).filter((x) => x.count > 0);
    const max = Math.max(1, ...list.map((x) => x.count));
    return { list, max };
  }, [activities, categories]);

  // Tendance réelle sur les 7 derniers jours
  const last7Days = useMemo(() => {
    const days: Array<{ iso: string; label: string; count: number }> = [];
    const now = new Date();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      const iso = formatDateISO(d);
      days.push({
        iso,
        label: d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric' }),
        count: activities.filter((a) => a.date === iso).length,
      });
    }
    const max = Math.max(1, ...days.map((d) => d.count));
    return { days, max };
  }, [activities]);

  // Classement réel
  const leaderboard = useMemo(() => {
    const lbRange =
      generalSettings.leaderboardPeriod === 'week'
        ? getConfiguredWeekRange(generalSettings.weekStartDay, generalSettings.weekEndDay)
        : getMonthRange();

    return activeUsers
      .map((u) => {
        const uActs = activities.filter(
          (a) => a.authorId === u.uid && a.date >= lbRange.startDate && a.date <= lbRange.endDate
        );
        let score = uActs.length;
        if (generalSettings.leaderboardMetric === 'validated_activities') {
          score = uActs.filter((a) => a.status === 'validated').length;
        } else if (generalSettings.leaderboardMetric === 'contracts') {
          score = uActs.filter((a) => a.categoryName.toLowerCase().includes('contrat')).length;
        }
        return { user: u, score, total: uActs.length };
      })
      .sort((a, b) => b.score - a.score);
  }, [activeUsers, activities, generalSettings]);

  const openNew = () => {
    setEditing(null);
    setTitle('');
    setType('individual');
    setTargetUserId(activeUsers[0]?.uid || '');
    setTargetTeamId(teams[0]?.id || '');
    setMetric('total_activities');
    setCategoryId(categories[0]?.id || '');
    setTargetValue(10);
    setPeriodType('month');
    const mr = getMonthRange();
    setStartDate(mr.startDate);
    setEndDate(mr.endDate);
    setShowModal(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    if (type === 'individual' && !targetUserId) {
      setErrorMsg('Sélectionnez un collaborateur cible.');
      return;
    }
    if (type === 'team' && !targetTeamId) {
      setErrorMsg('Créez et sélectionnez une équipe avant de créer un objectif d’équipe.');
      return;
    }
    setSaving(true);
    setErrorMsg('');
    try {
      await saveObjective({
        actor: profile,
        objective: editing,
        data: {
          title: title.trim(),
          type,
          targetUserId: type === 'individual' ? targetUserId : '',
          targetTeamId: type === 'team' ? targetTeamId : '',
          metric,
          categoryId: metric === 'category_activities' ? categoryId : '',
          targetValue: Math.max(1, Number(targetValue) || 1),
          periodType,
          startDate,
          endDate,
        },
      });
      setShowModal(false);
      await onRefresh();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur lors de la sauvegarde de l’objectif.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Target className="w-5 h-5 text-blue-600" />
          <div>
            <h1 className="font-display text-xl font-bold text-slate-900">
              Objectifs & Statistiques réelles
            </h1>
            <p className="text-xs text-slate-500">
              Tous les indicateurs sont calculés automatiquement à partir des activités commerciales enregistrées.
            </p>
          </div>
        </div>

        {isAdmin && (
          <button
            type="button"
            onClick={openNew}
            className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 text-white text-xs font-medium rounded-lg hover:bg-blue-700"
          >
            <Plus className="w-4 h-4" />
            Nouvel objectif
          </button>
        )}
      </div>

      {errorMsg && (
        <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-2.5 text-xs text-red-900 flex items-center justify-between">
          <span>{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg('')} className="hover:underline">
            Fermer
          </button>
        </div>
      )}

      {/* Graphiques statistiques réels */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-blue-600" />
            <h2 className="text-sm font-semibold text-slate-900">Activités sur les 7 derniers jours</h2>
          </div>
          <div className="grid grid-cols-7 gap-2 items-end h-40 pt-4">
            {last7Days.days.map((d) => {
              const hPct = Math.round((d.count / last7Days.max) * 100);
              return (
                <div key={d.iso} className="flex flex-col items-center gap-1.5 h-full justify-end">
                  <span className="text-[11px] font-mono tabular-nums text-slate-600">
                    {d.count}
                  </span>
                  <div className="w-full max-w-[36px] bg-slate-100 rounded-t-md h-24 flex items-end overflow-hidden">
                    <div
                      className="w-full bg-blue-600 rounded-t-md transition-all"
                      style={{ height: `${Math.max(d.count > 0 ? 10 : 0, hPct)}%` }}
                    />
                  </div>
                  <span className="text-[10px] text-slate-500 truncate w-full text-center">
                    {d.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900">Répartition par catégorie</h2>
          {categoryStats.list.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">
              Aucune activité enregistrée pour afficher la répartition.
            </p>
          ) : (
            <div className="space-y-3">
              {categoryStats.list.map((c) => (
                <div key={c.name} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-medium text-slate-800">{c.name}</span>
                    <span className="font-mono tabular-nums text-slate-600">{c.count}</span>
                  </div>
                  <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${Math.round((c.count / categoryStats.max) * 100)}%`,
                        backgroundColor: c.color,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Objectifs + Classement */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900">Objectifs individuels et collectifs</h2>
          {objectives.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">Aucun objectif défini.</p>
          ) : (
            <div className="space-y-4">
              {objectives.map((obj) => {
                const done = calcDone(obj);
                const pct = Math.min(100, Math.round((done / Math.max(1, obj.targetValue)) * 100));
                const targetName =
                  obj.type === 'individual'
                    ? directory.find((u) => u.uid === obj.targetUserId)?.displayName || 'Collaborateur'
                    : teams.find((t) => t.id === obj.targetTeamId)?.name || 'Équipe';
                return (
                  <div key={obj.id} className="p-4 border border-slate-200 rounded-xl space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-slate-900">{obj.title}</p>
                        <p className="text-xs text-slate-500">
                          {obj.type === 'individual' ? 'Individuel' : 'Équipe'} : {targetName} ·{' '}
                          <span className="font-mono tabular-nums">
                            {formatDateFR(obj.startDate)} – {formatDateFR(obj.endDate)}
                          </span>
                        </p>
                      </div>
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={async () => {
                            setErrorMsg('');
                            try {
                              await deleteObjective(obj.id);
                              await onRefresh();
                            } catch (err: unknown) {
                              setErrorMsg(
                                err instanceof Error ? err.message : 'Impossible de supprimer cet objectif.'
                              );
                            }
                          }}
                          className="p-1 text-slate-400 hover:text-red-600"
                          title="Supprimer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                      <span className="text-slate-600">{done} réalisé(s)</span>
                      <span className="font-semibold text-slate-900">
                        Cible : {obj.targetValue} ({pct}%)
                      </span>
                    </div>
                    <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full ${pct >= 100 ? 'bg-emerald-600' : 'bg-blue-600'}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Award className="w-4 h-4 text-blue-600" />
              <h2 className="text-sm font-semibold text-slate-900">Classement</h2>
            </div>
            <span className="text-xs text-slate-500">
              {generalSettings.leaderboardPeriod === 'week' ? 'Semaine en cours' : 'Mois en cours'}
            </span>
          </div>
          <div className="divide-y divide-slate-100">
            {leaderboard.map((row, idx) => (
              <div key={row.user.uid} className="py-2.5 flex items-center justify-between text-xs">
                <div className="flex items-center gap-3">
                  <span className="w-6 font-mono font-semibold text-slate-500 tabular-nums">
                    #{idx + 1}
                  </span>
                  <span className="font-medium text-slate-900">{row.user.displayName}</span>
                </div>
                <span className="font-mono font-semibold text-slate-900 tabular-nums">
                  {row.score}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Modal création objectif */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">Créer un objectif</h2>
              <button type="button" onClick={() => setShowModal(false)} className="p-1 text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSave} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Titre</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ex. 15 R1 sur le mois"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Portée</label>
                  <select
                    value={type}
                    onChange={(e) => setType(e.target.value as 'individual' | 'team')}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                  >
                    <option value="individual">Individuel</option>
                    <option value="team">Collectif (Équipe)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {type === 'individual' ? 'Collaborateur' : 'Équipe'}
                  </label>
                  {type === 'individual' ? (
                    <select
                      value={targetUserId}
                      onChange={(e) => setTargetUserId(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                    >
                      {activeUsers.map((u) => (
                        <option key={u.uid} value={u.uid}>{u.displayName}</option>
                      ))}
                    </select>
                  ) : (
                    <select
                      value={targetTeamId}
                      onChange={(e) => setTargetTeamId(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                    >
                      {teams.map((t) => (
                        <option key={t.id} value={t.id}>{t.name}</option>
                      ))}
                    </select>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Indicateur</label>
                  <select
                    value={metric}
                    onChange={(e) =>
                      setMetric(e.target.value as 'total_activities' | 'category_activities')
                    }
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                  >
                    <option value="total_activities">Toutes activités</option>
                    <option value="category_activities">Catégorie spécifique</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Cible chiffrée</label>
                  <input
                    type="number"
                    min={1}
                    value={targetValue}
                    onChange={(e) => setTargetValue(Number(e.target.value))}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg font-mono"
                  />
                </div>
              </div>

              {metric === 'category_activities' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Catégorie</label>
                  <select
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Période</label>
                  <select
                    value={periodType}
                    onChange={(e) => {
                      const pt = e.target.value as 'week' | 'month' | 'custom';
                      setPeriodType(pt);
                      if (pt === 'week') {
                        const wr = getConfiguredWeekRange(
                          generalSettings.weekStartDay,
                          generalSettings.weekEndDay
                        );
                        setStartDate(wr.startDate);
                        setEndDate(wr.endDate);
                      } else if (pt === 'month') {
                        const mr = getMonthRange();
                        setStartDate(mr.startDate);
                        setEndDate(mr.endDate);
                      }
                    }}
                    className="w-full px-2 py-2 text-xs border border-slate-200 rounded-lg"
                  >
                    <option value="week">Semaine</option>
                    <option value="month">Mois</option>
                    <option value="custom">Personnalisée</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Début</label>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full px-2 py-2 text-xs border border-slate-200 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Fin</label>
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full px-2 py-2 text-xs border border-slate-200 rounded-lg font-mono"
                  />
                </div>
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 text-xs text-slate-600"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 bg-blue-600 text-white text-xs font-medium rounded-lg hover:bg-blue-700"
                >
                  {saving ? 'Enregistrement…' : 'Enregistrer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
