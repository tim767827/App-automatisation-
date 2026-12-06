import type {
  ExportSettingsData,
  FormFieldType,
  GeneralSettingsData,
  PriorityLevel,
  ReminderSettingsData,
  UserPermissions,
  UserRole,
} from '../types/capfinances';

export const BOOTSTRAP_SUPER_ADMIN_EMAIL = 'Timeo.corbard@gmail.com';

export const DEFAULT_COLLABORATOR_PERMISSIONS: UserPermissions = {
  canCreateTasks: false,
  canExportExcel: false,
  canManageCategories: false,
  canManageUsers: false,
  canPublishAnnouncements: false,
  canViewAllTeams: false,
  canViewAudit: false,
  canManageHelp: false,
};

export const DEFAULT_MANAGER_PERMISSIONS: UserPermissions = {
  canCreateTasks: true,
  canExportExcel: false,
  canManageCategories: false,
  canManageUsers: false,
  canPublishAnnouncements: false,
  canViewAllTeams: false,
  canViewAudit: false,
  canManageHelp: false,
};

export const DEFAULT_ADMIN_PERMISSIONS: UserPermissions = {
  canCreateTasks: true,
  canExportExcel: true,
  canManageCategories: true,
  canManageUsers: true,
  canPublishAnnouncements: true,
  canViewAllTeams: true,
  canViewAudit: true,
  canManageHelp: true,
};

export const DEFAULT_GENERAL_SETTINGS: GeneralSettingsData = {
  companyName: 'Capfinances',
  onboardingWizardCompleted: false,
  weekStartDay: 1, // Lundi
  weekEndDay: 5, // Vendredi (modifiable librement par Romain)
  retentionDays: 365,
  archiveBeforeDelete: true,
  leaderboardMetric: 'total_activities',
  leaderboardPeriod: 'month',
};

export const DEFAULT_REMINDER_SETTINGS: ReminderSettingsData = {
  enabled: true,
  reminderDay: 5, // Vendredi
  reminderHour: '16:00',
  frequency: 'weekly',
  maxReminders: 2,
  tone: 'warm',
  signature: 'De la part de Romain',
  lastRunDate: '',
};

export const DEFAULT_EXPORT_SETTINGS: ExportSettingsData = {
  defaultFormat: 'C',
  includeLockedOnly: false,
  emailIntegrationEnabled: false,
  defaultRecipientEmail: '',
};

export const DAYS_OF_WEEK_FR = [
  { value: 0, label: 'Dimanche', short: 'Dim' },
  { value: 1, label: 'Lundi', short: 'Lun' },
  { value: 2, label: 'Mardi', short: 'Mar' },
  { value: 3, label: 'Mercredi', short: 'Mer' },
  { value: 4, label: 'Jeudi', short: 'Jeu' },
  { value: 5, label: 'Vendredi', short: 'Ven' },
  { value: 6, label: 'Samedi', short: 'Sam' },
];

export const ROLE_LABELS: Record<UserRole, string> = {
  super_admin: 'Administrateur principal (Romain)',
  admin: 'Administrateur désigné',
  manager: "Responsable d'équipe",
  collaborator: 'Collaborateur',
};

export const PRIORITY_LABELS: Record<PriorityLevel, string> = {
  low: 'Faible',
  normal: 'Normale',
  urgent: 'Urgente',
};

export const FIELD_TYPE_LABELS: Record<FormFieldType, string> = {
  short_text: 'Texte court',
  long_text: 'Texte long',
  number: 'Nombre',
  date: 'Date',
  select: 'Liste déroulante',
  checkbox: 'Case à cocher',
  attachment: 'Pièce jointe',
};

export const DEFAULT_CATEGORIES_SEED = [
  { id: 'cat_r1', name: 'R1', color: '#2563EB', order: 1 },
  { id: 'cat_r2', name: 'R2', color: '#0284C7', order: 2 },
  { id: 'cat_appel', name: 'Appel', color: '#16A34A', order: 3 },
  { id: 'cat_rdv', name: 'Rendez-vous', color: '#7C3AED', order: 4 },
  { id: 'cat_contrat', name: 'Contrat', color: '#0F766E', order: 5 },
  { id: 'cat_relance', name: 'Relance', color: '#D97706', order: 6 },
  { id: 'cat_deplacement', name: 'Déplacement', color: '#4F46E5', order: 7 },
  { id: 'cat_autre', name: 'Autre activité', color: '#475569', order: 8 },
];

export const DEFAULT_FORM_FIELDS_SEED: Array<{
  id: string;
  categoryId: string;
  label: string;
  type: FormFieldType;
  required: boolean;
  order: number;
  options: string[];
  placeholder: string;
}> = [
  {
    id: 'fld_r1_client',
    categoryId: 'cat_r1',
    label: 'Nom du prospect / client',
    type: 'short_text',
    required: true,
    order: 1,
    options: [],
    placeholder: 'Ex. Mme Dupont',
  },
  {
    id: 'fld_r1_canal',
    categoryId: 'cat_r1',
    label: 'Format du rendez-vous',
    type: 'select',
    required: true,
    order: 2,
    options: ['Présentiel', 'Visioconférence', 'Téléphone'],
    placeholder: '',
  },
  {
    id: 'fld_r1_suite',
    categoryId: 'cat_r1',
    label: 'Suite à donner',
    type: 'long_text',
    required: false,
    order: 3,
    options: [],
    placeholder: 'Prochaines étapes convenues...',
  },
  {
    id: 'fld_contrat_client',
    categoryId: 'cat_contrat',
    label: 'Nom du souscripteur',
    type: 'short_text',
    required: true,
    order: 1,
    options: [],
    placeholder: 'Ex. M. Martin',
  },
  {
    id: 'fld_contrat_montant',
    categoryId: 'cat_contrat',
    label: 'Montant estimé (€)',
    type: 'number',
    required: false,
    order: 2,
    options: [],
    placeholder: '0',
  },
  {
    id: 'fld_contrat_signe',
    categoryId: 'cat_contrat',
    label: 'Dossier complet vérifié',
    type: 'checkbox',
    required: false,
    order: 3,
    options: [],
    placeholder: '',
  },
  {
    id: 'fld_appel_contact',
    categoryId: 'cat_appel',
    label: 'Personne contactée',
    type: 'short_text',
    required: true,
    order: 1,
    options: [],
    placeholder: 'Nom ou société',
  },
  {
    id: 'fld_appel_resultat',
    categoryId: 'cat_appel',
    label: "Issue de l'appel",
    type: 'select',
    required: true,
    order: 2,
    options: ['Rendez-vous fixé', 'À rappeler', 'Message vocal', 'Sans suite'],
    placeholder: '',
  },
];

export const HELP_CATEGORIES_SEED = [
  { id: 'help_cat_start', title: 'Premiers pas & Compte', description: 'Connexion, profil, sécurité et prise en main.', order: 1 },
  { id: 'help_cat_activities', title: 'Activités & Calendrier', description: 'Saisir une activité, joindre des fichiers et lire le calendrier.', order: 2 },
  { id: 'help_cat_tasks_stats', title: 'Tâches, Objectifs & Classement', description: 'Suivre ses priorités, échéances et résultats.', order: 3 },
  { id: 'help_cat_collab', title: 'Équipe, Messagerie & Annonces', description: 'Échanger dans les salons et consulter les annonces.', order: 4 },
  { id: 'help_cat_admin', title: 'Administration & Exports Excel', description: 'Validation des comptes, formulaires, rappels, audit et tableaux Excel.', order: 5 },
];

export const HELP_ARTICLES_SEED: Array<{
  id: string;
  categoryId: string;
  title: string;
  summary: string;
  steps: string[];
  tips: string;
  warnings: string;
  targetRoles: UserRole[];
  order: number;
}> = [
  {
    id: 'art_collab_login',
    categoryId: 'help_cat_start',
    title: 'Se connecter et gérer son profil',
    summary: 'Comment accéder à Capfinances, modifier son nom affiché et vérifier son statut.',
    steps: [
      'Ouvrez le lien privé Capfinances depuis votre ordinateur ou smartphone.',
      'Cliquez sur « Se connecter avec Google » ou utilisez vos identifiants approuvés.',
      'Si votre compte vient d’être créé, attendez que Romain ou un administrateur approuve votre accès.',
      'Une fois connecté, cliquez sur votre nom en haut à droite ou dans Paramètres du profil pour ajuster vos informations.',
    ],
    tips: 'Vous pouvez installer Capfinances sur votre écran d’accueil grâce au bouton « Installer l’application ».',
    warnings: 'Ne partagez jamais le lien privé ou vos identifiants à une personne extérieure à Capfinances.',
    targetRoles: ['collaborator', 'manager', 'admin', 'super_admin'],
    order: 1,
  },
  {
    id: 'art_collab_activity',
    categoryId: 'help_cat_activities',
    title: 'Enregistrer une activité commerciale (Structurée ou Libre)',
    summary: 'Déclarer un R1, R2, Appel, Contrat ou rédiger une note libre en moins de 30 secondes.',
    steps: [
      'Dans le menu de gauche, cliquez sur « Activités » puis sur « Nouvelle activité ».',
      'Choisissez entre « Formulaire structuré » (recommandé par catégorie) ou « Saisie libre » (texte direct).',
      'Sélectionnez la date, la catégorie, la priorité et remplissez les champs demandés.',
      'Ajoutez si besoin une photo ou un fichier PDF privé (maximum 700 Ko par pièce jointe).',
      'Cliquez sur « Enregistrer l’activité ». Vos statistiques se mettent à jour instantanément.',
    ],
    tips: 'Vous pouvez modifier vos propres activités à tout moment tant que Romain ne les a pas verrouillées.',
    warnings: 'Une fois verrouillée par Romain (cadenas fermé), une activité ne peut plus être modifiée par son auteur.',
    targetRoles: ['collaborator', 'manager', 'admin', 'super_admin'],
    order: 2,
  },
  {
    id: 'art_collab_tasks',
    categoryId: 'help_cat_tasks_stats',
    title: 'Consulter et terminer ses tâches',
    summary: 'Comprendre les priorités, échéances et marquer une tâche comme terminée.',
    steps: [
      'Ouvrez l’onglet « Tâches » depuis le menu principal.',
      'Repérez la priorité (Faible, Normale, Urgente) et la date limite affichée à droite.',
      'Cliquez sur « Marquer comme terminée » dès que la tâche est accomplie : elle passe immédiatement en Terminée sans validation supplémentaire.',
    ],
    tips: 'Les tâches dont la date limite est dépassée apparaissent automatiquement en rouge « En retard ».',
    warnings: 'En cas de dépassement d’échéance, une notification interne est envoyée à vous ainsi qu’à votre responsable.',
    targetRoles: ['collaborator', 'manager', 'admin', 'super_admin'],
    order: 3,
  },
  {
    id: 'art_collab_team',
    categoryId: 'help_cat_collab',
    title: 'Utiliser le calendrier, les annonces et la messagerie',
    summary: 'Suivre l’agenda de votre équipe et discuter dans vos salons autorisés.',
    steps: [
      'Dans « Calendrier », passez de la vue Jour à Semaine ou Mois et cliquez sur une activité pour voir ses détails.',
      'Dans « Messagerie & Annonces », retrouvez automatiquement le salon de votre équipe ainsi que vos messages privés.',
      'Consultez la cloche en haut à droite pour voir tous les nouveaux messages, réponses aux commentaires et annonces actives.',
    ],
    tips: 'Seuls les membres de votre équipe peuvent voir les échanges de votre salon d’équipe.',
    warnings: '',
    targetRoles: ['collaborator', 'manager', 'admin', 'super_admin'],
    order: 4,
  },
  {
    id: 'art_manager_team',
    categoryId: 'help_cat_tasks_stats',
    title: 'Guide Responsable : suivre son équipe et attribuer des tâches',
    summary: 'Piloter les résultats de votre équipe, commenter les activités et suivre les retards.',
    steps: [
      'Consultez les filtres par collaborateur ou période dans « Activités » et « Objectifs & Statistiques ».',
      'Ouvrez une activité pour laisser un commentaire : le collaborateur reçoit une notification interne.',
      'Dans « Tâches », cliquez sur « Nouvelle tâche » pour assigner une mission avec priorité et échéance.',
      'Surveillez le compteur des tâches en retard pour accompagner rapidement vos collaborateurs.',
    ],
    tips: 'Les indicateurs de votre équipe sont calculés en temps réel à partir des activités enregistrées.',
    warnings: 'Vous ne pouvez consulter que les équipes auxquelles Romain vous a rattaché.',
    targetRoles: ['manager', 'admin', 'super_admin'],
    order: 5,
  },
  {
    id: 'art_admin_excel',
    categoryId: 'help_cat_admin',
    title: 'Page dédiée Tableau & Export Excel (Formats A, B, C)',
    summary: 'Prévisualiser le tableur complet, choisir la période et télécharger un vrai classeur Excel (.xlsx).',
    steps: [
      'Ouvrez la page dédiée « Tableau & Export Excel » dans le menu principal.',
      'Sélectionnez la période (Hebdomadaire selon vos jours de semaine configurés, Mensuelle ou Personnalisée).',
      'Filtrez par équipe et par un ou plusieurs collaborateurs.',
      'Basculez entre Format A (Grand tableau général), Format B (Un onglet par collaborateur) et Format C (Général + Onglets individuels + Statistiques) directement dans l’aperçu en plein écran.',
      'Vérifiez le récapitulatif affiché puis cliquez sur « Télécharger le fichier Excel (.xlsx) ».',
    ],
    tips: 'Le Format C génère un classeur complet prêt pour les réunions de direction avec onglet statistiques.',
    warnings: 'Les exports respectent strictement les permissions et sont enregistrés dans le journal d’audit.',
    targetRoles: ['admin', 'super_admin'],
    order: 6,
  },
  {
    id: 'art_admin_users',
    categoryId: 'help_cat_admin',
    title: 'Valider les inscriptions, équipes, formulaires et rappels',
    summary: 'Tout le pilotage administrateur : comptes en attente, catégories sur mesure, rappels automatiques et audit.',
    steps: [
      'Dans « Équipe & Accès », acceptez ou refusez les comptes en attente, puis attribuez une ou plusieurs équipes et permissions.',
      'Dans « Paramètres & Audit », créez ou modifiez des catégories d’activité et ajoutez des champs de formulaire sans toucher au code.',
      'Réglez le jour, l’heure, la fréquence, le ton et la signature des rappels automatiques (ex. « De la part de Romain »).',
      'Consultez le journal d’audit pour tracer toutes les actions sensibles (verrouillages, créations, exports).',
    ],
    tips: 'Un rappel automatique s’arrête dès qu’un collaborateur enregistre au moins une activité sur la période.',
    warnings: 'Seul Romain (Administrateur principal) peut nommer ou révoquer un administrateur ou supprimer définitivement des archives.',
    targetRoles: ['admin', 'super_admin'],
    order: 7,
  },
];

export function formatDateISO(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatDateFR(iso: string): string {
  if (!iso || iso.length < 10) return '—';
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}

/**
 * Computes the current working week [startDate, endDate] respecting Romain's configured start & end days.
 */
export function getConfiguredWeekRange(
  weekStartDay: number,
  weekEndDay: number,
  referenceDate = new Date()
): { startDate: string; endDate: string } {
  const ref = new Date(referenceDate.getFullYear(), referenceDate.getMonth(), referenceDate.getDate());
  const currentDay = ref.getDay();
  const diffToStart = (currentDay - weekStartDay + 7) % 7;
  const start = new Date(ref);
  start.setDate(ref.getDate() - diffToStart);

  const spanDays = (weekEndDay - weekStartDay + 7) % 7;
  const end = new Date(start);
  end.setDate(start.getDate() + spanDays);

  return {
    startDate: formatDateISO(start),
    endDate: formatDateISO(end),
  };
}

export function getMonthRange(referenceDate = new Date()): { startDate: string; endDate: string } {
  const start = new Date(referenceDate.getFullYear(), referenceDate.getMonth(), 1);
  const end = new Date(referenceDate.getFullYear(), referenceDate.getMonth() + 1, 0);
  return {
    startDate: formatDateISO(start),
    endDate: formatDateISO(end),
  };
}

export function buildReminderMessage(
  tone: 'warm' | 'professional' | 'firm',
  firstName: string,
  signature: string
): string {
  if (tone === 'warm') {
    return `Bonjour ${firstName}, petit rappel amical : aucune activité commerciale n'a encore été enregistrée sur la période en cours. Pensez à mettre à jour votre suivi dès que possible. ${signature}`;
  }
  if (tone === 'firm') {
    return `${firstName}, aucune activité n'a été enregistrée sur la période définie. Merci de saisir vos activités commerciales sans délai afin de maintenir le suivi de l'équipe à jour. ${signature}`;
  }
  return `Bonjour ${firstName}, nous n'avons pas encore relevé d'activité enregistrée sur votre compte pour la période en cours. Merci de compléter votre saisie. ${signature}`;
}
