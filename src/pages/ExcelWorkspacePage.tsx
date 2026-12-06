import React, { useMemo, useState } from 'react';
import {
  ArrowDownUp,
  Check,
  Download,
  FileSpreadsheet,
  History,
  Mail,
  Search,
  Users,
} from 'lucide-react';
import { auth } from '../lib/firebase';
import { formatDateFR, getConfiguredWeekRange, getMonthRange } from '../lib/defaults';
import { downloadExcelFile } from '../services/excelService';
import { recordExportHistory } from '../services/firestoreService';
import type {
  Activity,
  DirectoryProfile,
  ExportRecord,
  ExportSettingsData,
  GeneralSettingsData,
  Team,
} from '../types/capfinances';

interface ExcelWorkspacePageProps {
  profile: DirectoryProfile;
  directory: DirectoryProfile[];
  teams: Team[];
  activities: Activity[];
  exportsHistory: ExportRecord[];
  generalSettings: GeneralSettingsData;
  exportSettings: ExportSettingsData;
  onRefresh: () => Promise<void>;
}

const STATUS_LABEL: Record<Activity['status'], string> = {
  recorded: 'Enregistrée',
  in_review: 'En révision',
  validated: 'Validée',
};

const PRIORITY_LABEL: Record<Activity['priority'], string> = {
  low: 'Faible',
  normal: 'Normale',
  urgent: 'Urgente',
};

export const ExcelWorkspacePage: React.FC<ExcelWorkspacePageProps> = ({
  profile,
  directory,
  teams,
  activities,
  exportsHistory,
  generalSettings,
  exportSettings,
  onRefresh,
}) => {
  const canExport =
    profile.role === 'super_admin' ||
    profile.role === 'admin' ||
    profile.permissions.canExportExcel;

  const [periodType, setPeriodType] = useState<'week' | 'month' | 'custom'>('week');
  const defaultWeek = getConfiguredWeekRange(
    generalSettings.weekStartDay,
    generalSettings.weekEndDay
  );
  const [customStart, setCustomStart] = useState(defaultWeek.startDate);
  const [customEnd, setCustomEnd] = useState(defaultWeek.endDate);
  const [selectedTeamId, setSelectedTeamId] = useState('all');
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);
  const [format, setFormat] = useState<'A' | 'B' | 'C'>(exportSettings.defaultFormat || 'C');
  const [deliveryMode, setDeliveryMode] = useState<'download' | 'email'>('download');
  const [emailTo, setEmailTo] = useState(exportSettings.defaultRecipientEmail || '');

  // Navigation d'onglets du tableur interactif (imite Excel)
  const [activeSheet, setActiveSheet] = useState<string>('general');
  const [tableSearch, setTableSearch] = useState('');
  const [sortCol, setSortCol] = useState<'date' | 'author' | 'category'>('date');
  const [sortAsc, setSortAsc] = useState(false);
  const [showHistory, setShowHistory] = useState(false);

  const [exporting, setExporting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{ type: 'ok' | 'info' | 'err'; text: string } | null>(null);

  const range = useMemo(() => {
    if (periodType === 'week') {
      return getConfiguredWeekRange(generalSettings.weekStartDay, generalSettings.weekEndDay);
    }
    if (periodType === 'month') {
      return getMonthRange();
    }
    return { startDate: customStart, endDate: customEnd };
  }, [periodType, customStart, customEnd, generalSettings.weekStartDay, generalSettings.weekEndDay]);

  const periodLabel = useMemo(() => {
    if (periodType === 'week') {
      return `Semaine (${formatDateFR(range.startDate)} - ${formatDateFR(range.endDate)})`;
    }
    if (periodType === 'month') {
      return `Mois (${formatDateFR(range.startDate)} - ${formatDateFR(range.endDate)})`;
    }
    return `Du ${formatDateFR(range.startDate)} au ${formatDateFR(range.endDate)}`;
  }, [periodType, range]);

  const activeUsers = useMemo(
    () => directory.filter((u) => u.status === 'active'),
    [directory]
  );

  const scopedActivities = useMemo(() => {
    const q = tableSearch.trim().toLowerCase();
    return activities
      .filter((a) => {
        if (range.startDate && a.date < range.startDate) return false;
        if (range.endDate && a.date > range.endDate) return false;
        if (exportSettings.includeLockedOnly && !a.locked) return false;
        if (selectedTeamId !== 'all' && !a.teamIds.includes(selectedTeamId)) return false;
        if (selectedUserIds.length > 0 && !selectedUserIds.includes(a.authorId)) return false;
        if (q) {
          const hay = `${a.date} ${a.authorName} ${a.categoryName} ${a.title} ${a.description}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        let cmp = 0;
        if (sortCol === 'date') cmp = a.date.localeCompare(b.date);
        else if (sortCol === 'author') cmp = a.authorName.localeCompare(b.authorName);
        else cmp = a.categoryName.localeCompare(b.categoryName);
        return sortAsc ? cmp : -cmp;
      });
  }, [activities, range, exportSettings.includeLockedOnly, selectedTeamId, selectedUserIds, tableSearch, sortCol, sortAsc]);

  const authorGroups = useMemo(() => {
    const map = new Map<string, { uid: string; name: string; items: Activity[] }>();
    scopedActivities.forEach((a) => {
      const existing = map.get(a.authorId);
      if (existing) existing.items.push(a);
      else map.set(a.authorId, { uid: a.authorId, name: a.authorName, items: [a] });
    });
    return Array.from(map.values());
  }, [scopedActivities]);

  const sheetTabs = useMemo(() => {
    const tabs: Array<{ id: string; label: string }> = [];
    if (format === 'A' || format === 'C') {
      tabs.push({ id: 'general', label: 'Tableau général' });
    }
    if (format === 'B' || format === 'C') {
      authorGroups.forEach((g) => {
        tabs.push({ id: `user_${g.uid}`, label: g.name });
      });
    }
    if (format === 'C') {
      tabs.push({ id: 'stats', label: 'Statistiques' });
    }
    return tabs;
  }, [format, authorGroups]);

  const currentSheetId = useMemo(() => {
    if (sheetTabs.some((t) => t.id === activeSheet)) return activeSheet;
    return sheetTabs[0]?.id || 'general';
  }, [sheetTabs, activeSheet]);

  const visibleSheetRows = useMemo(() => {
    if (currentSheetId === 'general') return scopedActivities;
    if (currentSheetId.startsWith('user_')) {
      const uid = currentSheetId.replace('user_', '');
      return scopedActivities.filter((a) => a.authorId === uid);
    }
    return scopedActivities;
  }, [currentSheetId, scopedActivities]);

  const statsBreakdown = useMemo(() => {
    const byCat = new Map<string, number>();
    scopedActivities.forEach((a) => {
      byCat.set(a.categoryName, (byCat.get(a.categoryName) || 0) + 1);
    });
    return {
      total: scopedActivities.length,
      validated: scopedActivities.filter((a) => a.status === 'validated').length,
      urgent: scopedActivities.filter((a) => a.priority === 'urgent').length,
      locked: scopedActivities.filter((a) => a.locked).length,
      byCategory: Array.from(byCat.entries()).sort((a, b) => b[1] - a[1]),
    };
  }, [scopedActivities]);

  const toggleUserSelection = (uid: string) => {
    setSelectedUserIds((prev) =>
      prev.includes(uid) ? prev.filter((x) => x !== uid) : [...prev, uid]
    );
  };

  const handleGenerate = async () => {
    if (!canExport) return;
    setStatusMessage(null);
    setExporting(true);
    try {
      if (deliveryMode === 'email') {
        if (!emailTo.trim() || !emailTo.includes('@')) {
          setStatusMessage({
            type: 'err',
            text: 'Veuillez saisir une adresse e-mail destinataire valide avant l’envoi.',
          });
          setExporting(false);
          return;
        }
        const token = await auth.currentUser?.getIdToken();
        const res = await fetch('/api/exports/send-email', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token || ''}`,
          },
          body: JSON.stringify({
            recipientEmail: emailTo.trim(),
            subject: `Capfinances — Export Excel Format ${format} (${periodLabel})`,
          }),
        });
        const payload = await res.json().catch(() => ({
          error: "Aucune intégration d'envoi e-mail SMTP n'est configurée sur le serveur.",
        }));
        if (!res.ok) {
          // Télécharger le vrai fichier Excel localement pour que l'utilisateur puisse l'envoyer via son client mail
          await downloadExcelFile({
            format,
            periodLabel,
            startDate: range.startDate,
            endDate: range.endDate,
            activities: scopedActivities,
            directory,
            teams,
          });
          setStatusMessage({
            type: 'info',
            text: `${payload.error || 'Envoi SMTP indisponible.'} Le fichier .xlsx vient d’être téléchargé sur votre appareil pour envoi manuel.`,
          });
          return;
        }
      }

      const rowCount = await downloadExcelFile({
        format,
        periodLabel,
        startDate: range.startDate,
        endDate: range.endDate,
        activities: scopedActivities,
        directory,
        teams,
      });

      await recordExportHistory({
        actor: profile,
        format,
        periodLabel,
        startDate: range.startDate,
        endDate: range.endDate,
        rowCount,
        deliveryMode,
      });
      await onRefresh();
      setStatusMessage({
        type: 'ok',
        text: `Fichier Excel (Format ${format}) généré avec succès (${rowCount} ligne(s)).`,
      });
    } catch (err: unknown) {
      setStatusMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erreur lors de la génération Excel.',
      });
    } finally {
      setExporting(false);
    }
  };

  const teamLabel = (teamIds: string[]) =>
    teamIds.length > 0
      ? teamIds.map((id) => teams.find((t) => t.id === id)?.name || id).join(', ')
      : '—';

  return (
    <div className="space-y-4">
      {/* En-tête dédié plein écran */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center shrink-0">
            <FileSpreadsheet className="w-5 h-5" />
          </div>
          <div>
            <h1 className="font-display text-xl font-bold text-slate-900">
              Tableau & Export Excel Capfinances
            </h1>
            <p className="text-xs text-slate-500">
              Visualisez le tableur en plein écran, choisissez votre format (A, B ou C) et téléchargez un véritable classeur .xlsx.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          {canExport && (
            <button
              type="button"
              onClick={() => setShowHistory((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap"
            >
              <History className="w-3.5 h-3.5" />
              Historique ({exportsHistory.length})
            </button>
          )}
          {canExport && (
            <button
              type="button"
              disabled={exporting}
              onClick={handleGenerate}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
            >
              {deliveryMode === 'email' ? (
                <Mail className="w-4 h-4" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              {exporting
                ? 'Génération…'
                : deliveryMode === 'email'
                ? 'Préparer l’envoi e-mail'
                : 'Télécharger le fichier Excel (.xlsx)'}
            </button>
          )}
        </div>
      </div>

      {statusMessage && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs leading-relaxed ${
            statusMessage.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : statusMessage.type === 'info'
              ? 'bg-amber-50 border-amber-200 text-amber-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          {statusMessage.text}
        </div>
      )}

      {/* Barre de configuration simple en 3 blocs */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* Bloc 1 : Période & Équipe / Collaborateurs */}
        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-4 space-y-3">
          <p className="text-xs font-semibold text-slate-900">1. Période & Périmètre</p>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(['week', 'month', 'custom'] as const).map((pt) => (
                <button
                  key={pt}
                  type="button"
                  onClick={() => setPeriodType(pt)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                    periodType === pt ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  {pt === 'week' ? 'Hebdomadaire' : pt === 'month' ? 'Mensuelle' : 'Personnalisée'}
                </button>
              ))}
            </div>

            <select
              value={selectedTeamId}
              onChange={(e) => setSelectedTeamId(e.target.value)}
              className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
            >
              <option value="all">Toutes les équipes</option>
              {teams.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
          </div>

          {periodType === 'custom' && (
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Du</label>
                <input
                  type="date"
                  value={customStart}
                  onChange={(e) => setCustomStart(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Au</label>
                <input
                  type="date"
                  value={customEnd}
                  onChange={(e) => setCustomEnd(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg font-mono"
                />
              </div>
            </div>
          )}

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[11px] font-medium text-slate-600 flex items-center gap-1">
                <Users className="w-3.5 h-3.5" />
                Collaborateurs ({selectedUserIds.length === 0 ? 'Tous' : `${selectedUserIds.length} sélectionné(s)`})
              </span>
              {selectedUserIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedUserIds([])}
                  className="text-[11px] text-blue-700 hover:underline"
                >
                  Tout inclure
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5 max-h-20 overflow-y-auto">
              {activeUsers.map((u) => {
                const selected = selectedUserIds.includes(u.uid);
                return (
                  <button
                    key={u.uid}
                    type="button"
                    onClick={() => toggleUserSelection(u.uid)}
                    className={`px-2.5 py-1 text-[11px] rounded-md border transition-colors ${
                      selected
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {u.displayName}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Bloc 2 : Choix du format Excel A, B ou C */}
        <div className="xl:col-span-4 bg-white border border-slate-200 rounded-xl p-4 space-y-2.5">
          <p className="text-xs font-semibold text-slate-900">2. Format du classeur Excel</p>
          <div className="space-y-2">
            {[
              {
                id: 'A' as const,
                title: 'Format A — Tableau général unique',
                desc: 'Toutes les activités filtrées sur une seule feuille structurée.',
              },
              {
                id: 'B' as const,
                title: 'Format B — Un onglet par collaborateur',
                desc: 'Une feuille dédiée automatiquement créée pour chaque personne.',
              },
              {
                id: 'C' as const,
                title: 'Format C — Complet (Général + Onglets + Statistiques)',
                desc: 'Le classeur complet prêt pour les bilans hebdomadaires ou mensuels.',
              },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFormat(opt.id)}
                className={`w-full text-left p-2.5 rounded-lg border transition-colors flex items-start justify-between gap-2 ${
                  format === opt.id
                    ? 'border-blue-600 bg-blue-50/60'
                    : 'border-slate-200 hover:bg-slate-50'
                }`}
              >
                <div>
                  <p className="text-xs font-semibold text-slate-900">{opt.title}</p>
                  <p className="text-[11px] text-slate-500">{opt.desc}</p>
                </div>
                {format === opt.id && <Check className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />}
              </button>
            ))}
          </div>
        </div>

        {/* Bloc 3 : Récapitulatif & Mode d'envoi */}
        <div className="xl:col-span-3 bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between space-y-3">
          <div className="space-y-2">
            <p className="text-xs font-semibold text-slate-900">3. Récapitulatif avant export</p>
            <div className="text-xs text-slate-600 space-y-1 bg-slate-50 border border-slate-200 rounded-lg p-3">
              <p>
                <span className="text-slate-400">Période :</span>{' '}
                <strong className="text-slate-900">{periodLabel}</strong>
              </p>
              <p>
                <span className="text-slate-400">Format :</span>{' '}
                <strong className="text-slate-900">Format {format}</strong>
              </p>
              <p>
                <span className="text-slate-400">Lignes incluses :</span>{' '}
                <strong className="font-mono tabular-nums text-slate-900">
                  {scopedActivities.length}
                </strong>
              </p>
              <p>
                <span className="text-slate-400">Onglets générés :</span>{' '}
                <strong className="font-mono tabular-nums text-slate-900">
                  {sheetTabs.length}
                </strong>
              </p>
            </div>
          </div>

          {canExport ? (
            <div className="space-y-2">
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setDeliveryMode('download')}
                  className={`flex-1 py-1 text-[11px] font-medium rounded ${
                    deliveryMode === 'download' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  Télécharger (.xlsx)
                </button>
                <button
                  type="button"
                  onClick={() => setDeliveryMode('email')}
                  className={`flex-1 py-1 text-[11px] font-medium rounded ${
                    deliveryMode === 'email' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  Envoyer par e-mail
                </button>
              </div>
              {deliveryMode === 'email' && (
                <input
                  type="email"
                  value={emailTo}
                  onChange={(e) => setEmailTo(e.target.value)}
                  placeholder="destinataire@capfinances.fr"
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
                />
              )}
            </div>
          ) : (
            <p className="text-[11px] text-slate-500">
              Mode lecture : le téléchargement Excel est réservé à Romain et aux comptes autorisés.
            </p>
          )}
        </div>
      </div>

      {/* Historique des exports (toggle) */}
      {showHistory && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
          <h2 className="text-xs font-semibold text-slate-900">Historique récent des exports</h2>
          {exportsHistory.length === 0 ? (
            <p className="text-xs text-slate-500">Aucun export enregistré pour le moment.</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
              {exportsHistory.slice(0, 6).map((ex) => (
                <div key={ex.id} className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs">
                  <p className="font-semibold text-slate-900">
                    Format {ex.format} · {ex.rowCount} ligne(s)
                  </p>
                  <p className="text-slate-500">{ex.periodLabel}</p>
                  <p className="text-[11px] text-slate-400">Par {ex.createdByName}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* FEUILLE EXCEL PLEINE PAGE INTERACTIVE */}
      <div className="bg-white border border-slate-300 rounded-xl overflow-hidden shadow-sm">
        {/* Barre d'outils feuille */}
        <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-slate-600">
            <span className="font-mono bg-white border border-slate-200 px-2 py-0.5 rounded text-slate-800">
              fx
            </span>
            <span className="truncate">
              Feuille active :{' '}
              <strong className="text-slate-900">
                {sheetTabs.find((t) => t.id === currentSheetId)?.label || 'Tableau général'}
              </strong>
            </span>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
              <input
                type="text"
                value={tableSearch}
                onChange={(e) => setTableSearch(e.target.value)}
                placeholder="Filtrer dans les cellules…"
                className="pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white w-56"
              />
            </div>
            <button
              type="button"
              onClick={() => setSortAsc((v) => !v)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
            >
              <ArrowDownUp className="w-3.5 h-3.5" />
              {sortAsc ? 'Croissant' : 'Décroissant'}
            </button>
          </div>
        </div>

        {/* Corps du tableur */}
        {currentSheetId === 'stats' ? (
          <div className="p-6 space-y-6 bg-white min-h-[420px]">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div className="p-4 border border-slate-200 rounded-lg">
                <p className="text-xs text-slate-500">Total activités</p>
                <p className="text-2xl font-mono font-bold text-slate-900 tabular-nums">
                  {statsBreakdown.total}
                </p>
              </div>
              <div className="p-4 border border-slate-200 rounded-lg">
                <p className="text-xs text-slate-500">Validées</p>
                <p className="text-2xl font-mono font-bold text-emerald-700 tabular-nums">
                  {statsBreakdown.validated}
                </p>
              </div>
              <div className="p-4 border border-slate-200 rounded-lg">
                <p className="text-xs text-slate-500">Urgentes</p>
                <p className="text-2xl font-mono font-bold text-red-600 tabular-nums">
                  {statsBreakdown.urgent}
                </p>
              </div>
              <div className="p-4 border border-slate-200 rounded-lg">
                <p className="text-xs text-slate-500">Verrouillées</p>
                <p className="text-2xl font-mono font-bold text-slate-700 tabular-nums">
                  {statsBreakdown.locked}
                </p>
              </div>
            </div>

            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-900 text-white">
                    <th className="py-2.5 px-4 font-semibold">Catégorie</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Volume</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Part (%)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {statsBreakdown.byCategory.map(([cat, count]) => (
                    <tr key={cat} className="hover:bg-slate-50">
                      <td className="py-2 px-4 font-medium text-slate-900">{cat}</td>
                      <td className="py-2 px-4 text-right font-mono tabular-nums">{count}</td>
                      <td className="py-2 px-4 text-right font-mono tabular-nums">
                        {statsBreakdown.total > 0 ? Math.round((count / statsBreakdown.total) * 100) : 0}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <div className="overflow-auto excel-scroll max-h-[58vh] min-h-[380px]">
            <table className="w-full border-collapse text-xs">
              <thead className="sticky top-0 z-10">
                {/* Lettres de colonnes Excel */}
                <tr className="bg-slate-100 text-slate-500 border-b border-slate-300 font-mono text-[11px]">
                  <th className="w-10 py-1 px-2 border-r border-slate-300 text-center bg-slate-200">#</th>
                  <th className="py-1 px-3 border-r border-slate-300 text-center">A</th>
                  <th className="py-1 px-3 border-r border-slate-300 text-center">B</th>
                  <th className="py-1 px-3 border-r border-slate-300 text-center">C</th>
                  <th className="py-1 px-3 border-r border-slate-300 text-center">D</th>
                  <th className="py-1 px-3 border-r border-slate-300 text-center">E</th>
                  <th className="py-1 px-3 border-r border-slate-300 text-center">F</th>
                  <th className="py-1 px-3 border-r border-slate-300 text-center">G</th>
                  <th className="py-1 px-3 border-r border-slate-300 text-center">H</th>
                  <th className="py-1 px-3 text-center">I</th>
                </tr>
                {/* En-têtes métier */}
                <tr className="bg-slate-900 text-white border-b border-slate-700">
                  <th className="py-2.5 px-2 border-r border-slate-700 text-center font-mono">0</th>
                  <th
                    onClick={() => setSortCol('date')}
                    className="py-2.5 px-3 border-r border-slate-700 text-left font-semibold cursor-pointer hover:bg-slate-800 whitespace-nowrap"
                  >
                    Date ↕
                  </th>
                  <th
                    onClick={() => setSortCol('author')}
                    className="py-2.5 px-3 border-r border-slate-700 text-left font-semibold cursor-pointer hover:bg-slate-800 whitespace-nowrap"
                  >
                    Collaborateur ↕
                  </th>
                  <th className="py-2.5 px-3 border-r border-slate-700 text-left font-semibold whitespace-nowrap">
                    Équipe(s)
                  </th>
                  <th
                    onClick={() => setSortCol('category')}
                    className="py-2.5 px-3 border-r border-slate-700 text-left font-semibold cursor-pointer hover:bg-slate-800 whitespace-nowrap"
                  >
                    Catégorie ↕
                  </th>
                  <th className="py-2.5 px-3 border-r border-slate-700 text-left font-semibold whitespace-nowrap">
                    Mode
                  </th>
                  <th className="py-2.5 px-3 border-r border-slate-700 text-left font-semibold whitespace-nowrap">
                    Titre
                  </th>
                  <th className="py-2.5 px-3 border-r border-slate-700 text-left font-semibold whitespace-nowrap">
                    Détails / Formulaire
                  </th>
                  <th className="py-2.5 px-3 border-r border-slate-700 text-left font-semibold whitespace-nowrap">
                    Priorité
                  </th>
                  <th className="py-2.5 px-3 text-left font-semibold whitespace-nowrap">
                    Statut
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {visibleSheetRows.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="py-12 text-center text-slate-500">
                      Aucune activité sur cette sélection. Ajustez la période ou les filtres ci-dessus.
                    </td>
                  </tr>
                ) : (
                  visibleSheetRows.map((act, index) => {
                    const detailsStr = [
                      act.description,
                      ...Object.entries(act.formData || {})
                        .filter(([, v]) => v !== '' && v !== false)
                        .map(([k, v]) => `${k}: ${v === true ? 'Oui' : v}`),
                    ]
                      .filter(Boolean)
                      .join(' · ');

                    return (
                      <tr
                        key={act.id}
                        className={index % 2 === 0 ? 'bg-white hover:bg-blue-50/40' : 'bg-slate-50/60 hover:bg-blue-50/40'}
                      >
                        <td className="py-2 px-2 border-r border-slate-200 text-center font-mono text-slate-400 bg-slate-50 tabular-nums">
                          {index + 1}
                        </td>
                        <td className="py-2 px-3 border-r border-slate-200 font-mono tabular-nums text-slate-800 whitespace-nowrap">
                          {formatDateFR(act.date)}
                        </td>
                        <td className="py-2 px-3 border-r border-slate-200 font-medium text-slate-900 whitespace-nowrap">
                          {act.authorName}
                        </td>
                        <td className="py-2 px-3 border-r border-slate-200 text-slate-600 whitespace-nowrap">
                          {teamLabel(act.teamIds)}
                        </td>
                        <td className="py-2 px-3 border-r border-slate-200 text-slate-800 whitespace-nowrap">
                          {act.categoryName}
                        </td>
                        <td className="py-2 px-3 border-r border-slate-200 text-slate-600 whitespace-nowrap">
                          {act.mode === 'structured' ? 'Structurée' : 'Libre'}
                        </td>
                        <td className="py-2 px-3 border-r border-slate-200 font-medium text-slate-900 max-w-[240px] truncate">
                          {act.title}
                        </td>
                        <td className="py-2 px-3 border-r border-slate-200 text-slate-600 max-w-[320px] truncate">
                          {detailsStr || '—'}
                        </td>
                        <td className="py-2 px-3 border-r border-slate-200 whitespace-nowrap">
                          <span className={act.priority === 'urgent' ? 'text-red-600 font-semibold' : 'text-slate-700'}>
                            {PRIORITY_LABEL[act.priority]}
                          </span>
                        </td>
                        <td className="py-2 px-3 whitespace-nowrap text-slate-700">
                          {STATUS_LABEL[act.status]}
                          {act.locked ? ' (Verrouillée)' : ''}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
              {visibleSheetRows.length > 0 && (
                <tfoot className="bg-slate-100 border-t-2 border-slate-300 font-semibold text-slate-900">
                  <tr>
                    <td className="py-2 px-2 border-r border-slate-300 text-center font-mono">Σ</td>
                    <td colSpan={5} className="py-2 px-3 border-r border-slate-300">
                      TOTAL SÉLECTION
                    </td>
                    <td className="py-2 px-3 border-r border-slate-300 font-mono tabular-nums">
                      {visibleSheetRows.length} activité(s)
                    </td>
                    <td colSpan={2} className="py-2 px-3 border-r border-slate-300 font-mono tabular-nums">
                      {visibleSheetRows.filter((a) => a.priority === 'urgent').length} urgente(s)
                    </td>
                    <td className="py-2 px-3 font-mono tabular-nums">
                      {visibleSheetRows.filter((a) => a.status === 'validated').length} validée(s)
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        )}

        {/* Onglets Excel en bas de page */}
        <div className="px-3 py-2 bg-slate-100 border-t border-slate-300 flex items-center gap-1 overflow-x-auto">
          {sheetTabs.map((tab) => {
            const active = tab.id === currentSheetId;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveSheet(tab.id)}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-md border whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-white text-emerald-800 border-slate-300 shadow-sm font-semibold'
                    : 'bg-slate-200/70 text-slate-600 border-transparent hover:bg-white/60'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
