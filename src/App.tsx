import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { collection, doc, getDoc, limit, onSnapshot, query, where } from 'firebase/firestore';
import {
  Activity as ActivityIcon,
  Bell,
  BookOpen,
  Calendar,
  ClipboardList,
  FileSpreadsheet,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Search,
  Settings,
  Target,
  Users,
  X,
} from 'lucide-react';
import { AuthGate } from './components/AuthGate';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OfflineIndicator } from './components/OfflineIndicator';
import { OnboardingTour } from './components/OnboardingTour';
import { PWAInstallButton } from './components/PWAInstallButton';
import { SetupWizard } from './components/SetupWizard';
import {
  DEFAULT_EXPORT_SETTINGS,
  DEFAULT_GENERAL_SETTINGS,
  DEFAULT_REMINDER_SETTINGS,
  ROLE_LABELS,
  formatDateFR,
  formatDateISO,
  getConfiguredWeekRange,
} from './lib/defaults';
import { OperationType, auth, db, handleFirestoreError } from './lib/firebase';
import { ActivitiesPage } from './pages/ActivitiesPage';
import { CalendarPage } from './pages/CalendarPage';
import { DashboardPage } from './pages/DashboardPage';
import { ExcelWorkspacePage } from './pages/ExcelWorkspacePage';
import { HelpCenterPage } from './pages/HelpCenterPage';
import { MessagingPage } from './pages/MessagingPage';
import { ObjectivesStatsPage } from './pages/ObjectivesStatsPage';
import { SettingsAuditPage } from './pages/SettingsAuditPage';
import { TasksPage } from './pages/TasksPage';
import { TeamAccessPage } from './pages/TeamAccessPage';
import {
  fetchScopedCollections,
  loadOwnOnboarding,
  markNotificationRead,
  markTaskOverdueNotified,
  registerOrLoadProfile,
  saveAppSetting,
  saveUserOnboarding,
  sendNotification,
} from './services/firestoreService';
import type {
  Activity,
  ActivityCategory,
  ActivityFormField,
  Announcement,
  AppNotification,
  AppTab,
  AuditLog,
  Conversation,
  DirectoryProfile,
  ExportRecord,
  ExportSettingsData,
  GeneralSettingsData,
  HelpArticle,
  HelpCategory,
  Objective,
  ReminderSettingsData,
  TaskItem,
  Team,
  UserOnboarding,
} from './types/capfinances';

function CapfinancesShell() {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [profile, setProfile] = useState<DirectoryProfile | null>(null);
  const [loadingWorkspace, setLoadingWorkspace] = useState(false);

  const [activeTab, setActiveTab] = useState<AppTab>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [globalSearch, setGlobalSearch] = useState('');
  const [showNotifMenu, setShowNotifMenu] = useState(false);
  const [selectedActivityId, setSelectedActivityId] = useState<string | null>(null);

  // Données chargées
  const [directory, setDirectory] = useState<DirectoryProfile[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [categories, setCategories] = useState<ActivityCategory[]>([]);
  const [formFields, setFormFields] = useState<ActivityFormField[]>([]);
  const [activities, setActivities] = useState<Activity[]>([]);
  const [objectives, setObjectives] = useState<Objective[]>([]);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [exportsHistory, setExportsHistory] = useState<ExportRecord[]>([]);
  const [helpCategories, setHelpCategories] = useState<HelpCategory[]>([]);
  const [helpArticles, setHelpArticles] = useState<HelpArticle[]>([]);
  const [generalSettings, setGeneralSettings] = useState<GeneralSettingsData>(DEFAULT_GENERAL_SETTINGS);
  const [reminderSettings, setReminderSettings] = useState<ReminderSettingsData>(DEFAULT_REMINDER_SETTINGS);
  const [exportSettings, setExportSettings] = useState<ExportSettingsData>(DEFAULT_EXPORT_SETTINGS);

  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [onboarding, setOnboarding] = useState<UserOnboarding>({
    uid: '',
    tourCompleted: false,
    tourDismissed: false,
    lastStep: 0,
    completedArticleIds: [],
  });
  const [showWizard, setShowWizard] = useState(false);
  const [showTour, setShowTour] = useState(false);
  const [workspaceError, setWorkspaceError] = useState('');
  const inFlightWorkspaceRef = useRef<Map<string, Promise<void>>>(new Map());

  const loadWorkspace = useCallback(async (prof: DirectoryProfile, force = false) => {
    if (prof.status !== 'active') return;
    if (!force) {
      const existing = inFlightWorkspaceRef.current.get(prof.uid);
      if (existing) return existing;
    }

    const job = (async () => {
      setLoadingWorkspace(true);
      setWorkspaceError('');
      try {
        const [data, ob] = await Promise.all([
          fetchScopedCollections(prof),
          loadOwnOnboarding(prof.uid),
        ]);
        setDirectory(data.directory);
        setTeams(data.teams);
        setCategories(data.categories);
        setFormFields(data.formFields);
        setActivities(data.activities);
        setObjectives(data.objectives);
        setTasks(data.tasks);
        setAnnouncements(data.announcements);
        setConversations(data.conversations);
        setAuditLogs(data.auditLogs);
        setExportsHistory(data.exports);
        setHelpCategories(data.helpCategories);
        setHelpArticles(data.helpArticles);
        setGeneralSettings(data.generalSettings);
        setReminderSettings(data.reminderSettings);
        setExportSettings(data.exportSettings);
        setOnboarding(ob);

        if (prof.role === 'super_admin' && !data.generalSettings.onboardingWizardCompleted) {
          setShowWizard(true);
        } else if (!ob.tourCompleted && !ob.tourDismissed) {
          setShowTour(true);
        }

        // Vérifier les tâches en retard sans bloquer le chargement principal en cas d'erreur transitoire
        const todayISO = formatDateISO(new Date());
        for (const t of data.tasks) {
          if (t.status !== 'done' && t.dueDate && t.dueDate < todayISO && !t.overdueNotified) {
            if (t.assigneeId === prof.uid || prof.role === 'super_admin' || prof.role === 'admin') {
              try {
                await sendNotification({
                  recipientId: t.assigneeId,
                  type: 'task_overdue',
                  title: `Tâche en retard : ${t.title}`,
                  message: `L'échéance du ${formatDateFR(t.dueDate)} est dépassée.`,
                  linkTab: 'tasks',
                  referenceId: t.id,
                });
                const team = data.teams.find((tm) => tm.id === t.teamId);
                if (team && team.managerIds[0] && team.managerIds[0] !== t.assigneeId) {
                  await sendNotification({
                    recipientId: team.managerIds[0],
                    type: 'task_overdue',
                    title: `Retard équipe : ${t.title}`,
                    message: `La tâche de ${t.assigneeName} a dépassé son échéance (${formatDateFR(t.dueDate)}).`,
                    linkTab: 'tasks',
                    referenceId: t.id,
                  });
                }
                await markTaskOverdueNotified(t.id);
              } catch {
                // Non bloquant pour l'affichage de l'espace de travail
              }
            }
          }
        }

        // Déclenchement automatique sécurisé côté serveur des rappels si configuré
        if (prof.role === 'super_admin' && data.reminderSettings.enabled) {
          try {
            const now = new Date();
            const todayDay = now.getDay();
            const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
            if (
              todayDay === data.reminderSettings.reminderDay &&
              hhmm >= data.reminderSettings.reminderHour &&
              data.reminderSettings.lastRunDate !== todayISO
            ) {
              const token = await auth.currentUser?.getIdToken();
              const weekRange = getConfiguredWeekRange(
                data.generalSettings.weekStartDay,
                data.generalSettings.weekEndDay
              );
              const actsInPeriod = data.activities.filter(
                (a) => a.date >= weekRange.startDate && a.date <= weekRange.endDate
              );
              const resp = await fetch('/api/reminders/evaluate', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${token || ''}`,
                },
                body: JSON.stringify({
                  reminderSettings: data.reminderSettings,
                  activeUsers: data.directory.filter((u) => u.status === 'active'),
                  activitiesInPeriod: actsInPeriod,
                }),
              });
              if (resp.ok) {
                const payload = await resp.json();
                for (const r of payload.dueRecipients || []) {
                  await sendNotification({
                    recipientId: r.uid,
                    type: 'reminder',
                    title: 'Rappel d’activité Capfinances',
                    message: r.message,
                    linkTab: 'activities',
                    referenceId: weekRange.startDate,
                  });
                }
                await saveAppSetting({
                  settingId: 'reminders',
                  actor: prof,
                  data: { ...data.reminderSettings, lastRunDate: todayISO },
                });
              }
            }
          } catch {
            // Non bloquant si le réseau ou l'évaluation automatique échoue ponctuellement
          }
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Erreur de synchronisation des données.';
        setWorkspaceError(msg);
      } finally {
        setLoadingWorkspace(false);
        inFlightWorkspaceRef.current.delete(prof.uid);
      }
    })();

    inFlightWorkspaceRef.current.set(prof.uid, job);
    return job;
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      setFirebaseUser(u);
      if (!u) {
        setProfile(null);
        setWorkspaceError('');
        setAuthReady(true);
        return;
      }
      if (!u.emailVerified) {
        setProfile(null);
        setAuthReady(true);
        return;
      }
      try {
        const dirSnap = await getDoc(doc(db, 'directory', u.uid));
        let resolved: DirectoryProfile;
        if (dirSnap.exists()) {
          resolved = dirSnap.data() as DirectoryProfile;
        } else {
          const parts = (u.displayName || '').trim().split(/\s+/);
          const res = await registerOrLoadProfile({
            uid: u.uid,
            email: u.email || '',
            firstName: parts[0] || 'Utilisateur',
            lastName: parts.slice(1).join(' ') || 'Capfinances',
            username: (u.email || 'membre').split('@')[0],
          });
          resolved = res.directory;
        }
        setProfile(resolved);
        setAuthReady(true);
        if (resolved.status === 'active') {
          await loadWorkspace(resolved);
        }
      } catch (err: unknown) {
        setWorkspaceError(
          err instanceof Error ? err.message : 'Impossible de charger votre profil Capfinances.'
        );
        setAuthReady(true);
      }
    });
    return unsub;
  }, [loadWorkspace]);

  // Abonnement temps réel aux notifications personnelles (tri côté client sans index composite requis)
  useEffect(() => {
    if (!authReady || !firebaseUser?.uid || profile?.status !== 'active') {
      setNotifications([]);
      return;
    }
    const q = query(
      collection(db, 'notifications'),
      where('recipientId', '==', firebaseUser.uid),
      limit(40)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const items = snap.docs
          .map((d) => d.data() as AppNotification)
          .sort((a, b) => {
            const ta = (a.createdAt as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
            const tb = (b.createdAt as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
            return tb - ta;
          });
        setNotifications(items);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'notifications');
      }
    );
    return unsub;
  }, [authReady, firebaseUser?.uid, profile?.status]);

  // Recherche globale respectant les permissions
  const searchResults = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    if (!q) return { activities: [], users: [] };
    return {
      activities: activities
        .filter((a) => {
          const teamNames = a.teamIds
            .map((id) => teams.find((t) => t.id === id)?.name || '')
            .join(' ');
          return `${a.title} ${a.description} ${a.authorName} ${a.categoryName} ${a.date} ${teamNames}`
            .toLowerCase()
            .includes(q);
        })
        .slice(0, 6),
      users: directory
        .filter((u) => u.status === 'active' && u.displayName.toLowerCase().includes(q))
        .slice(0, 4),
    };
  }, [globalSearch, activities, directory, teams]);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center text-sm text-slate-500">
        Chargement de Capfinances…
      </div>
    );
  }

  if (!firebaseUser || !profile || profile.status !== 'active') {
    return (
      <>
        <AuthGate
          currentUserEmail={firebaseUser?.email || null}
          profile={profile}
          onAuthenticated={async (prof) => {
            setProfile(prof);
            if (prof.status === 'active') {
              await loadWorkspace(prof);
            }
          }}
        />
        <OfflineIndicator />
      </>
    );
  }

  const isAdmin = profile.role === 'super_admin' || profile.role === 'admin';
  const canSeeExcelPage =
    isAdmin || profile.permissions.canExportExcel || profile.role === 'manager';
  const canSeeTeamAccess = isAdmin || profile.permissions.canManageUsers;

  const navItems: Array<{ id: AppTab; label: string; icon: React.ReactNode; visible: boolean }> = [
    { id: 'dashboard', label: 'Tableau de bord', icon: <LayoutDashboard className="w-4 h-4" />, visible: true },
    { id: 'activities', label: 'Activités', icon: <ActivityIcon className="w-4 h-4" />, visible: true },
    { id: 'excel', label: 'Tableau Excel', icon: <FileSpreadsheet className="w-4 h-4" />, visible: canSeeExcelPage },
    { id: 'calendar', label: 'Calendrier', icon: <Calendar className="w-4 h-4" />, visible: true },
    { id: 'objectives', label: 'Objectifs & Stats', icon: <Target className="w-4 h-4" />, visible: true },
    { id: 'tasks', label: 'Tâches', icon: <ClipboardList className="w-4 h-4" />, visible: true },
    { id: 'messaging', label: 'Messagerie & Annonces', icon: <MessageSquare className="w-4 h-4" />, visible: true },
    { id: 'team_access', label: 'Équipe & Accès', icon: <Users className="w-4 h-4" />, visible: canSeeTeamAccess },
    { id: 'settings_audit', label: isAdmin ? 'Paramètres & Audit' : 'Mon profil', icon: <Settings className="w-4 h-4" />, visible: true },
    { id: 'help', label: "Guide d'utilisation", icon: <BookOpen className="w-4 h-4" />, visible: true },
  ];

  const unreadCount = notifications.filter((n) => !n.read).length;

  const refreshAll = async () => {
    await loadWorkspace(profile, true);
  };

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Sidebar Desktop */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 bg-slate-900 text-slate-100 shrink-0">
        <div className="h-16 px-5 flex items-center gap-3 border-b border-slate-800">
          <div className="w-8 h-8 rounded-lg bg-blue-600 text-white font-display font-bold flex items-center justify-center">
            C
          </div>
          <span className="font-display font-bold text-base tracking-tight whitespace-nowrap">
            {generalSettings.companyName || 'Capfinances'}
          </span>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {navItems
            .filter((item) => item.visible)
            .map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setSelectedActivityId(null);
                  }}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  {item.icon}
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
        </nav>

        <div className="p-4 border-t border-slate-800 space-y-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-white truncate">{profile.displayName}</p>
            <p className="text-[11px] text-slate-400 truncate">{ROLE_LABELS[profile.role]}</p>
          </div>
          <button
            type="button"
            onClick={() => signOut(auth)}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 rounded-lg transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            Déconnexion
          </button>
        </div>
      </aside>

      {/* Drawer Mobile */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/50"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] bg-slate-900 text-slate-100 flex flex-col h-full z-10">
            <div className="h-16 px-5 flex items-center justify-between border-b border-slate-800">
              <span className="font-display font-bold text-base">Capfinances</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1 text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
              {navItems
                .filter((item) => item.visible)
                .map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-xs font-medium ${
                      activeTab === item.id
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </button>
                ))}
            </nav>
            <div className="p-4 border-t border-slate-800">
              <button
                type="button"
                onClick={() => signOut(auth)}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-200 bg-slate-800 rounded-lg"
              >
                <LogOut className="w-3.5 h-3.5" />
                Déconnexion
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Colonne principale */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Barre supérieure */}
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 text-slate-600 hover:bg-slate-100 rounded-lg"
              aria-label="Ouvrir le menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <span className="text-sm font-semibold text-slate-900 truncate">
              {navItems.find((n) => n.id === activeTab)?.label || 'Capfinances'}
            </span>
          </div>

          {/* Recherche globale */}
          <div className="relative flex-1 max-w-md hidden md:block">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={globalSearch}
              onChange={(e) => setGlobalSearch(e.target.value)}
              placeholder="Rechercher une activité, collaborateur, équipe, date…"
              className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:border-blue-600 focus:outline-none"
            />
            {globalSearch.trim() && (
              <div className="absolute left-0 right-0 mt-1.5 bg-white border border-slate-200 rounded-xl shadow-xl p-3 z-50 space-y-2 max-h-80 overflow-y-auto">
                <p className="text-[11px] font-semibold text-slate-500">Résultats rapides</p>
                {searchResults.activities.length === 0 && searchResults.users.length === 0 ? (
                  <p className="text-xs text-slate-400">Aucun résultat.</p>
                ) : (
                  <>
                    {searchResults.activities.map((a) => (
                      <button
                        key={a.id}
                        type="button"
                        onClick={() => {
                          setSelectedActivityId(a.id);
                          setActiveTab('activities');
                          setGlobalSearch('');
                        }}
                        className="w-full text-left p-2 hover:bg-slate-50 rounded-lg text-xs"
                      >
                        <p className="font-semibold text-slate-900">{a.title}</p>
                        <p className="text-slate-500">
                          {a.authorName} · {a.categoryName} · {formatDateFR(a.date)}
                        </p>
                      </button>
                    ))}
                    {searchResults.users.map((u) => (
                      <div key={u.uid} className="p-2 text-xs text-slate-700">
                        Collaborateur : <strong>{u.displayName}</strong>
                      </div>
                    ))}
                  </>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <PWAInstallButton />

            {/* Cloche de notifications internes */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowNotifMenu((v) => !v)}
                className="relative p-2 text-slate-600 hover:bg-slate-100 rounded-lg"
                aria-label="Notifications"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 bg-red-600 text-white text-[10px] font-mono font-bold rounded-full flex items-center justify-center">
                    {unreadCount}
                  </span>
                )}
              </button>

              {showNotifMenu && (
                <div className="absolute right-0 mt-2 w-80 max-w-[90vw] bg-white border border-slate-200 rounded-xl shadow-2xl z-50 overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-900">
                      Notifications ({unreadCount} non lue(s))
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowNotifMenu(false)}
                      className="text-xs text-slate-400 hover:text-slate-700"
                    >
                      Fermer
                    </button>
                  </div>
                  <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                    {notifications.length === 0 ? (
                      <p className="p-4 text-xs text-slate-400 text-center">Aucune notification.</p>
                    ) : (
                      notifications.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={async () => {
                            try {
                              if (!n.read) await markNotificationRead(n.id);
                            } catch {
                              // Ignore si déjà supprimée ou marquée
                            }
                            if (n.linkTab) setActiveTab(n.linkTab as AppTab);
                            setShowNotifMenu(false);
                          }}
                          className={`w-full text-left p-3.5 hover:bg-slate-50 space-y-1 ${
                            !n.read ? 'bg-blue-50/50' : ''
                          }`}
                        >
                          <p className="text-xs font-semibold text-slate-900">{n.title}</p>
                          <p className="text-[11px] text-slate-600 line-clamp-2">{n.message}</p>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Contenu principal */}
        <main className="flex-1 p-4 sm:p-6 max-w-[1600px] w-full mx-auto">
          {workspaceError && (
            <div className="mb-4 rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-xs text-red-900 flex items-center justify-between gap-3">
              <span>{workspaceError}</span>
              <button
                type="button"
                onClick={() => void refreshAll()}
                className="px-3 py-1 bg-red-700 text-white rounded-lg font-medium hover:bg-red-800 shrink-0"
              >
                Réessayer
              </button>
            </div>
          )}
          {loadingWorkspace && activities.length === 0 && (
            <div className="mb-4 text-xs text-slate-500">Synchronisation des données…</div>
          )}

          {activeTab === 'dashboard' && (
            <DashboardPage
              profile={profile}
              directory={directory}
              teams={teams}
              categories={categories}
              activities={activities}
              objectives={objectives}
              tasks={tasks}
              generalSettings={generalSettings}
              onNavigate={setActiveTab}
              onRefresh={refreshAll}
            />
          )}

          {activeTab === 'activities' && (
            <ActivitiesPage
              profile={profile}
              directory={directory}
              teams={teams}
              categories={categories}
              formFields={formFields}
              activities={activities}
              initialSelectedActivityId={selectedActivityId}
              onRefresh={refreshAll}
            />
          )}

          {activeTab === 'excel' && canSeeExcelPage && (
            <ExcelWorkspacePage
              profile={profile}
              directory={directory}
              teams={teams}
              activities={activities}
              exportsHistory={exportsHistory}
              generalSettings={generalSettings}
              exportSettings={exportSettings}
              onRefresh={refreshAll}
            />
          )}

          {activeTab === 'calendar' && (
            <CalendarPage
              directory={directory}
              teams={teams}
              categories={categories}
              activities={activities}
            />
          )}

          {activeTab === 'objectives' && (
            <ObjectivesStatsPage
              profile={profile}
              directory={directory}
              teams={teams}
              categories={categories}
              activities={activities}
              objectives={objectives}
              generalSettings={generalSettings}
              onRefresh={refreshAll}
            />
          )}

          {activeTab === 'tasks' && (
            <TasksPage
              profile={profile}
              directory={directory}
              teams={teams}
              tasks={tasks}
              onRefresh={refreshAll}
            />
          )}

          {activeTab === 'messaging' && (
            <MessagingPage
              profile={profile}
              directory={directory}
              teams={teams}
              announcements={announcements}
              conversations={conversations}
              onRefresh={refreshAll}
            />
          )}

          {activeTab === 'team_access' && canSeeTeamAccess && (
            <TeamAccessPage
              profile={profile}
              directory={directory}
              teams={teams}
              onRefresh={refreshAll}
            />
          )}

          {activeTab === 'settings_audit' && (
            <SettingsAuditPage
              profile={profile}
              directory={directory}
              categories={categories}
              formFields={formFields}
              activities={activities}
              auditLogs={auditLogs}
              generalSettings={generalSettings}
              reminderSettings={reminderSettings}
              exportSettings={exportSettings}
              onOpenWizard={() => setShowWizard(true)}
              onRefresh={refreshAll}
            />
          )}

          {activeTab === 'help' && (
            <HelpCenterPage
              profile={profile}
              helpCategories={helpCategories}
              helpArticles={helpArticles}
              onboarding={onboarding}
              onStartTour={() => setShowTour(true)}
              onRefresh={refreshAll}
            />
          )}
        </main>
      </div>

      {/* Assistant de configuration initiale (Romain) */}
      {showWizard && isAdmin && (
        <SetupWizard
          actor={profile}
          general={generalSettings}
          reminders={reminderSettings}
          exportsCfg={exportSettings}
          teams={teams}
          categories={categories}
          directory={directory}
          onClose={() => setShowWizard(false)}
          onRefresh={refreshAll}
        />
      )}

      {/* Tutoriel interactif de première connexion */}
      {showTour && (
        <OnboardingTour
          profile={profile}
          currentStep={onboarding.lastStep || 0}
          onChangeStep={async (step) => {
            setOnboarding((prev) => ({ ...prev, lastStep: step }));
            try {
              await saveUserOnboarding({
                uid: profile.uid,
                tourCompleted: onboarding.tourCompleted,
                tourDismissed: onboarding.tourDismissed,
                lastStep: step,
                completedArticleIds: onboarding.completedArticleIds,
              });
            } catch {
              // Non bloquant pendant la visite guidée
            }
          }}
          onComplete={async () => {
            setShowTour(false);
            try {
              await saveUserOnboarding({
                uid: profile.uid,
                tourCompleted: true,
                tourDismissed: false,
                lastStep: 6,
                completedArticleIds: onboarding.completedArticleIds,
              });
            } catch {
              // Non bloquant
            }
          }}
          onDismissForLater={async () => {
            setShowTour(false);
            try {
              await saveUserOnboarding({
                uid: profile.uid,
                tourCompleted: onboarding.tourCompleted,
                tourDismissed: true,
                lastStep: onboarding.lastStep,
                completedArticleIds: onboarding.completedArticleIds,
              });
            } catch {
              // Non bloquant
            }
          }}
          onNavigate={setActiveTab}
        />
      )}

      <OfflineIndicator />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <CapfinancesShell />
    </ErrorBoundary>
  );
}
