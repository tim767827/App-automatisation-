import React, { useEffect, useState } from 'react';
import { Check, Pencil, Plus, Shield, Trash2, UserCheck, Users, X } from 'lucide-react';
import {
  DEFAULT_ADMIN_PERMISSIONS,
  DEFAULT_COLLABORATOR_PERMISSIONS,
  DEFAULT_MANAGER_PERMISSIONS,
  ROLE_LABELS,
} from '../lib/defaults';
import {
  adminUpdateUserAccount,
  deleteTeam,
  loadPrivateEmailsForAdmin,
  saveTeam,
} from '../services/firestoreService';
import type {
  AccountStatus,
  DirectoryProfile,
  ProfilePrivate,
  Team,
  UserPermissions,
  UserRole,
} from '../types/capfinances';

interface TeamAccessPageProps {
  profile: DirectoryProfile;
  directory: DirectoryProfile[];
  teams: Team[];
  onRefresh: () => Promise<void>;
}

const PERMISSION_LABELS: Array<{ key: keyof UserPermissions; label: string }> = [
  { key: 'canCreateTasks', label: 'Créer et attribuer des tâches' },
  { key: 'canExportExcel', label: 'Générer et exporter les fichiers Excel' },
  { key: 'canManageCategories', label: 'Personnaliser catégories et formulaires' },
  { key: 'canManageUsers', label: 'Gérer les comptes et inscriptions' },
  { key: 'canPublishAnnouncements', label: 'Publier des annonces' },
  { key: 'canViewAllTeams', label: 'Consulter toutes les équipes' },
  { key: 'canViewAudit', label: 'Consulter le journal d’audit' },
  { key: 'canManageHelp', label: 'Gérer le centre d’aide' },
];

export const TeamAccessPage: React.FC<TeamAccessPageProps> = ({
  profile,
  directory,
  teams,
  onRefresh,
}) => {
  const isSuperAdmin = profile.role === 'super_admin';
  const [privateMap, setPrivateMap] = useState<Record<string, ProfilePrivate>>({});
  const [editingUser, setEditingUser] = useState<DirectoryProfile | null>(null);
  const [editRole, setEditRole] = useState<UserRole>('collaborator');
  const [editStatus, setEditStatus] = useState<AccountStatus>('active');
  const [editTeamIds, setEditTeamIds] = useState<string[]>([]);
  const [editPerms, setEditPerms] = useState<UserPermissions>(DEFAULT_COLLABORATOR_PERMISSIONS);
  const [savingUser, setSavingUser] = useState(false);

  // Équipes
  const [showTeamModal, setShowTeamModal] = useState(false);
  const [editingTeam, setEditingTeam] = useState<Team | null>(null);
  const [teamName, setTeamName] = useState('');
  const [teamDesc, setTeamDesc] = useState('');
  const [teamManagers, setTeamManagers] = useState<string[]>([]);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    void loadPrivateEmailsForAdmin()
      .then(setPrivateMap)
      .catch(() => setPrivateMap({}));
  }, [directory.length]);

  const pendingUsers = directory.filter((u) => u.status === 'pending');
  const otherUsers = directory.filter((u) => u.status !== 'pending');

  const openUserModal = (u: DirectoryProfile) => {
    setEditingUser(u);
    setEditRole(u.role);
    setEditStatus(u.status);
    setEditTeamIds([...u.teamIds]);
    setEditPerms({ ...u.permissions });
  };

  const handleRolePreset = (nextRole: UserRole) => {
    setEditRole(nextRole);
    if (nextRole === 'admin' || nextRole === 'super_admin') {
      setEditPerms({ ...DEFAULT_ADMIN_PERMISSIONS });
    } else if (nextRole === 'manager') {
      setEditPerms({ ...DEFAULT_MANAGER_PERMISSIONS });
    } else {
      setEditPerms({ ...DEFAULT_COLLABORATOR_PERMISSIONS });
    }
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    setSavingUser(true);
    setErrorMsg('');
    try {
      await adminUpdateUserAccount({
        actorId: profile.uid,
        actorName: profile.displayName,
        targetUid: editingUser.uid,
        targetDisplayName: editingUser.displayName,
        role: editRole,
        status: editStatus,
        teamIds: editTeamIds,
        permissions: editPerms,
        isActorSuperAdmin: isSuperAdmin,
      });
      setEditingUser(null);
      await onRefresh();
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Impossible de mettre à jour les droits du compte.'
      );
    } finally {
      setSavingUser(false);
    }
  };

  const handleQuickDecision = async (u: DirectoryProfile, decision: 'active' | 'refused') => {
    setErrorMsg('');
    try {
      await adminUpdateUserAccount({
        actorId: profile.uid,
        actorName: profile.displayName,
        targetUid: u.uid,
        targetDisplayName: u.displayName,
        role: u.role,
        status: decision,
        teamIds: u.teamIds,
        permissions: u.permissions,
        isActorSuperAdmin: isSuperAdmin,
      });
      await onRefresh();
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Impossible de traiter cette demande d’accès.'
      );
    }
  };

  const openTeamModal = (t?: Team) => {
    setErrorMsg('');
    setEditingTeam(t || null);
    setTeamName(t?.name || '');
    setTeamDesc(t?.description || '');
    setTeamManagers(t?.managerIds || []);
    setShowTeamModal(true);
  };

  const handleSaveTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!teamName.trim()) return;
    setErrorMsg('');
    try {
      await saveTeam({
        actorId: profile.uid,
        actorName: profile.displayName,
        teamId: editingTeam?.id,
        name: teamName,
        description: teamDesc,
        managerIds: teamManagers,
      });
      setShowTeamModal(false);
      await onRefresh();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur lors de la sauvegarde de l’équipe.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Users className="w-5 h-5 text-blue-600" />
          <div>
            <h1 className="font-display text-xl font-bold text-slate-900">
              Gestion des équipes & accès
            </h1>
            <p className="text-xs text-slate-500">
              Approuvez les inscriptions, affectez les équipes, nommez les responsables et réglez les permissions.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => openTeamModal()}
          className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 text-white text-xs font-medium rounded-lg hover:bg-blue-700"
        >
          <Plus className="w-4 h-4" />
          Nouvelle équipe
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

      {/* Demandes d'inscription en attente */}
      {pendingUsers.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-semibold text-amber-900 flex items-center gap-2">
            <UserCheck className="w-4 h-4" />
            Demandes d’inscription en attente ({pendingUsers.length})
          </h2>
          <div className="space-y-2">
            {pendingUsers.map((u) => {
              const priv = privateMap[u.uid];
              return (
                <div
                  key={u.uid}
                  className="bg-white border border-amber-200 rounded-lg p-3.5 flex flex-wrap items-center justify-between gap-3"
                >
                  <div>
                    <p className="text-sm font-semibold text-slate-900">{u.displayName}</p>
                    <p className="text-xs text-slate-500">
                      {priv ? `${priv.email} · Identifiant : ${priv.username}` : 'Compte en attente'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleQuickDecision(u, 'active')}
                      className="inline-flex items-center gap-1 px-3 py-1.5 bg-emerald-600 text-white text-xs font-medium rounded-lg hover:bg-emerald-700"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Accepter
                    </button>
                    <button
                      type="button"
                      onClick={() => handleQuickDecision(u, 'refused')}
                      className="px-3 py-1.5 bg-white border border-red-200 text-red-700 text-xs font-medium rounded-lg hover:bg-red-50"
                    >
                      Refuser
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Équipes */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <h2 className="text-sm font-semibold text-slate-900">Équipes commerciales ({teams.length})</h2>
        {teams.length === 0 ? (
          <p className="text-xs text-slate-500">Aucune équipe créée pour le moment.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {teams.map((t) => {
              const membersCount = directory.filter((u) => u.teamIds.includes(t.id)).length;
              const managersNames = t.managerIds
                .map((mid) => directory.find((u) => u.uid === mid)?.displayName)
                .filter(Boolean)
                .join(', ');
              return (
                <div key={t.id} className="border border-slate-200 rounded-xl p-4 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-semibold text-slate-900">{t.name}</p>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openTeamModal(t)}
                        className="p-1 text-slate-400 hover:text-blue-700"
                        title="Modifier l'équipe"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          setErrorMsg('');
                          try {
                            await deleteTeam({ actorId: profile.uid, actorName: profile.displayName, team: t });
                            await onRefresh();
                          } catch (err: unknown) {
                            setErrorMsg(
                              err instanceof Error ? err.message : 'Impossible de supprimer cette équipe.'
                            );
                          }
                        }}
                        className="p-1 text-slate-400 hover:text-red-600"
                        title="Supprimer l'équipe"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  {t.description && <p className="text-xs text-slate-500">{t.description}</p>}
                  <p className="text-xs text-slate-600">
                    Responsable(s) : {managersNames || 'Aucun'}
                  </p>
                  <p className="text-xs font-mono text-slate-500 tabular-nums">
                    {membersCount} membre(s) · Salon créé automatiquement
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Comptes utilisateurs */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="text-sm font-semibold text-slate-900">
            Tous les collaborateurs et comptes ({otherUsers.length})
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-medium">
                <th className="py-2.5 px-4">Nom</th>
                <th className="py-2.5 px-3">E-mail / Identifiant</th>
                <th className="py-2.5 px-3">Rôle</th>
                <th className="py-2.5 px-3">Équipe(s)</th>
                <th className="py-2.5 px-3">Statut</th>
                <th className="py-2.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {otherUsers.map((u) => {
                const priv = privateMap[u.uid];
                const isProtectedSuper = u.role === 'super_admin' && !isSuperAdmin;
                return (
                  <tr key={u.uid} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-semibold text-slate-900">{u.displayName}</td>
                    <td className="py-2.5 px-3 text-slate-600">
                      {priv ? `${priv.email} (${priv.username})` : 'Protégé'}
                    </td>
                    <td className="py-2.5 px-3 text-slate-700">{ROLE_LABELS[u.role]}</td>
                    <td className="py-2.5 px-3 text-slate-600">
                      {u.teamIds.length > 0
                        ? u.teamIds.map((id) => teams.find((t) => t.id === id)?.name || id).join(', ')
                        : 'Aucune'}
                    </td>
                    <td className="py-2.5 px-3">
                      {u.status === 'active' ? (
                        <span className="text-emerald-700 font-medium">Actif</span>
                      ) : u.status === 'disabled' ? (
                        <span className="text-red-700 font-medium">Désactivé</span>
                      ) : (
                        <span className="text-slate-500">Refusé</span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      {!isProtectedSuper ? (
                        <button
                          type="button"
                          onClick={() => openUserModal(u)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-200 rounded-lg text-slate-700 hover:bg-white"
                        >
                          <Shield className="w-3.5 h-3.5 text-blue-600" />
                          Gérer droits & équipes
                        </button>
                      ) : (
                        <span className="text-slate-400">Protégé (Romain)</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal gestion utilisateur */}
      {editingUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 overflow-y-auto">
          <div className="w-full max-w-xl bg-white border border-slate-200 rounded-xl p-6 space-y-4 shadow-2xl my-6">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">
                Droits et équipes — {editingUser.displayName}
              </h3>
              <button type="button" onClick={() => setEditingUser(null)} className="p-1 text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveUser} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Rôle</label>
                  <select
                    disabled={editingUser.role === 'super_admin'}
                    value={editRole}
                    onChange={(e) => handleRolePreset(e.target.value as UserRole)}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white disabled:bg-slate-100"
                  >
                    <option value="collaborator">Collaborateur</option>
                    <option value="manager">Responsable d’équipe</option>
                    {isSuperAdmin && <option value="admin">Administrateur désigné</option>}
                    {editingUser.role === 'super_admin' && (
                      <option value="super_admin">Administrateur principal (Romain)</option>
                    )}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Statut du compte</label>
                  <select
                    disabled={editingUser.role === 'super_admin'}
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as AccountStatus)}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white disabled:bg-slate-100"
                  >
                    <option value="active">Actif</option>
                    <option value="disabled">Désactivé</option>
                    <option value="pending">En attente</option>
                    <option value="refused">Refusé</option>
                  </select>
                </div>
              </div>

              <div>
                <p className="text-xs font-medium text-slate-700 mb-1.5">
                  Équipes attribuées (multi-équipes autorisé)
                </p>
                <div className="flex flex-wrap gap-2">
                  {teams.map((t) => {
                    const active = editTeamIds.includes(t.id);
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() =>
                          setEditTeamIds((prev) =>
                            active ? prev.filter((x) => x !== t.id) : [...prev, t.id]
                          )
                        }
                        className={`px-3 py-1 text-xs rounded-lg border ${
                          active ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-200'
                        }`}
                      >
                        {t.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <p className="text-xs font-medium text-slate-700 mb-1.5">Permissions précises</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 bg-slate-50 border border-slate-200 rounded-lg p-3">
                  {PERMISSION_LABELS.map((perm) => (
                    <label key={perm.key} className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editPerms[perm.key]}
                        onChange={(e) =>
                          setEditPerms({ ...editPerms, [perm.key]: e.target.checked })
                        }
                      />
                      <span>{perm.label}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setEditingUser(null)} className="px-4 py-2 text-xs text-slate-600">
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={savingUser}
                  className="px-4 py-2 bg-blue-600 text-white text-xs font-medium rounded-lg hover:bg-blue-700"
                >
                  {savingUser ? 'Enregistrement…' : 'Enregistrer les droits'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal création / édition équipe */}
      {showTeamModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">
                {editingTeam ? 'Modifier l’équipe' : 'Créer une équipe'}
              </h3>
              <button type="button" onClick={() => setShowTeamModal(false)} className="p-1 text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveTeam} className="space-y-3">
              <input
                type="text"
                required
                value={teamName}
                onChange={(e) => setTeamName(e.target.value)}
                placeholder="Nom de l’équipe"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
              <textarea
                rows={2}
                value={teamDesc}
                onChange={(e) => setTeamDesc(e.target.value)}
                placeholder="Description"
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              />
              <div>
                <p className="text-xs font-medium text-slate-700 mb-1">Responsable(s) désigné(s)</p>
                <div className="max-h-36 overflow-y-auto space-y-1 border border-slate-200 rounded-lg p-2">
                  {directory
                    .filter((u) => u.status === 'active')
                    .map((u) => {
                      const active = teamManagers.includes(u.uid);
                      return (
                        <label key={u.uid} className="flex items-center gap-2 text-xs p-1 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={active}
                            onChange={() =>
                              setTeamManagers((prev) =>
                                active ? prev.filter((x) => x !== u.uid) : [...prev, u.uid]
                              )
                            }
                          />
                          <span>{u.displayName}</span>
                        </label>
                      );
                    })}
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowTeamModal(false)} className="px-3 py-1.5 text-xs text-slate-600">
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
