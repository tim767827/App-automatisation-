import React from 'react';
import { ArrowLeft, ArrowRight, BookOpen, Check, X } from 'lucide-react';
import type { AppTab, DirectoryProfile } from '../types/capfinances';

interface OnboardingTourProps {
  profile: DirectoryProfile;
  currentStep: number;
  onChangeStep: (step: number) => void;
  onComplete: () => void;
  onDismissForLater: () => void;
  onNavigate: (tab: AppTab) => void;
}

export const OnboardingTour: React.FC<OnboardingTourProps> = ({
  profile,
  currentStep,
  onChangeStep,
  onComplete,
  onDismissForLater,
  onNavigate,
}) => {
  const isAdmin = profile.role === 'super_admin' || profile.role === 'admin';
  const isManager = profile.role === 'manager';

  const steps = [
    {
      title: `Bienvenue sur Capfinances, ${profile.firstName}`,
      desc: "Ce court guide interactif vous présente l'essentiel de votre espace de travail. Vous pouvez l'arrêter et le reprendre plus tard à tout moment.",
      actionLabel: null,
      tab: 'dashboard' as AppTab,
    },
    {
      title: '1. Votre tableau de bord',
      desc: isAdmin
        ? 'Visualisez d’un coup d’œil toute l’activité de l’entreprise : collaborateurs actifs, alertes, retards, inscriptions en attente et filtres dynamiques.'
        : 'Retrouvez sur une seule page vos statistiques personnelles, vos tâches urgentes, vos objectifs et le classement de l’équipe.',
      actionLabel: 'Voir le tableau de bord',
      tab: 'dashboard' as AppTab,
    },
    {
      title: '2. Le menu latéral adapté à votre rôle',
      desc: 'Chaque section est rangée clairement à gauche : Activités, Tableau Excel dédié, Calendrier, Objectifs, Tâches, Messagerie et Guide d’utilisation.',
      actionLabel: null,
      tab: 'dashboard' as AppTab,
    },
    {
      title: '3. Saisir une activité en 2 modes',
      desc: 'Dans « Activités », utilisez le formulaire structuré (R1, R2, Appel, Contrat…) ou la saisie libre pour noter rapidement un déplacement ou un échange client.',
      actionLabel: 'Ouvrir Activités',
      tab: 'activities' as AppTab,
    },
    {
      title: isAdmin ? '4. Page dédiée Tableau & Export Excel' : '4. Tâches, Objectifs et Calendrier',
      desc: isAdmin
        ? 'Une page entière est dédiée à votre tableau Excel : prévisualisez les données, filtrez par période ou équipe, choisissez le format A, B ou C et téléchargez le vrai fichier .xlsx.'
        : isManager
        ? 'Suivez les résultats de votre équipe, commentez les activités et attribuez des tâches avec échéances.'
        : 'Consultez votre agenda Jour/Semaine/Mois et cochez vos tâches terminées en un clic.',
      actionLabel: isAdmin ? 'Voir la page Excel dédiée' : 'Voir mes Tâches',
      tab: (isAdmin ? 'excel' : 'tasks') as AppTab,
    },
    {
      title: '5. Notifications internes & Messagerie',
      desc: 'La cloche en haut à droite rassemble toutes vos alertes (annonces, tâches, réponses aux commentaires, messages privés et rappels).',
      actionLabel: 'Ouvrir la Messagerie',
      tab: 'messaging' as AppTab,
    },
    {
      title: '6. Centre d’aide complet à votre disposition',
      desc: 'Besoin d’un rappel ? Le « Guide d’utilisation » contient des tutoriels étape par étape adaptés à votre rôle, et des icônes « ? » expliquent chaque paramètre.',
      actionLabel: 'Consulter le Guide',
      tab: 'help' as AppTab,
    },
  ];

  const safeIndex = Math.min(Math.max(currentStep, 0), steps.length - 1);
  const step = steps[safeIndex];

  return (
    <div className="fixed bottom-5 right-5 z-40 w-[calc(100vw-2.5rem)] max-w-md bg-white border border-slate-200 rounded-xl shadow-2xl p-5 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2 text-blue-700">
          <BookOpen className="w-4 h-4 shrink-0" />
          <span className="text-xs font-semibold tabular-nums">
            Visite guidée · Étape {safeIndex + 1} sur {steps.length}
          </span>
        </div>
        <button
          type="button"
          onClick={onDismissForLater}
          className="p-1 text-slate-400 hover:text-slate-700 rounded"
          title="Reprendre plus tard"
          aria-label="Fermer et reprendre plus tard"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
        <div
          className="h-full bg-blue-600 transition-all"
          style={{ width: `${Math.round(((safeIndex + 1) / steps.length) * 100)}%` }}
        />
      </div>

      <div className="space-y-1.5">
        <h3 className="text-sm font-semibold text-slate-900">{step.title}</h3>
        <p className="text-xs text-slate-600 leading-relaxed">{step.desc}</p>
      </div>

      {step.actionLabel && (
        <button
          type="button"
          onClick={() => onNavigate(step.tab)}
          className="text-xs font-medium text-blue-700 hover:underline"
        >
          {step.actionLabel} →
        </button>
      )}

      <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={safeIndex === 0}
            onClick={() => onChangeStep(safeIndex - 1)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Précédent
          </button>
          <button
            type="button"
            onClick={onDismissForLater}
            className="px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:text-slate-800"
          >
            Plus tard
          </button>
        </div>

        {safeIndex < steps.length - 1 ? (
          <button
            type="button"
            onClick={() => onChangeStep(safeIndex + 1)}
            className="inline-flex items-center gap-1 px-3 py-1.5 bg-slate-900 text-white text-xs font-medium rounded-lg hover:bg-slate-800"
          >
            Suivant
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={onComplete}
            className="inline-flex items-center gap-1 px-3 py-1.5 bg-blue-600 text-white text-xs font-medium rounded-lg hover:bg-blue-700"
          >
            <Check className="w-3.5 h-3.5" />
            Terminer
          </button>
        )}
      </div>
    </div>
  );
};
