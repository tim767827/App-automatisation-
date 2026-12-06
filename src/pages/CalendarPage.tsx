import React, { useMemo, useState } from 'react';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, Lock, X } from 'lucide-react';
import { PRIORITY_LABELS, formatDateFR, formatDateISO } from '../lib/defaults';
import type {
  Activity,
  ActivityCategory,
  DirectoryProfile,
  Team,
} from '../types/capfinances';

interface CalendarPageProps {
  directory: DirectoryProfile[];
  teams: Team[];
  categories: ActivityCategory[];
  activities: Activity[];
}

const WEEKDAYS_FR = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];

export const CalendarPage: React.FC<CalendarPageProps> = ({
  directory,
  teams,
  categories,
  activities,
}) => {
  const [viewMode, setViewMode] = useState<'day' | 'week' | 'month'>('month');
  const [cursorDate, setCursorDate] = useState(() => new Date());
  const [filterAuthor, setFilterAuthor] = useState('all');
  const [filterTeam, setFilterTeam] = useState('all');
  const [filterCat, setFilterCat] = useState('all');
  const [selectedActivity, setSelectedActivity] = useState<Activity | null>(null);

  const filteredActivities = useMemo(() => {
    return activities.filter((a) => {
      if (filterAuthor !== 'all' && a.authorId !== filterAuthor) return false;
      if (filterTeam !== 'all' && !a.teamIds.includes(filterTeam)) return false;
      if (filterCat !== 'all' && a.categoryId !== filterCat) return false;
      return true;
    });
  }, [activities, filterAuthor, filterTeam, filterCat]);

  const catColor = (catId: string) =>
    categories.find((c) => c.id === catId)?.color || '#2563EB';

  const shiftPeriod = (dir: -1 | 1) => {
    const next = new Date(cursorDate);
    if (viewMode === 'day') next.setDate(next.getDate() + dir);
    else if (viewMode === 'week') next.setDate(next.getDate() + dir * 7);
    else next.setMonth(next.getMonth() + dir);
    setCursorDate(next);
  };

  // Calcul des jours de la vue mois (grille lundi -> dimanche)
  const monthGridDays = useMemo(() => {
    const year = cursorDate.getFullYear();
    const month = cursorDate.getMonth();
    const firstOfMonth = new Date(year, month, 1);
    const offset = (firstOfMonth.getDay() + 6) % 7; // 0 = Lundi
    const start = new Date(year, month, 1 - offset);
    const days: Date[] = [];
    for (let i = 0; i < 42; i++) {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      days.push(d);
    }
    return days;
  }, [cursorDate]);

  // Calcul des 7 jours de la vue semaine
  const weekDays = useMemo(() => {
    const offset = (cursorDate.getDay() + 6) % 7;
    const monday = new Date(cursorDate);
    monday.setDate(cursorDate.getDate() - offset);
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(monday);
      d.setDate(monday.getDate() + i);
      return d;
    });
  }, [cursorDate]);

  const cursorISO = formatDateISO(cursorDate);
  const periodTitle = useMemo(() => {
    if (viewMode === 'day') {
      return cursorDate.toLocaleDateString('fr-FR', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      });
    }
    if (viewMode === 'week') {
      return `Semaine du ${formatDateFR(formatDateISO(weekDays[0]))} au ${formatDateFR(
        formatDateISO(weekDays[6])
      )}`;
    }
    return cursorDate.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  }, [viewMode, cursorDate, weekDays]);

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <CalendarIcon className="w-5 h-5 text-blue-600" />
          <div>
            <h1 className="font-display text-xl font-bold text-slate-900">Calendrier commercial</h1>
            <p className="text-xs text-slate-500 capitalize">{periodTitle}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(['day', 'week', 'month'] as const).map((vm) => (
              <button
                key={vm}
                type="button"
                onClick={() => setViewMode(vm)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                  viewMode === vm ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                {vm === 'day' ? 'Jour' : vm === 'week' ? 'Semaine' : 'Mois'}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => shiftPeriod(-1)}
              className="p-2 border border-slate-200 rounded-lg bg-white hover:bg-slate-50"
              aria-label="Période précédente"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setCursorDate(new Date())}
              className="px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-lg bg-white hover:bg-slate-50"
            >
              Aujourd’hui
            </button>
            <button
              type="button"
              onClick={() => shiftPeriod(1)}
              className="p-2 border border-slate-200 rounded-lg bg-white hover:bg-slate-50"
              aria-label="Période suivante"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Filtres */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center gap-3">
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
      </div>

      {/* Vue Mois */}
      {viewMode === 'month' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
            {WEEKDAYS_FR.map((d) => (
              <div key={d} className="py-2.5 px-3 border-r last:border-r-0 border-slate-200">
                {d}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 divide-x divide-y divide-slate-200">
            {monthGridDays.map((day) => {
              const iso = formatDateISO(day);
              const isCurrentMonth = day.getMonth() === cursorDate.getMonth();
              const isToday = iso === formatDateISO(new Date());
              const dayActs = filteredActivities.filter((a) => a.date === iso);
              return (
                <div
                  key={iso}
                  className={`min-h-[108px] p-2 space-y-1 ${
                    isCurrentMonth ? 'bg-white' : 'bg-slate-50/70 text-slate-400'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`text-xs font-mono tabular-nums px-1.5 py-0.5 rounded ${
                        isToday ? 'bg-blue-600 text-white font-semibold' : ''
                      }`}
                    >
                      {day.getDate()}
                    </span>
                    {dayActs.length > 0 && (
                      <span className="text-[10px] font-mono text-slate-400 tabular-nums">
                        {dayActs.length}
                      </span>
                    )}
                  </div>
                  <div className="space-y-1">
                    {dayActs.slice(0, 3).map((act) => (
                      <button
                        key={act.id}
                        type="button"
                        onClick={() => setSelectedActivity(act)}
                        className="w-full text-left px-1.5 py-1 rounded text-[11px] truncate text-white font-medium hover:opacity-90"
                        style={{ backgroundColor: catColor(act.categoryId) }}
                      >
                        {act.categoryName} · {act.title}
                      </button>
                    ))}
                    {dayActs.length > 3 && (
                      <p className="text-[10px] text-slate-500 pl-1">
                        +{dayActs.length - 3} autre(s)
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Vue Semaine */}
      {viewMode === 'week' && (
        <div className="grid grid-cols-1 md:grid-cols-7 gap-3">
          {weekDays.map((day) => {
            const iso = formatDateISO(day);
            const dayActs = filteredActivities.filter((a) => a.date === iso);
            return (
              <div key={iso} className="bg-white border border-slate-200 rounded-xl p-3 space-y-2.5 min-h-[260px]">
                <div className="pb-2 border-b border-slate-100">
                  <p className="text-xs font-semibold text-slate-900 capitalize">
                    {day.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })}
                  </p>
                </div>
                {dayActs.length === 0 ? (
                  <p className="text-[11px] text-slate-400">Aucune activité</p>
                ) : (
                  <div className="space-y-1.5">
                    {dayActs.map((act) => (
                      <button
                        key={act.id}
                        type="button"
                        onClick={() => setSelectedActivity(act)}
                        className="w-full text-left p-2 rounded-lg border border-slate-200 hover:bg-slate-50 space-y-0.5"
                      >
                        <p className="text-[11px] font-semibold" style={{ color: catColor(act.categoryId) }}>
                          {act.categoryName}
                        </p>
                        <p className="text-xs font-medium text-slate-900 line-clamp-2">{act.title}</p>
                        <p className="text-[10px] text-slate-500">{act.authorName}</p>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Vue Jour */}
      {viewMode === 'day' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          {filteredActivities.filter((a) => a.date === cursorISO).length === 0 ? (
            <p className="text-sm text-slate-500 py-8 text-center">
              Aucune activité enregistrée le {formatDateFR(cursorISO)}.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {filteredActivities
                .filter((a) => a.date === cursorISO)
                .map((act) => (
                  <button
                    key={act.id}
                    type="button"
                    onClick={() => setSelectedActivity(act)}
                    className="w-full text-left py-3 px-2 hover:bg-slate-50 rounded-lg flex items-center justify-between gap-4"
                  >
                    <div>
                      <p className="text-sm font-semibold text-slate-900">{act.title}</p>
                      <p className="text-xs text-slate-500">
                        {act.authorName} · {act.categoryName} · Priorité {PRIORITY_LABELS[act.priority]}
                      </p>
                    </div>
                    {act.locked && <Lock className="w-4 h-4 text-slate-400 shrink-0" />}
                  </button>
                ))}
            </div>
          )}
        </div>
      )}

      {/* Détail d'activité cliquée */}
      {selectedActivity && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
          onClick={() => setSelectedActivity(null)}
        >
          <div
            className="w-full max-w-lg bg-white border border-slate-200 rounded-xl p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold" style={{ color: catColor(selectedActivity.categoryId) }}>
                  {selectedActivity.categoryName} · {formatDateFR(selectedActivity.date)}
                </p>
                <h2 className="text-base font-semibold text-slate-900 mt-0.5">
                  {selectedActivity.title}
                </h2>
                <p className="text-xs text-slate-500">Par {selectedActivity.authorName}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedActivity(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {selectedActivity.description && (
              <p className="text-sm text-slate-700 whitespace-pre-wrap">
                {selectedActivity.description}
              </p>
            )}
            {Object.keys(selectedActivity.formData || {}).length > 0 && (
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1.5 text-xs">
                {Object.entries(selectedActivity.formData).map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-3">
                    <span className="text-slate-500">{k}</span>
                    <span className="font-medium text-slate-900">
                      {v === true ? 'Oui' : v === false ? 'Non' : String(v)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
