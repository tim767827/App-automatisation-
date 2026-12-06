import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Award,
  CheckCircle2,
  Database,
  FileSpreadsheet,
  Lock,
  Plus,
  UserCheck,
} from 'lucide-react';
import {
  PRIORITY_LABELS,
  formatDateFR,
  formatDateISO,
  getConfiguredWeekRange,
  getMonthRange,
} from '../lib/defaults';
import { seedDemoWorkspace, updateTaskStatus } from '../services/firestoreService';
import type {
  Activity,
  ActivityCategory,
  AppTab,
  DirectoryProfile,
  GeneralSettingsData,
  Objective,
  TaskItem,
  Team,
} from '../types/capfinances';

interface DashboardPageProps {
  profile: DirectoryProfile;
  directory: DirectoryProfile[];
  teams: Team[];
  categories: ActivityCategory[];
  activities: Activity[];
  objectives: Objective[];
  tasks: TaskItem[];
  generalSettings: GeneralSettingsData;
  onNavigate: (tab: AppTab) => void;
  onRefresh: () => Promise<void>;
}

export const DashboardPage: React.FC<DashboardPageProps> = ({
  profile,
  directory,
  teams,
  categories,
  activities,
  objectives,
  tasks,
  generalSettings,
  onNavigate,
  onRefresh,
}) => {
  const isAdmin = profile.role === 'super_admin' || profile.role === 'admin';
  const todayISO = formatDateISO(new Date());

  const [periodMode, setPeriodMode] = useState<'week' | 'month' | 'custom'>('week');
  const [filterTeamId, setFilterTeamId] = useState('all');
  const [filterUserId, setFilterUserId] = useState('all');
  const [filterCatId, setFilterCatId] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');
  const [customDate, setCustomDate] = useState('');
  const [seeding, setSeeding] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const periodRange = useMemo(() => {
    if (periodMode === 'month') return getMonthRange();
    if (periodMode === 'custom' && customDate) return { startDate: customDate, endDate: customDate };
    return getConfiguredWeekRange(generalSettings.weekStartDay, generalSettings.weekEndDay);
  }, [periodMode, customDate, generalSettings.weekStartDay, generalSettings.weekEndDay]);

  const filteredActivities = useMemo(() => {
    return activities.filter((a) => {
      if (a.date < periodRange.startDate || a.date > periodRange.endDate) return false;
      if (filterUserId !== 'all' && a.authorId !== filterUserId) return false;
      if (filterTeamId !== 'all' && !a.teamIds.includes(filterTeamId)) return false;
      if (filterCatId !== 'all' && a.categoryId !== filterCatId) return false;
      if (filterStatus !== 'all' && a.status !== filterStatus) return false;
      return true;
    });
  }, [activities, periodRange, filterUserId, filterTeamId, filterCatId, filterStatus]);

  const activeUsers = useMemo(() => directory.filter((u) => u.status === 'active'), [directory]);
  const pendingUsers = useMemo(() => directory.filter((u) => u.status === 'pending'), [directory]);

  const overdueTasks = useMemo(
    () => tasks.filter((t) => t.status !== 'done' && t.dueDate && t.dueDate < todayISO),
    [tasks, todayISO]
  );

  const calcObjectiveProgress = (obj: Objective): number => {
    const matching = activities.filter((a) => {
      if (a.date < obj.startDate || a.date > obj.endDate) return false;
      if (obj.type === 'individual' && a.authorId !== obj.targetUserId) return false;
      if (obj.type === 'team' && !a.teamIds.includes(obj.targetTeamId)) return false;
      if (obj.metric === 'category_activities' && obj.categoryId && a.categoryId !== obj.categoryId)
        return false;
      return true;
    });
    return matching.length;
  };

  const globalObjectivePct = useMemo(() => {
    if (objectives.length === 0) return 0;
    const sum = objectives.reduce((acc, obj) => {
      const done = calcObjectiveProgress(obj);
      return acc + Math.min(100, Math.round((done / Math.max(1, obj.targetValue)) * 100));
    }, 0);
    return Math.round(sum / objectives.length);
  }, [objectives, activities]);

  const usersWithoutActivityInPeriod = useMemo(() => {
    const activeIds = new Set(filteredActivities.map((a) => a.authorId));
    return activeUsers.filter((u) => u.role !== 'super_admin' && !activeIds.has(u.uid));
  }, [activeUsers, filteredActivities]);

  const handleSeedDemo = async () => {
    setSeeding(true);
    setErrorMsg('');
    try {
      await seedDemoWorkspace(profile);
      await onRefresh();
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Impossible de créer les données de démonstration.'
      );
    } finally {
      setSeeding(false);
    }
  };

  // Classement réel configurable
  const leaderboardRows = useMemo(() => {
    const lbRange =
      generalSettings.leaderboardPeriod === 'week'
        ? getConfiguredWeekRange(generalSettings.weekStartDay, generalSettings.weekEndDay)
        : getMonthRange();

    const visibleUsers = isAdmin
      ? activeUsers
      : activeUsers.filter(
          (u) =>
            u.uid === profile.uid ||
            u.teamIds.some((tid) => profile.teamIds.includes(tid))
        );

    return visibleUsers
      .map((u) => {
        const userActs = activities.filter(
          (a) => a.authorId === u.uid && a.date >= lbRange.startDate && a.date <= lbRange.endDate
        );
        let score = userActs.length;
        if (generalSettings.leaderboardMetric === 'validated_activities') {
          score = userActs.filter((a) => a.status === 'validated').length;
        } else if (generalSettings.leaderboardMetric === 'contracts') {
          score = userActs.filter((a) => a.categoryName.toLowerCase().includes('contrat')).length;
        }
        return { user: u, score, total: userActs.length };
      })
      .sort((a, b) => b.score - a.score);
  }, [activeUsers, activities, generalSettings, isAdmin, profile]);

  if (isAdmin) {
    const kpis = [
      { label: 'Collaborateurs actifs', value: activeUsers.filter((u) => u.role === 'collaborator').length },
      { label: 'Responsables', value: activeUsers.filter((u) => u.role === 'manager').length },
      { label: 'Administrateurs', value: activeUsers.filter((u) => u.role === 'admin' || u.role === 'super_admin').length },
      { label: 'Équipes', value: teams.length },
      { label: 'Activités totales', value: activities.length },
      { label: 'Activités période', value: filteredActivities.length },
      { label: 'Progression objectifs', value: `${globalObjectivePct}%` },
      { label: 'Tâches en cours', value: tasks.filter((t) => t.status !== 'done').length },
      { label: 'Tâches terminées', value: tasks.filter((t) => t.status === 'done').length },
      { label: 'Tâches en retard', value: overdueTasks.length, danger: overdueTasks.length > 0 },
    ];

    return (
      <div className="space-y-6">
        {/* Bandeau d'actions rapides intuitives */}
        <div className="flex flex-wrap items-center justify-between gap-4 bg-white border border-slate-200 rounded-xl p-5">
          <div>
            <h1 className="font-display text-xl font-bold text-slate-900">
              Tableau de bord de direction — {profile.firstName}
            </h1>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              Période affichée : du {formatDateFR(periodRange.startDate)} au {formatDateFR(periodRange.endDate)}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            {activities.length === 0 && (
              <button
                type="button"
                disabled={seeding}
                onClick={handleSeedDemo}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
              >
                <Database className="w-3.5 h-3.5" />
                {seeding ? 'Chargement…' : 'Charger un exemple de démonstration'}
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate('excel')}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap"
            >
              <FileSpreadsheet className="w-4 h-4" />
              Ouvrir la page Tableau Excel
            </button>
            <button
              type="button"
              onClick={() => onNavigate('activities')}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Nouvelle activité
            </button>
          </div>
        </div>

        {errorMsg && (
          <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-2.5 text-xs text-red-900 flex items-center justify-between">
            <span>{errorMsg}</span>
            <button type="button" onClick={() => setErrorMsg('')} className="hover:underline">
              Fermer
            </button>
          </div>
        )}

        {/* Vue générale — 10 indicateurs */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {kpis.map((k) => (
            <div
              key={k.label}
              className="bg-white border border-slate-200 rounded-xl p-4 space-y-1"
            >
              <p className="text-xs text-slate-500 truncate">{k.label}</p>
              <p
                className={`text-2xl font-display font-bold tabular-nums ${
                  k.danger ? 'text-red-600' : 'text-slate-900'
                }`}
              >
                {k.value}
              </p>
            </div>
          ))}
        </div>

        {/* Filtres du tableau de bord */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setPeriodMode('week')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                periodMode === 'week' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Semaine
            </button>
            <button
              type="button"
              onClick={() => setPeriodMode('month')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                periodMode === 'month' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Mois
            </button>
            <button
              type="button"
              onClick={() => setPeriodMode('custom')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                periodMode === 'custom' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Date précise
            </button>
          </div>

          {periodMode === 'custom' && (
            <input
              type="date"
              value={customDate}
              onChange={(e) => setCustomDate(e.target.value)}
              className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg font-mono"
            />
          )}

          <select
            value={filterTeamId}
            onChange={(e) => setFilterTeamId(e.target.value)}
            className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
          >
            <option value="all">Toutes les équipes</option>
            {teams.map((t) => (
              <option key={t.id} value={t.id}>{t.name}</option>
            ))}
          </select>

          <select
            value={filterUserId}
            onChange={(e) => setFilterUserId(e.target.value)}
            className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
          >
            <option value="all">Tous les collaborateurs</option>
            {activeUsers.map((u) => (
              <option key={u.uid} value={u.uid}>{u.displayName}</option>
            ))}
          </select>

          <select
            value={filterCatId}
            onChange={(e) => setFilterCatId(e.target.value)}
            className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
          >
            <option value="all">Toutes les catégories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>

          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
          >
            <option value="all">Tous les statuts</option>
            <option value="recorded">Enregistrée</option>
            <option value="in_review">En révision</option>
            <option value="validated">Validée</option>
          </select>
        </div>

        {/* Alertes + Tableau des collaborateurs */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">Tableau des collaborateurs</h2>
              <span className="text-xs text-slate-500 tabular-nums">{directory.length} compte(s)</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                    <th className="py-2.5 px-4">Collaborateur</th>
                    <th className="py-2.5 px-3">Équipe(s)</th>
                    <th className="py-2.5 px-3 text-right">Activités</th>
                    <th className="py-2.5 px-3 text-right">Progression</th>
                    <th className="py-2.5 px-3">Dernière saisie</th>
                    <th className="py-2.5 px-4">Statut</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {directory.map((u) => {
                    const uActs = filteredActivities.filter((a) => a.authorId === u.uid);
                    const uObjs = objectives.filter((o) => o.type === 'individual' && o.targetUserId === u.uid);
                    const pct =
                      uObjs.length > 0
                        ? Math.round(
                            uObjs.reduce(
                              (acc, o) =>
                                acc + Math.min(100, (calcObjectiveProgress(o) / Math.max(1, o.targetValue)) * 100),
                              0
                            ) / uObjs.length
                          )
                        : null;
                    const teamLabels =
                      u.teamIds.length > 0
                        ? u.teamIds.map((id) => teams.find((t) => t.id === id)?.name || id).join(', ')
                        : 'Aucune';
                    return (
                      <tr key={u.uid} className="hover:bg-slate-50">
                        <td className="py-2.5 px-4 font-medium text-slate-900">{u.displayName}</td>
                        <td className="py-2.5 px-3 text-slate-600">{teamLabels}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-900">
                          {uActs.length}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                          {pct !== null ? `${pct}%` : '—'}
                        </td>
                        <td className="py-2.5 px-3 font-mono tabular-nums text-slate-500">
                          {u.lastActivityAt ? formatDateFR(u.lastActivityAt) : 'Aucune'}
                        </td>
                        <td className="py-2.5 px-4">
                          {u.status === 'active' ? (
                            <span className="text-emerald-700 font-medium">Actif</span>
                          ) : u.status === 'pending' ? (
                            <span className="text-amber-700 font-medium">En attente</span>
                          ) : (
                            <span className="text-red-700 font-medium">Désactivé</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Alertes administratives */}
          <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900">Points d’attention & Alertes</h2>

            <div className="space-y-3 text-xs">
              {pendingUsers.length > 0 && (
                <button
                  type="button"
                  onClick={() => onNavigate('team_access')}
                  className="w-full text-left p-3 rounded-lg bg-amber-50 border border-amber-200 hover:bg-amber-100 transition-colors flex items-start justify-between gap-2"
                >
                  <div>
                    <p className="font-semibold text-amber-900 flex items-center gap-1.5">
                      <UserCheck className="w-3.5 h-3.5" />
                      {pendingUsers.length} inscription(s) en attente
                    </p>
                    <p className="text-amber-800 mt-0.5">Cliquez pour valider ou refuser l’accès.</p>
                  </div>
                  <ArrowRight className="w-4 h-4 text-amber-700 shrink-0" />
                </button>
              )}

              {overdueTasks.length > 0 && (
                <button
                  type="button"
                  onClick={() => onNavigate('tasks')}
                  className="w-full text-left p-3 rounded-lg bg-red-50 border border-red-200 hover:bg-red-100 transition-colors flex items-start justify-between gap-2"
                >
                  <div>
                    <p className="font-semibold text-red-900 flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      {overdueTasks.length} tâche(s) en retard
                    </p>
                    <p className="text-red-800 mt-0.5">Échéance dépassée nécessitant suivi.</p>
                  </div>
                  <ArrowRight className="w-4 h-4 text-red-700 shrink-0" />
                </button>
              )}

              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
                <p className="font-semibold text-slate-800">
                  Sans activité sur la période ({usersWithoutActivityInPeriod.length})
                </p>
                <p className="text-slate-600">
                  {usersWithoutActivityInPeriod.length === 0
                    ? 'Tous les collaborateurs ont enregistré au moins une activité.'
                    : usersWithoutActivityInPeriod.map((u) => u.displayName).join(', ')}
                </p>
              </div>

              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between">
                <span className="text-slate-700 flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-slate-500" />
                  Activités verrouillées
                </span>
                <span className="font-mono font-semibold text-slate-900 tabular-nums">
                  {activities.filter((a) => a.locked).length}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Vue Collaborateur / Responsable d'équipe (PARTIE 5)
  const myActivities = activities.filter((a) => a.authorId === profile.uid);
  const myPeriodActs = myActivities.filter(
    (a) => a.date >= periodRange.startDate && a.date <= periodRange.endDate
  );

  // Comparaison période précédente (même durée immédiatement avant periodRange.startDate)
  const prevEnd = new Date(periodRange.startDate);
  prevEnd.setDate(prevEnd.getDate() - 1);
  const span = Math.max(
    1,
    Math.round(
      (new Date(periodRange.endDate).getTime() - new Date(periodRange.startDate).getTime()) /
        86400000
    ) + 1
  );
  const prevStart = new Date(prevEnd);
  prevStart.setDate(prevEnd.getDate() - (span - 1));
  const prevStartISO = formatDateISO(prevStart);
  const prevEndISO = formatDateISO(prevEnd);
  const prevCount = myActivities.filter(
    (a) => a.date >= prevStartISO && a.date <= prevEndISO
  ).length;
  const delta = myPeriodActs.length - prevCount;

  const myTasks = tasks.filter((t) => t.assigneeId === profile.uid);
  const myObjectives = objectives.filter(
    (o) =>
      (o.type === 'individual' && o.targetUserId === profile.uid) ||
      (o.type === 'team' && profile.teamIds.includes(o.targetTeamId))
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 bg-white border border-slate-200 rounded-xl p-5">
        <div>
          <h1 className="font-display text-xl font-bold text-slate-900">
            Bonjour {profile.firstName}, voici votre suivi
          </h1>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
            Période en cours : {formatDateFR(periodRange.startDate)} – {formatDateFR(periodRange.endDate)}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('activities')}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          Ajouter une activité
        </button>
      </div>

      {errorMsg && (
        <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-2.5 text-xs text-red-900 flex items-center justify-between">
          <span>{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg('')} className="hover:underline">
            Fermer
          </button>
        </div>
      )}

      {/* Statistiques personnelles */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
          <p className="text-xs text-slate-500">Activités (période)</p>
          <p className="text-2xl font-display font-bold tabular-nums text-slate-900">
            {myPeriodActs.length}
          </p>
          <p className="text-xs text-slate-500 tabular-nums">
            {delta >= 0 ? `+${delta}` : delta} vs période précédente ({prevCount})
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
          <p className="text-xs text-slate-500">Total cumulé</p>
          <p className="text-2xl font-display font-bold tabular-nums text-slate-900">
            {myActivities.length}
          </p>
          <p className="text-xs text-slate-500">Toutes périodes confondues</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
          <p className="text-xs text-slate-500">Tâches en cours</p>
          <p className="text-2xl font-display font-bold tabular-nums text-slate-900">
            {myTasks.filter((t) => t.status !== 'done').length}
          </p>
          <p className="text-xs text-red-600 tabular-nums">
            {myTasks.filter((t) => t.status !== 'done' && t.dueDate && t.dueDate < todayISO).length} en retard
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
          <p className="text-xs text-slate-500">Objectifs suivis</p>
          <p className="text-2xl font-display font-bold tabular-nums text-slate-900">
            {myObjectives.length}
          </p>
          <p className="text-xs text-slate-500">Individuels & équipe</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Activités récentes */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Activités récentes</h2>
            <button
              type="button"
              onClick={() => onNavigate('activities')}
              className="text-xs font-medium text-blue-700 hover:underline"
            >
              Tout voir →
            </button>
          </div>
          {myActivities.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">
              Aucune activité enregistrée pour le moment. Cliquez sur « Ajouter une activité » pour commencer.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {myActivities.slice(0, 5).map((a) => (
                <div key={a.id} className="py-3 flex items-start justify-between gap-4">
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-sm font-medium text-slate-900 truncate">{a.title}</p>
                    <p className="text-xs text-slate-500">
                      <span className="font-mono tabular-nums">{formatDateFR(a.date)}</span>
                      {' · '}
                      <span>{a.categoryName}</span>
                      {' · '}
                      <span>{a.status === 'validated' ? 'Validée' : a.status === 'in_review' ? 'En révision' : 'Enregistrée'}</span>
                    </p>
                  </div>
                  {a.locked && <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-1" />}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Tâches prioritaires */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Mes tâches</h2>
            <button
              type="button"
              onClick={() => onNavigate('tasks')}
              className="text-xs font-medium text-blue-700 hover:underline"
            >
              Gérer →
            </button>
          </div>
          {myTasks.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">Aucune tâche assignée.</p>
          ) : (
            <div className="space-y-2.5">
              {myTasks.slice(0, 5).map((t) => {
                const isOverdue = t.status !== 'done' && t.dueDate && t.dueDate < todayISO;
                return (
                  <div key={t.id} className="p-3 rounded-lg border border-slate-200 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className={`text-xs font-semibold truncate ${t.status === 'done' ? 'line-through text-slate-400' : 'text-slate-900'}`}>
                        {t.title}
                      </p>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Priorité {PRIORITY_LABELS[t.priority]}
                        {t.dueDate ? ` · Échéance ${formatDateFR(t.dueDate)}` : ''}
                        {isOverdue ? ' · En retard' : ''}
                      </p>
                    </div>
                    {t.status !== 'done' ? (
                      <button
                        type="button"
                        onClick={async () => {
                          setErrorMsg('');
                          try {
                            await updateTaskStatus({ task: t, status: 'done' });
                            await onRefresh();
                          } catch (err: unknown) {
                            setErrorMsg(
                              err instanceof Error ? err.message : 'Impossible de terminer cette tâche.'
                            );
                          }
                        }}
                        className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-md"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Terminer
                      </button>
                    ) : (
                      <span className="text-xs text-emerald-700 font-medium shrink-0">Terminée</span>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Objectifs + Classement d'équipe */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900">Mes objectifs</h2>
          {myObjectives.length === 0 ? (
            <p className="text-xs text-slate-500 py-4">Aucun objectif défini sur cette période.</p>
          ) : (
            <div className="space-y-4">
              {myObjectives.map((obj) => {
                const done = calcObjectiveProgress(obj);
                const pct = Math.min(100, Math.round((done / Math.max(1, obj.targetValue)) * 100));
                return (
                  <div key={obj.id} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-900">{obj.title}</span>
                      <span className="font-mono tabular-nums text-slate-600">
                        {done} / {obj.targetValue} ({pct}%)
                      </span>
                    </div>
                    <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div className="h-full bg-blue-600 rounded-full" style={{ width: `${pct}%` }} />
                    </div>
                    <p className="text-[11px] text-slate-400 tabular-nums">
                      Période : {formatDateFR(obj.startDate)} – {formatDateFR(obj.endDate)}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Award className="w-4 h-4 text-blue-600" />
              <h2 className="text-sm font-semibold text-slate-900">Classement de l’équipe</h2>
            </div>
            <span className="text-xs text-slate-500">
              Période : {generalSettings.leaderboardPeriod === 'week' ? 'Semaine en cours' : 'Mois en cours'}
            </span>
          </div>
          <div className="divide-y divide-slate-100">
            {leaderboardRows.slice(0, 6).map((row, idx) => (
              <div key={row.user.uid} className="py-2.5 flex items-center justify-between text-xs">
                <div className="flex items-center gap-3">
                  <span className="w-5 text-center font-mono font-semibold text-slate-500 tabular-nums">
                    #{idx + 1}
                  </span>
                  <span className="font-medium text-slate-900">{row.user.displayName}</span>
                </div>
                <span className="font-mono font-semibold text-slate-800 tabular-nums">
                  {row.score}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
