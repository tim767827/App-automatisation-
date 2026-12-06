import React, { useEffect, useState } from 'react';
import { sendPasswordResetEmail } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import {
  ArrowDown,
  ArrowUp,
  BellRing,
  Download,
  FileText,
  Layers,
  Plus,
  Settings,
  ShieldAlert,
  Sparkles,
  Trash2,
  User,
} from 'lucide-react';
import { ContextualHelp } from '../components/ContextualHelp';
import { DAYS_OF_WEEK_FR, FIELD_TYPE_LABELS, formatDateFR, formatDateISO, getConfiguredWeekRange } from '../lib/defaults';
import { auth, db } from '../lib/firebase';
import {
  deleteCategory,
  deleteFormField,
  purgeExpiredActivities,
  saveAppSetting,
  saveCategory,
  saveFormField,
  sendNotification,
  updateOwnProfile,
} from '../services/firestoreService';
import type {
  Activity,
  ActivityCategory,
  ActivityFormField,
  AuditLog,
  DirectoryProfile,
  ExportSettingsData,
  FormFieldType,
  GeneralSettingsData,
  ProfilePrivate,
  ReminderSettingsData,
} from '../types/capfinances';

interface SettingsAuditPageProps {
  profile: DirectoryProfile;
  directory: DirectoryProfile[];
  categories: ActivityCategory[];
  formFields: ActivityFormField[];
  activities: Activity[];
  auditLogs: AuditLog[];
  generalSettings: GeneralSettingsData;
  reminderSettings: ReminderSettingsData;
  exportSettings: ExportSettingsData;
  onOpenWizard: () => void;
  onRefresh: () => Promise<void>;
}

export const SettingsAuditPage: React.FC<SettingsAuditPageProps> = ({
  profile,
  directory,
  categories,
  formFields,
  activities,
  auditLogs,
  generalSettings,
  reminderSettings,
  exportSettings,
  onOpenWizard,
  onRefresh,
}) => {
  const isAdmin = profile.role === 'super_admin' || profile.role === 'admin';
  const isSuperAdmin = profile.role === 'super_admin';
  const canManageCats = isAdmin || profile.permissions.canManageCategories;
  const canViewAudit = isAdmin || profile.permissions.canViewAudit;

  const [tab, setTab] = useState<'profile' | 'general' | 'forms' | 'reminders' | 'rgpd' | 'audit'>(
    isAdmin ? 'general' : 'profile'
  );
  const [feedback, setFeedback] = useState('');
  const [errorBanner, setErrorBanner] = useState('');

  // Mon profil
  const [firstName, setFirstName] = useState(profile.firstName);
  const [lastName, setLastName] = useState(profile.lastName);
  const [email, setEmail] = useState(auth.currentUser?.email || '');
  const [username, setUsername] = useState('');
  const [phone, setPhone] = useState('');

  useEffect(() => {
    void getDoc(doc(db, 'profilesPrivate', profile.uid))
      .then((snap) => {
        if (snap.exists()) {
          const d = snap.data() as ProfilePrivate;
          setEmail(d.email || '');
          setUsername(d.username || '');
          setPhone(d.phone || '');
        }
      })
      .catch(() => {
        // Garde les champs actuels si la lecture échoue
      });
  }, [profile.uid]);

  // Général & Périodes
  const [genForm, setGenForm] = useState<GeneralSettingsData>({ ...generalSettings });
  const [expForm, setExpForm] = useState<ExportSettingsData>({ ...exportSettings });
  const [remForm, setRemForm] = useState<ReminderSettingsData>({ ...reminderSettings });

  useEffect(() => {
    setGenForm({ ...generalSettings });
  }, [generalSettings]);

  useEffect(() => {
    setExpForm({ ...exportSettings });
  }, [exportSettings]);

  useEffect(() => {
    setRemForm({ ...reminderSettings });
  }, [reminderSettings]);

  // Catégories & Champs
  const [newCatName, setNewCatName] = useState('');
  const [newCatColor, setNewCatColor] = useState('#2563EB');
  const [selectedCatId, setSelectedCatId] = useState(categories[0]?.id || '');

  useEffect(() => {
    if (!selectedCatId && categories[0]?.id) {
      setSelectedCatId(categories[0].id);
    }
  }, [categories, selectedCatId]);
  const [fieldLabel, setFieldLabel] = useState('');
  const [fieldType, setFieldType] = useState<FormFieldType>('short_text');
  const [fieldRequired, setFieldRequired] = useState(false);
  const [fieldOptions, setFieldOptions] = useState('');
  const [fieldPlaceholder, setFieldPlaceholder] = useState('');

  // RGPD purge confirmation
  const [confirmPurge, setConfirmPurge] = useState(false);

  const cutoffDate = (() => {
    const d = new Date();
    d.setDate(d.getDate() - (genForm.retentionDays || 365));
    return formatDateISO(d);
  })();
  const expiredActivities = activities.filter((a) => a.date < cutoffDate);

  const catFields = formFields
    .filter((f) => f.categoryId === selectedCatId)
    .sort((a, b) => a.order - b.order);

  const handleTriggerRemindersNow = async () => {
    setErrorBanner('');
    setFeedback('');
    try {
      const token = await auth.currentUser?.getIdToken();
      const weekRange = getConfiguredWeekRange(genForm.weekStartDay, genForm.weekEndDay);
      const actsInPeriod = activities.filter(
        (a) => a.date >= weekRange.startDate && a.date <= weekRange.endDate
      );
      const activeUsers = directory.filter((u) => u.status === 'active');

      const res = await fetch('/api/reminders/evaluate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token || ''}`,
        },
        body: JSON.stringify({
          reminderSettings: remForm,
          activeUsers,
          activitiesInPeriod: actsInPeriod,
        }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorBanner(payload.error || 'Erreur lors de l’évaluation des rappels.');
        return;
      }

      for (const r of payload.dueRecipients || []) {
        await sendNotification({
          recipientId: r.uid,
          type: 'reminder',
          title: 'Rappel d’activité commerciale',
          message: r.message,
          linkTab: 'activities',
          referenceId: weekRange.startDate,
        });
      }
      setFeedback(
        `${payload.dueCount || 0} rappel(s) interne(s) envoyé(s) aux collaborateurs sans activité sur la période du ${formatDateFR(weekRange.startDate)} au ${formatDateFR(weekRange.endDate)}.`
      );
      await onRefresh();
    } catch (err: unknown) {
      setErrorBanner(err instanceof Error ? err.message : 'Erreur lors du déclenchement des rappels.');
    }
  };

  const handleDownloadArchiveJson = () => {
    const blob = new Blob([JSON.stringify(expiredActivities, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Capfinances_Archive_RGPD_${formatDateISO(new Date())}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Settings className="w-5 h-5 text-blue-600" />
          <div>
            <h1 className="font-display text-xl font-bold text-slate-900">
              Paramètres, Formulaires & Audit
            </h1>
            <p className="text-xs text-slate-500">
              Personnalisez l’application sans modifier une seule ligne de code.
            </p>
          </div>
        </div>
        {isSuperAdmin && (
          <button
            type="button"
            onClick={onOpenWizard}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
          >
            <Sparkles className="w-4 h-4 text-blue-600" />
            Rouvrir l’assistant initial
          </button>
        )}
      </div>

      {errorBanner && (
        <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-2.5 text-xs text-red-900 flex items-center justify-between">
          <span>{errorBanner}</span>
          <button type="button" onClick={() => setErrorBanner('')} className="hover:underline">
            Fermer
          </button>
        </div>
      )}

      {feedback && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs text-emerald-900 flex items-center justify-between">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback('')} className="hover:underline">
            Fermer
          </button>
        </div>
      )}

      {/* Sous-navigation */}
      <div className="flex flex-wrap gap-1 p-1 bg-slate-100 rounded-lg w-fit">
        <button
          type="button"
          onClick={() => setTab('profile')}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md ${
            tab === 'profile' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
          }`}
        >
          <User className="w-3.5 h-3.5" />
          Mon profil
        </button>
        {isAdmin && (
          <button
            type="button"
            onClick={() => setTab('general')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md ${
              tab === 'general' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            <Settings className="w-3.5 h-3.5" />
            Général & Périodes
          </button>
        )}
        {canManageCats && (
          <button
            type="button"
            onClick={() => setTab('forms')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md ${
              tab === 'forms' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            Catégories & Formulaires
          </button>
        )}
        {isAdmin && (
          <button
            type="button"
            onClick={() => setTab('reminders')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md ${
              tab === 'reminders' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            <BellRing className="w-3.5 h-3.5" />
            Rappels automatiques
          </button>
        )}
        {isAdmin && (
          <button
            type="button"
            onClick={() => setTab('rgpd')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md ${
              tab === 'rgpd' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            RGPD & Conservation
          </button>
        )}
        {canViewAudit && (
          <button
            type="button"
            onClick={() => setTab('audit')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md ${
              tab === 'audit' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            Journal d’audit ({auditLogs.length})
          </button>
        )}
      </div>

      {/* Onglet Mon Profil */}
      {tab === 'profile' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 max-w-xl space-y-4">
          <h2 className="text-sm font-semibold text-slate-900">Mes informations personnelles</h2>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setErrorBanner('');
              setFeedback('');
              try {
                await updateOwnProfile({
                  uid: profile.uid,
                  firstName,
                  lastName,
                  email,
                  username,
                  phone,
                });
                setFeedback('Profil mis à jour.');
                await onRefresh();
              } catch (err: unknown) {
                setErrorBanner(
                  err instanceof Error ? err.message : 'Impossible de mettre à jour votre profil.'
                );
              }
            }}
            className="space-y-3"
          >
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Prénom</label>
                <input
                  type="text"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Nom</label>
                <input
                  type="text"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Identifiant</label>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">E-mail</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Téléphone</label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              />
            </div>
            <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={async () => {
                  setErrorBanner('');
                  setFeedback('');
                  if (email) {
                    try {
                      await sendPasswordResetEmail(auth, email);
                      setFeedback('E-mail de changement de mot de passe envoyé.');
                    } catch (err: unknown) {
                      setErrorBanner(
                        err instanceof Error ? err.message : 'Impossible d’envoyer l’e-mail de réinitialisation.'
                      );
                    }
                  }
                }}
                className="text-xs text-blue-700 hover:underline"
              >
                Recevoir un lien de modification de mot de passe
              </button>
              <button
                type="submit"
                className="px-4 py-2 bg-blue-600 text-white text-xs font-medium rounded-lg hover:bg-blue-700"
              >
                Enregistrer mon profil
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Onglet Général & Périodes */}
      {tab === 'general' && isAdmin && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 max-w-2xl space-y-5">
          <div className="space-y-4">
            <div>
              <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700 mb-1">
                Nom de l’organisation
                <ContextualHelp
                  title="Nom de l'organisation"
                  purpose="Identifie votre espace interne Capfinances dans l'interface et les exports."
                  changes="Met à jour le libellé d'en-tête."
                  consequences="Pure personnalisation visuelle sans impact sur les données."
                />
              </label>
              <input
                type="text"
                value={genForm.companyName}
                onChange={(e) => setGenForm({ ...genForm, companyName: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700 mb-1">
                  Premier jour de la semaine
                  <ContextualHelp
                    title="Jours de début et fin de semaine"
                    purpose="Définit la période hebdomadaire utilisée pour les statistiques, les rappels et les exports Excel."
                    changes="Recalcule automatiquement les plages hebdomadaires."
                    consequences="Vous n'êtes pas obligé d'utiliser Lundi–Dimanche (ex. Mercredi–Mardi fonctionne)."
                  />
                </label>
                <select
                  value={genForm.weekStartDay}
                  onChange={(e) => setGenForm({ ...genForm, weekStartDay: Number(e.target.value) })}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                >
                  {DAYS_OF_WEEK_FR.map((d) => (
                    <option key={d.value} value={d.value}>{d.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Dernier jour de la semaine
                </label>
                <select
                  value={genForm.weekEndDay}
                  onChange={(e) => setGenForm({ ...genForm, weekEndDay: Number(e.target.value) })}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                >
                  {DAYS_OF_WEEK_FR.map((d) => (
                    <option key={d.value} value={d.value}>{d.label}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700 mb-1">
                  Indicateur du classement
                  <ContextualHelp
                    title="Indicateur du classement d'équipe"
                    purpose="Détermine la règle de classement affichée à tous les collaborateurs."
                    changes="Modifie le calcul des rangs sur les tableaux de bord."
                    consequences="Le classement reste toujours basé sur les activités réellement enregistrées."
                  />
                </label>
                <select
                  value={genForm.leaderboardMetric}
                  onChange={(e) =>
                    setGenForm({
                      ...genForm,
                      leaderboardMetric: e.target.value as GeneralSettingsData['leaderboardMetric'],
                    })
                  }
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                >
                  <option value="total_activities">Nombre total d’activités</option>
                  <option value="validated_activities">Activités validées</option>
                  <option value="contracts">Nombre de contrats</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Période du classement
                </label>
                <select
                  value={genForm.leaderboardPeriod}
                  onChange={(e) =>
                    setGenForm({
                      ...genForm,
                      leaderboardPeriod: e.target.value as 'week' | 'month',
                    })
                  }
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                >
                  <option value="week">Semaine configurée</option>
                  <option value="month">Mois civil</option>
                </select>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 space-y-3">
              <p className="text-xs font-semibold text-slate-900">Paramètres par défaut de l’export Excel</p>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Format favori</label>
                  <select
                    value={expForm.defaultFormat}
                    onChange={(e) =>
                      setExpForm({ ...expForm, defaultFormat: e.target.value as 'A' | 'B' | 'C' })
                    }
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                  >
                    <option value="A">Format A (Tableau général)</option>
                    <option value="B">Format B (Onglet / collaborateur)</option>
                    <option value="C">Format C (Complet + Stats)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    E-mail destinataire par défaut
                  </label>
                  <input
                    type="email"
                    value={expForm.defaultRecipientEmail}
                    onChange={(e) => setExpForm({ ...expForm, defaultRecipientEmail: e.target.value })}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={async () => {
                setErrorBanner('');
                setFeedback('');
                try {
                  await saveAppSetting({ settingId: 'general', actor: profile, data: genForm });
                  await saveAppSetting({ settingId: 'exports', actor: profile, data: expForm });
                  setFeedback('Paramètres généraux et périodes enregistrés.');
                  await onRefresh();
                } catch (err: unknown) {
                  setErrorBanner(
                    err instanceof Error ? err.message : 'Impossible d’enregistrer les paramètres.'
                  );
                }
              }}
              className="px-4 py-2 bg-blue-600 text-white text-xs font-medium rounded-lg hover:bg-blue-700"
            >
              Enregistrer les paramètres
            </button>
          </div>
        </div>
      )}

      {/* Onglet Catégories & Constructeur de formulaires */}
      {tab === 'forms' && canManageCats && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900">Catégories d’activité</h2>
            <div className="flex gap-2">
              <input
                type="text"
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                placeholder="Nouvelle catégorie (ex. Bilan)"
                className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-lg"
              />
              <input
                type="color"
                value={newCatColor}
                onChange={(e) => setNewCatColor(e.target.value)}
                className="w-9 h-9 p-1 border border-slate-200 rounded-lg cursor-pointer"
              />
              <button
                type="button"
                onClick={async () => {
                  if (!newCatName.trim()) return;
                  setErrorBanner('');
                  try {
                    const newId = await saveCategory({
                      actor: profile,
                      name: newCatName,
                      color: newCatColor,
                      order: categories.length + 1,
                      isActive: true,
                    });
                    setNewCatName('');
                    setSelectedCatId(newId);
                    await onRefresh();
                  } catch (err: unknown) {
                    setErrorBanner(
                      err instanceof Error ? err.message : 'Impossible de créer la catégorie.'
                    );
                  }
                }}
                className="px-3 py-2 bg-slate-900 text-white text-xs font-medium rounded-lg"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>

            <div className="divide-y divide-slate-100">
              {categories.map((cat) => (
                <div
                  key={cat.id}
                  onClick={() => setSelectedCatId(cat.id)}
                  className={`py-2.5 px-3 rounded-lg flex items-center justify-between cursor-pointer ${
                    selectedCatId === cat.id ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <span
                      className="w-3 h-3 rounded-sm shrink-0"
                      style={{ backgroundColor: cat.color }}
                    />
                    <span className="text-xs font-semibold text-slate-900">{cat.name}</span>
                  </div>
                  <button
                    type="button"
                    onClick={async (e) => {
                      e.stopPropagation();
                      setErrorBanner('');
                      try {
                        await deleteCategory({ actor: profile, category: cat });
                        if (selectedCatId === cat.id) {
                          const remaining = categories.find((c) => c.id !== cat.id);
                          setSelectedCatId(remaining?.id || '');
                        }
                        await onRefresh();
                      } catch (err: unknown) {
                        setErrorBanner(
                          err instanceof Error ? err.message : 'Impossible de supprimer la catégorie.'
                        );
                      }
                    }}
                    className="p-1 text-slate-400 hover:text-red-600"
                    title="Supprimer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900">
              Champs du formulaire — {categories.find((c) => c.id === selectedCatId)?.name || 'Sélectionnez une catégorie'}
            </h2>

            <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-3">
              <p className="text-xs font-semibold text-slate-800">Ajouter un champ personnalisé</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  value={fieldLabel}
                  onChange={(e) => setFieldLabel(e.target.value)}
                  placeholder="Libellé du champ (ex. Montant)"
                  className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                />
                <select
                  value={fieldType}
                  onChange={(e) => setFieldType(e.target.value as FormFieldType)}
                  className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                >
                  {Object.entries(FIELD_TYPE_LABELS).map(([k, lbl]) => (
                    <option key={k} value={k}>{lbl}</option>
                  ))}
                </select>
              </div>
              {fieldType === 'select' && (
                <input
                  type="text"
                  value={fieldOptions}
                  onChange={(e) => setFieldOptions(e.target.value)}
                  placeholder="Options séparées par des virgules (ex. Oui, Non, À revoir)"
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                />
              )}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex items-center gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={fieldRequired}
                    onChange={(e) => setFieldRequired(e.target.checked)}
                  />
                  Champ obligatoire
                </label>
                <button
                  type="button"
                  onClick={async () => {
                    if (!selectedCatId || !fieldLabel.trim()) return;
                    setErrorBanner('');
                    try {
                      await saveFormField({
                        actor: profile,
                        categoryId: selectedCatId,
                        label: fieldLabel,
                        type: fieldType,
                        required: fieldRequired,
                        order: catFields.length + 1,
                        options: fieldOptions
                          .split(',')
                          .map((o) => o.trim())
                          .filter(Boolean),
                        placeholder: fieldPlaceholder,
                      });
                      setFieldLabel('');
                      setFieldOptions('');
                      setFieldPlaceholder('');
                      setFieldRequired(false);
                      await onRefresh();
                    } catch (err: unknown) {
                      setErrorBanner(
                        err instanceof Error ? err.message : 'Impossible d’ajouter le champ.'
                      );
                    }
                  }}
                  className="px-4 py-1.5 bg-blue-600 text-white text-xs font-medium rounded-lg hover:bg-blue-700"
                >
                  Ajouter ce champ
                </button>
              </div>
            </div>

            <div className="divide-y divide-slate-100">
              {catFields.length === 0 ? (
                <p className="text-xs text-slate-400 py-4">
                  Aucun champ spécifique : le collaborateur verra uniquement les champs standards (Titre, Date, Notes).
                </p>
              ) : (
                catFields.map((f, idx) => (
                  <div key={f.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                    <div>
                      <p className="font-semibold text-slate-900">
                        {f.label} {f.required ? '(Obligatoire)' : ''}
                      </p>
                      <p className="text-slate-500">{FIELD_TYPE_LABELS[f.type]}</p>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={async () => {
                          setErrorBanner('');
                          try {
                            const prev = catFields[idx - 1];
                            await saveFormField({
                              actor: profile,
                              field: f,
                              categoryId: f.categoryId,
                              label: f.label,
                              type: f.type,
                              required: f.required,
                              order: prev.order,
                              options: f.options,
                              placeholder: f.placeholder,
                            });
                            await saveFormField({
                              actor: profile,
                              field: prev,
                              categoryId: prev.categoryId,
                              label: prev.label,
                              type: prev.type,
                              required: prev.required,
                              order: f.order,
                              options: prev.options,
                              placeholder: prev.placeholder,
                            });
                            await onRefresh();
                          } catch (err: unknown) {
                            setErrorBanner(
                              err instanceof Error ? err.message : 'Impossible de réorganiser les champs.'
                            );
                          }
                        }}
                        className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === catFields.length - 1}
                        onClick={async () => {
                          setErrorBanner('');
                          try {
                            const nxt = catFields[idx + 1];
                            await saveFormField({
                              actor: profile,
                              field: f,
                              categoryId: f.categoryId,
                              label: f.label,
                              type: f.type,
                              required: f.required,
                              order: nxt.order,
                              options: f.options,
                              placeholder: f.placeholder,
                            });
                            await saveFormField({
                              actor: profile,
                              field: nxt,
                              categoryId: nxt.categoryId,
                              label: nxt.label,
                              type: nxt.type,
                              required: nxt.required,
                              order: f.order,
                              options: nxt.options,
                              placeholder: nxt.placeholder,
                            });
                            await onRefresh();
                          } catch (err: unknown) {
                            setErrorBanner(
                              err instanceof Error ? err.message : 'Impossible de réorganiser les champs.'
                            );
                          }
                        }}
                        className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          setErrorBanner('');
                          try {
                            await deleteFormField({ actor: profile, field: f });
                            await onRefresh();
                          } catch (err: unknown) {
                            setErrorBanner(
                              err instanceof Error ? err.message : 'Impossible de supprimer le champ.'
                            );
                          }
                        }}
                        className="p-1 text-slate-400 hover:text-red-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Onglet Rappels automatiques */}
      {tab === 'reminders' && isAdmin && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 max-w-2xl space-y-4">
          <div className="flex items-center justify-between">
            <label className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <input
                type="checkbox"
                checked={remForm.enabled}
                onChange={(e) => setRemForm({ ...remForm, enabled: e.target.checked })}
              />
              Activer les rappels automatiques internes
              <ContextualHelp
                title="Rappels automatiques d'activité"
                purpose="Relance automatiquement dans l'application tout collaborateur qui n'a saisi aucune activité sur la période."
                changes="Envoie une notification interne selon le ton et la signature choisis."
                consequences="Le rappel s'arrête automatiquement dès qu'une activité est enregistrée pendant la période."
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Jour du rappel</label>
              <select
                value={remForm.reminderDay}
                onChange={(e) => setRemForm({ ...remForm, reminderDay: Number(e.target.value) })}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              >
                {DAYS_OF_WEEK_FR.map((d) => (
                  <option key={d.value} value={d.value}>{d.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Heure prévue</label>
              <input
                type="time"
                value={remForm.reminderHour}
                onChange={(e) => setRemForm({ ...remForm, reminderHour: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Fréquence</label>
              <select
                value={remForm.frequency}
                onChange={(e) =>
                  setRemForm({ ...remForm, frequency: e.target.value as ReminderSettingsData['frequency'] })
                }
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              >
                <option value="weekly">Hebdomadaire</option>
                <option value="biweekly">Toutes les 2 semaines</option>
                <option value="daily_weekdays">Jours ouvrés</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Nombre maximal de rappels</label>
              <input
                type="number"
                min={1}
                max={10}
                value={remForm.maxReminders}
                onChange={(e) => setRemForm({ ...remForm, maxReminders: Number(e.target.value) || 1 })}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Ton du message</label>
              <select
                value={remForm.tone}
                onChange={(e) =>
                  setRemForm({ ...remForm, tone: e.target.value as ReminderSettingsData['tone'] })
                }
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              >
                <option value="warm">Chaleureux</option>
                <option value="professional">Professionnel</option>
                <option value="firm">Ferme</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Signature</label>
              <input
                type="text"
                value={remForm.signature}
                onChange={(e) => setRemForm({ ...remForm, signature: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              />
            </div>
          </div>

          <div className="pt-2 flex flex-wrap justify-between gap-3">
            <button
              type="button"
              onClick={handleTriggerRemindersNow}
              className="px-4 py-2 border border-slate-200 text-slate-700 text-xs font-medium rounded-lg hover:bg-slate-50"
            >
              Évaluer et déclencher côté serveur maintenant
            </button>
            <button
              type="button"
              onClick={async () => {
                setErrorBanner('');
                setFeedback('');
                try {
                  await saveAppSetting({ settingId: 'reminders', actor: profile, data: remForm });
                  setFeedback('Paramètres des rappels enregistrés.');
                  await onRefresh();
                } catch (err: unknown) {
                  setErrorBanner(
                    err instanceof Error ? err.message : 'Impossible d’enregistrer les rappels.'
                  );
                }
              }}
              className="px-4 py-2 bg-blue-600 text-white text-xs font-medium rounded-lg hover:bg-blue-700"
            >
              Enregistrer
            </button>
          </div>
        </div>
      )}

      {/* Onglet Conservation RGPD */}
      {tab === 'rgpd' && isAdmin && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 max-w-2xl space-y-4">
          <h2 className="text-sm font-semibold text-slate-900">
            Durée de conservation & Archivage contrôlé (RGPD)
          </h2>
          <p className="text-xs text-slate-600 leading-relaxed">
            Aucune donnée n’est jamais supprimée silencieusement. Vous pouvez archiver puis supprimer de manière contrôlée et traçable les activités antérieures à la durée de conservation.
          </p>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700 mb-1">
                Durée de conservation (jours)
                <ContextualHelp
                  title="Durée de conservation RGPD"
                  purpose="Limite la durée pendant laquelle les anciennes données d'activités restent actives."
                  changes="Identifie les activités antérieures à la date limite."
                  consequences="La purge ne s'exécute que si vous cliquez explicitement sur « Confirmer la suppression »."
                />
              </label>
              <input
                type="number"
                min={30}
                max={3650}
                value={genForm.retentionDays}
                onChange={(e) => setGenForm({ ...genForm, retentionDays: Number(e.target.value) || 365 })}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg font-mono"
              />
            </div>
            <div className="flex items-end pb-2">
              <label className="flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={genForm.archiveBeforeDelete}
                  onChange={(e) => setGenForm({ ...genForm, archiveBeforeDelete: e.target.checked })}
                />
                Télécharger l’archive JSON avant suppression
              </label>
            </div>
          </div>

          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-2">
            <p className="font-semibold text-slate-900">
              Activités antérieures au {formatDateFR(cutoffDate)} : {expiredActivities.length}
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={expiredActivities.length === 0}
                onClick={handleDownloadArchiveJson}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-100 disabled:opacity-40"
              >
                <Download className="w-3.5 h-3.5" />
                Télécharger l’archive ({expiredActivities.length})
              </button>
              {expiredActivities.length > 0 && !confirmPurge && (
                <button
                  type="button"
                  onClick={() => setConfirmPurge(true)}
                  className="px-3 py-1.5 bg-red-600 text-white rounded-lg hover:bg-red-700"
                >
                  Purger les données expirées…
                </button>
              )}
              {confirmPurge && (
                <button
                  type="button"
                  onClick={async () => {
                    setErrorBanner('');
                    setFeedback('');
                    try {
                      if (genForm.archiveBeforeDelete) handleDownloadArchiveJson();
                      const count = await purgeExpiredActivities({
                        actor: profile,
                        activitiesToPurge: expiredActivities,
                        retentionDays: genForm.retentionDays,
                      });
                      setConfirmPurge(false);
                      setFeedback(`${count} activité(s) expirée(s) archivée(s) et supprimée(s) avec traçabilité.`);
                      await onRefresh();
                    } catch (err: unknown) {
                      setErrorBanner(
                        err instanceof Error ? err.message : 'Erreur lors de la purge RGPD.'
                      );
                    }
                  }}
                  className="px-3 py-1.5 bg-red-700 text-white font-semibold rounded-lg"
                >
                  Confirmer la suppression définitive ({expiredActivities.length})
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Onglet Journal d'audit */}
      {tab === 'audit' && canViewAudit && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">
              Journal d’audit administratif (protégé en écriture)
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <th className="py-2.5 px-4">Utilisateur</th>
                  <th className="py-2.5 px-3">Action</th>
                  <th className="py-2.5 px-3">Élément concerné</th>
                  <th className="py-2.5 px-4">Détails</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {auditLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-medium text-slate-900">{log.actorName}</td>
                    <td className="py-2.5 px-3 text-blue-700 font-medium">{log.actionType}</td>
                    <td className="py-2.5 px-3 text-slate-800">{log.targetLabel}</td>
                    <td className="py-2.5 px-4 text-slate-500">{log.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
