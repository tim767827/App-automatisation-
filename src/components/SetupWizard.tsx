import React, { useEffect, useState } from 'react';
import { CheckCircle2, ChevronLeft, ChevronRight, Sparkles, X } from 'lucide-react';
import { DAYS_OF_WEEK_FR } from '../lib/defaults';
import { saveAppSetting, saveTeam } from '../services/firestoreService';
import type {
  ActivityCategory,
  DirectoryProfile,
  ExportSettingsData,
  GeneralSettingsData,
  ReminderSettingsData,
  Team,
} from '../types/capfinances';

interface SetupWizardProps {
  actor: DirectoryProfile;
  general: GeneralSettingsData;
  reminders: ReminderSettingsData;
  exportsCfg: ExportSettingsData;
  teams: Team[];
  categories: ActivityCategory[];
  directory: DirectoryProfile[];
  onClose: () => void;
  onRefresh: () => Promise<void>;
}

export const SetupWizard: React.FC<SetupWizardProps> = ({
  actor,
  general,
  reminders,
  exportsCfg,
  teams,
  categories,
  directory,
  onClose,
  onRefresh,
}) => {
  const [step, setStep] = useState(1);
  const [genForm, setGenForm] = useState<GeneralSettingsData>({ ...general });
  const [remForm, setRemForm] = useState<ReminderSettingsData>({ ...reminders });
  const [expForm, setExpForm] = useState<ExportSettingsData>({ ...exportsCfg });
  const [firstTeamName, setFirstTeamName] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    setGenForm({ ...general });
  }, [general]);

  useEffect(() => {
    setRemForm({ ...reminders });
  }, [reminders]);

  useEffect(() => {
    setExpForm({ ...exportsCfg });
  }, [exportsCfg]);

  const totalSteps = 12;

  const stepTitles = [
    '1. Informations générales',
    '2. Équipes',
    '3. Collaborateurs',
    '4. Responsables',
    '5. Administrateurs',
    '6. Catégories d’activités',
    '7. Formulaires',
    '8. Objectifs',
    '9. Périodes de travail',
    '10. Rappels automatiques',
    '11. Paramètres des exports Excel',
    '12. Conservation des données & Récapitulatif',
  ];

  const handleConfirmAll = async () => {
    setSaving(true);
    setErrorMsg('');
    try {
      if (firstTeamName.trim()) {
        await saveTeam({
          actorId: actor.uid,
          actorName: actor.displayName,
          name: firstTeamName.trim(),
          description: 'Équipe créée lors de la configuration initiale.',
          managerIds: [actor.uid],
        });
      }
      await saveAppSetting({
        settingId: 'general',
        actor,
        data: { ...genForm, onboardingWizardCompleted: true },
      });
      await saveAppSetting({
        settingId: 'reminders',
        actor,
        data: remForm,
      });
      await saveAppSetting({
        settingId: 'exports',
        actor,
        data: expForm,
      });
      await onRefresh();
      onClose();
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Erreur lors de la sauvegarde de la configuration.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 overflow-y-auto">
      <div className="w-full max-w-2xl bg-white border border-slate-200 rounded-xl shadow-2xl overflow-hidden my-6">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div className="flex items-center gap-2.5">
            <Sparkles className="w-5 h-5 text-blue-600" />
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Assistant de configuration initiale — Capfinances
              </h2>
              <p className="text-xs text-slate-500">
                Étape {step} sur {totalSteps} · {stepTitles[step - 1]}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
            title="Fermer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="w-full h-1.5 bg-slate-100">
          <div
            className="h-full bg-blue-600 transition-all"
            style={{ width: `${Math.round((step / totalSteps) * 100)}%` }}
          />
        </div>

        <div className="p-6 space-y-4 min-h-[260px]">
          {errorMsg && (
            <div className="rounded-lg bg-red-50 border border-red-200 p-3 text-xs text-red-800">
              {errorMsg}
            </div>
          )}
          {step === 1 && (
            <div className="space-y-3">
              <p className="text-sm text-slate-600">
                Définissez le nom affiché de votre organisation interne et les réglages du classement d’équipe.
              </p>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Nom de l’entreprise</label>
                <input
                  type="text"
                  value={genForm.companyName}
                  onChange={(e) => setGenForm({ ...genForm, companyName: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Critère du classement d’équipe
                </label>
                <select
                  value={genForm.leaderboardMetric}
                  onChange={(e) =>
                    setGenForm({
                      ...genForm,
                      leaderboardMetric: e.target.value as GeneralSettingsData['leaderboardMetric'],
                    })
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                >
                  <option value="total_activities">Nombre total d’activités</option>
                  <option value="validated_activities">Activités validées</option>
                  <option value="contracts">Contrats enregistrés</option>
                </select>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-3">
              <p className="text-sm text-slate-600">
                Vous avez actuellement <strong>{teams.length} équipe(s)</strong> configurée(s). Vous pouvez créer une nouvelle équipe maintenant (son salon de discussion sera créé automatiquement).
              </p>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Créer une équipe (optionnel)
                </label>
                <input
                  type="text"
                  value={firstTeamName}
                  onChange={(e) => setFirstTeamName(e.target.value)}
                  placeholder="Ex. Pôle Gestion Privée Nord"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-2 text-sm text-slate-600">
              <p>
                <strong>{directory.filter((d) => d.status === 'active').length} compte(s) actif(s)</strong> et{' '}
                <strong>{directory.filter((d) => d.status === 'pending').length} demande(s) en attente</strong>.
              </p>
              <p>
                Chaque personne qui s’inscrit via le lien privé est placée en attente jusqu’à votre validation dans l’onglet <strong>Équipe & Accès</strong>.
              </p>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-2 text-sm text-slate-600">
              <p>
                <strong>Responsables d’équipe :</strong> vous pouvez désigner un ou plusieurs responsables par équipe et personnaliser leurs permissions (création de tâches, commentaires, suivi).
              </p>
              <p>Rendez-vous dans <strong>Équipe & Accès</strong> pour affecter les rôles.</p>
            </div>
          )}

          {step === 5 && (
            <div className="space-y-2 text-sm text-slate-600">
              <p>
                <strong>Administrateurs désignés :</strong> seul vous (Romain) pouvez nommer d’autres administrateurs et choisir leurs permissions. Ils ne peuvent jamais modifier ou bloquer votre compte principal.
              </p>
            </div>
          )}

          {step === 6 && (
            <div className="space-y-3 text-sm text-slate-600">
              <p>
                <strong>{categories.length} catégorie(s) d’activité</strong> sont prêtes (R1, R2, Appel, Rendez-vous, Contrat, Relance, Déplacement, Autre activité).
              </p>
              <p>
                Vous pouvez ajouter, renommer ou supprimer n’importe quelle catégorie depuis <strong>Paramètres & Audit</strong> sans aucune modification technique.
              </p>
            </div>
          )}

          {step === 7 && (
            <div className="space-y-2 text-sm text-slate-600">
              <p>
                <strong>Formulaires personnalisables :</strong> chaque catégorie dispose de ses propres champs (texte court, texte long, nombre, date, liste déroulante, case à cocher, pièce jointe) réorganisables à volonté dans <strong>Paramètres & Audit</strong>.
              </p>
            </div>
          )}

          {step === 8 && (
            <div className="space-y-2 text-sm text-slate-600">
              <p>
                <strong>Objectifs individuels et collectifs :</strong> créez des objectifs hebdomadaires, mensuels ou personnalisés depuis l’onglet <strong>Objectifs & Statistiques</strong>. La progression se calcule automatiquement depuis les activités réelles.
              </p>
            </div>
          )}

          {step === 9 && (
            <div className="space-y-4">
              <p className="text-sm text-slate-600">
                Choisissez librement les jours de début et de fin de votre semaine commerciale (sans contrainte Lundi–Dimanche).
              </p>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Début de semaine</label>
                  <select
                    value={genForm.weekStartDay}
                    onChange={(e) => setGenForm({ ...genForm, weekStartDay: Number(e.target.value) })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  >
                    {DAYS_OF_WEEK_FR.map((d) => (
                      <option key={d.value} value={d.value}>{d.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Fin de semaine</label>
                  <select
                    value={genForm.weekEndDay}
                    onChange={(e) => setGenForm({ ...genForm, weekEndDay: Number(e.target.value) })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  >
                    {DAYS_OF_WEEK_FR.map((d) => (
                      <option key={d.value} value={d.value}>{d.label}</option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          )}

          {step === 10 && (
            <div className="space-y-3">
              <p className="text-sm text-slate-600">
                Configurez les rappels automatiques internes pour les collaborateurs sans activité sur la période :
              </p>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Jour du rappel</label>
                  <select
                    value={remForm.reminderDay}
                    onChange={(e) => setRemForm({ ...remForm, reminderDay: Number(e.target.value) })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  >
                    {DAYS_OF_WEEK_FR.map((d) => (
                      <option key={d.value} value={d.value}>{d.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Heure</label>
                  <input
                    type="time"
                    value={remForm.reminderHour}
                    onChange={(e) => setRemForm({ ...remForm, reminderHour: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Fréquence</label>
                  <select
                    value={remForm.frequency}
                    onChange={(e) =>
                      setRemForm({ ...remForm, frequency: e.target.value as ReminderSettingsData['frequency'] })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  >
                    <option value="weekly">Hebdomadaire</option>
                    <option value="biweekly">Toutes les 2 semaines</option>
                    <option value="daily_weekdays">Jours ouvrés</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Ton du message</label>
                  <select
                    value={remForm.tone}
                    onChange={(e) =>
                      setRemForm({ ...remForm, tone: e.target.value as ReminderSettingsData['tone'] })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  >
                    <option value="warm">Chaleureux</option>
                    <option value="professional">Professionnel</option>
                    <option value="firm">Ferme</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Signature</label>
                <input
                  type="text"
                  value={remForm.signature}
                  onChange={(e) => setRemForm({ ...remForm, signature: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
            </div>
          )}

          {step === 11 && (
            <div className="space-y-3">
              <p className="text-sm text-slate-600">
                Choisissez le format Excel par défaut sur la page dédiée <strong>Tableau & Export Excel</strong> :
              </p>
              <select
                value={expForm.defaultFormat}
                onChange={(e) =>
                  setExpForm({ ...expForm, defaultFormat: e.target.value as 'A' | 'B' | 'C' })
                }
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              >
                <option value="A">Format A — Un seul grand tableau général</option>
                <option value="B">Format B — Un onglet par collaborateur</option>
                <option value="C">Format C — Général + Collaborateurs + Statistiques</option>
              </select>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Adresse e-mail destinataire par défaut (optionnel)
                </label>
                <input
                  type="email"
                  value={expForm.defaultRecipientEmail}
                  onChange={(e) => setExpForm({ ...expForm, defaultRecipientEmail: e.target.value })}
                  placeholder="direction@capfinances.fr"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
            </div>
          )}

          {step === 12 && (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Durée de conservation des données (en jours)
                </label>
                <input
                  type="number"
                  min={30}
                  max={3650}
                  value={genForm.retentionDays}
                  onChange={(e) => setGenForm({ ...genForm, retentionDays: Number(e.target.value) || 365 })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
                />
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-1.5 text-xs text-slate-700">
                <p className="font-semibold text-slate-900">Récapitulatif avant confirmation :</p>
                <p>• Entreprise : {genForm.companyName}</p>
                <p>
                  • Semaine : du {DAYS_OF_WEEK_FR.find((d) => d.value === genForm.weekStartDay)?.label} au{' '}
                  {DAYS_OF_WEEK_FR.find((d) => d.value === genForm.weekEndDay)?.label}
                </p>
                <p>
                  • Rappel : {DAYS_OF_WEEK_FR.find((d) => d.value === remForm.reminderDay)?.label} à {remForm.reminderHour} ({remForm.signature})
                </p>
                <p>• Format Excel par défaut : Format {expForm.defaultFormat}</p>
                <p>• Conservation : {genForm.retentionDays} jours (jamais de suppression silencieuse)</p>
              </div>
            </div>
          )}
        </div>

        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-between">
          <button
            type="button"
            disabled={step === 1}
            onClick={() => setStep((s) => Math.max(1, s - 1))}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40"
          >
            <ChevronLeft className="w-4 h-4" />
            Précédent
          </button>

          {step < totalSteps ? (
            <button
              type="button"
              onClick={() => setStep((s) => Math.min(totalSteps, s + 1))}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800"
            >
              Suivant
              <ChevronRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              disabled={saving}
              onClick={handleConfirmAll}
              className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50"
            >
              <CheckCircle2 className="w-4 h-4" />
              {saving ? 'Enregistrement…' : 'Confirmer et enregistrer'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
