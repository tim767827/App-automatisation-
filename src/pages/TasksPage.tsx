import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, ClipboardList, Plus, X } from 'lucide-react';
import { PRIORITY_LABELS, formatDateFR, formatDateISO } from '../lib/defaults';
import { saveTask, updateTaskStatus } from '../services/firestoreService';
import type { DirectoryProfile, PriorityLevel, TaskItem, Team } from '../types/capfinances';

interface TasksPageProps {
  profile: DirectoryProfile;
  directory: DirectoryProfile[];
  teams: Team[];
  tasks: TaskItem[];
  onRefresh: () => Promise<void>;
}

export const TasksPage: React.FC<TasksPageProps> = ({
  profile,
  directory,
  teams,
  tasks,
  onRefresh,
}) => {
  const canCreate =
    profile.role === 'super_admin' ||
    profile.role === 'admin' ||
    profile.permissions.canCreateTasks;

  const todayISO = formatDateISO(new Date());
  const [filterStatus, setFilterStatus] = useState<'all' | 'todo' | 'in_progress' | 'done' | 'overdue'>('all');
  const [showModal, setShowModal] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [assigneeId, setAssigneeId] = useState(
    directory.find((u) => u.status === 'active')?.uid || profile.uid
  );
  const [teamId, setTeamId] = useState('');
  const [priority, setPriority] = useState<PriorityLevel>('normal');
  const [dueDate, setDueDate] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const activeUsers = useMemo(
    () => directory.filter((u) => u.status === 'active'),
    [directory]
  );

  useEffect(() => {
    if (activeUsers.length > 0 && !activeUsers.some((u) => u.uid === assigneeId)) {
      setAssigneeId(activeUsers[0].uid);
    }
  }, [activeUsers, assigneeId]);

  const filteredTasks = useMemo(() => {
    return tasks.filter((t) => {
      const isOverdue = t.status !== 'done' && Boolean(t.dueDate && t.dueDate < todayISO);
      if (filterStatus === 'overdue') return isOverdue;
      if (filterStatus !== 'all' && t.status !== filterStatus) return false;
      return true;
    });
  }, [tasks, filterStatus, todayISO]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !assigneeId) return;
    const assignee = activeUsers.find((u) => u.uid === assigneeId);
    setSaving(true);
    setErrorMsg('');
    try {
      await saveTask({
        actor: profile,
        data: {
          title: title.trim(),
          description: description.trim(),
          assigneeId,
          assigneeName: assignee?.displayName || 'Collaborateur',
          teamId,
          priority,
          status: 'todo',
          dueDate,
        },
      });
      setShowModal(false);
      setTitle('');
      setDescription('');
      setDueDate('');
      await onRefresh();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur lors de la création de la tâche.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <ClipboardList className="w-5 h-5 text-blue-600" />
          <div>
            <h1 className="font-display text-xl font-bold text-slate-900">Gestion des tâches</h1>
            <p className="text-xs text-slate-500">
              Suivez les priorités, échéances et validez vos tâches en un clic.
            </p>
          </div>
        </div>
        {canCreate && (
          <button
            type="button"
            onClick={() => setShowModal(true)}
            className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 text-white text-xs font-medium rounded-lg hover:bg-blue-700"
          >
            <Plus className="w-4 h-4" />
            Nouvelle tâche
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

      {/* Filtres */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
        {[
          { id: 'all', label: 'Toutes' },
          { id: 'todo', label: 'À faire' },
          { id: 'in_progress', label: 'En cours' },
          { id: 'overdue', label: 'En retard' },
          { id: 'done', label: 'Terminées' },
        ].map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setFilterStatus(f.id as typeof filterStatus)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
              filterStatus === f.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
        {filteredTasks.length === 0 ? (
          <p className="p-10 text-center text-xs text-slate-500">
            Aucune tâche dans cette catégorie.
          </p>
        ) : (
          filteredTasks.map((t) => {
            const isOverdue = t.status !== 'done' && Boolean(t.dueDate && t.dueDate < todayISO);
            return (
              <div key={t.id} className="p-4 flex flex-wrap items-center justify-between gap-4 hover:bg-slate-50">
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p
                      className={`text-sm font-semibold ${
                        t.status === 'done' ? 'line-through text-slate-400' : 'text-slate-900'
                      }`}
                    >
                      {t.title}
                    </p>
                    {isOverdue && (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-600">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        En retard
                      </span>
                    )}
                  </div>
                  {t.description && <p className="text-xs text-slate-600">{t.description}</p>}
                  <p className="text-xs text-slate-500">
                    Pour : <strong className="text-slate-700">{t.assigneeName}</strong>
                    {' · '}
                    <span className={t.priority === 'urgent' ? 'text-red-600 font-medium' : ''}>
                      Priorité {PRIORITY_LABELS[t.priority]}
                    </span>
                    {t.dueDate && ` · Échéance : ${formatDateFR(t.dueDate)}`}
                    {' · '}
                    <span>Créée par {t.createdByName}</span>
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {t.status !== 'done' && (t.assigneeId === profile.uid || canCreate) ? (
                    <>
                      {t.status === 'todo' && (
                        <button
                          type="button"
                          onClick={async () => {
                            setErrorMsg('');
                            try {
                              await updateTaskStatus({ task: t, status: 'in_progress' });
                              await onRefresh();
                            } catch (err: unknown) {
                              setErrorMsg(
                                err instanceof Error ? err.message : 'Impossible de mettre à jour la tâche.'
                              );
                            }
                          }}
                          className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-white"
                        >
                          Démarrer
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={async () => {
                          setErrorMsg('');
                          try {
                            await updateTaskStatus({ task: t, status: 'done' });
                            await onRefresh();
                          } catch (err: unknown) {
                            setErrorMsg(
                              err instanceof Error ? err.message : 'Impossible de terminer la tâche.'
                            );
                          }
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Marquer terminée
                      </button>
                    </>
                  ) : (
                    <span className="text-xs font-medium text-emerald-700">Terminée</span>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">Créer et attribuer une tâche</h2>
              <button type="button" onClick={() => setShowModal(false)} className="p-1 text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Titre</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ex. Relancer le dossier M. Bernard"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
                <textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Collaborateur</label>
                  <select
                    value={assigneeId}
                    onChange={(e) => setAssigneeId(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                  >
                    {activeUsers.map((u) => (
                      <option key={u.uid} value={u.uid}>{u.displayName}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Équipe (optionnel)</label>
                  <select
                    value={teamId}
                    onChange={(e) => setTeamId(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                  >
                    <option value="">Aucune</option>
                    {teams.map((tm) => (
                      <option key={tm.id} value={tm.id}>{tm.name}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Priorité</label>
                  <select
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as PriorityLevel)}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                  >
                    <option value="low">Faible</option>
                    <option value="normal">Normale</option>
                    <option value="urgent">Urgente</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Date limite (facultative)
                  </label>
                  <input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg font-mono"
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
                  {saving ? 'Création…' : 'Attribuer la tâche'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
