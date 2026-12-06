import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, OperationType, handleFirestoreError } from '../lib/firebase';
import {
  BOOTSTRAP_SUPER_ADMIN_EMAIL,
  DEFAULT_ADMIN_PERMISSIONS,
  DEFAULT_CATEGORIES_SEED,
  DEFAULT_COLLABORATOR_PERMISSIONS,
  DEFAULT_EXPORT_SETTINGS,
  DEFAULT_FORM_FIELDS_SEED,
  DEFAULT_GENERAL_SETTINGS,
  DEFAULT_REMINDER_SETTINGS,
  HELP_ARTICLES_SEED,
  HELP_CATEGORIES_SEED,
} from '../lib/defaults';
import type {
  Activity,
  ActivityAttachment,
  ActivityCategory,
  ActivityComment,
  ActivityFormField,
  Announcement,
  AppNotification,
  AuditLog,
  ChatMessage,
  Conversation,
  DirectoryProfile,
  ExportRecord,
  ExportSettingsData,
  GeneralSettingsData,
  HelpArticle,
  HelpCategory,
  NotificationType,
  Objective,
  ProfilePrivate,
  ReminderSettingsData,
  TaskItem,
  Team,
  UserOnboarding,
  UserPermissions,
  UserRole,
} from '../types/capfinances';

export function makeId(prefix = 'id'): string {
  const rand = Math.random().toString(36).slice(2, 10);
  const ts = Date.now().toString(36);
  return `${prefix}_${ts}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

export async function logAudit(params: {
  actorId: string;
  actorName: string;
  actionType: string;
  targetType: string;
  targetId: string;
  targetLabel: string;
  details: string;
}): Promise<void> {
  const id = makeId('aud');
  const path = `auditLogs/${id}`;
  try {
    await setDoc(doc(db, 'auditLogs', id), {
      id,
      actorId: params.actorId,
      actorName: params.actorName.slice(0, 160),
      actionType: params.actionType.slice(0, 80),
      targetType: params.targetType.slice(0, 60),
      targetId: params.targetId.slice(0, 128),
      targetLabel: params.targetLabel.slice(0, 200),
      details: params.details.slice(0, 500),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function sendNotification(params: {
  recipientId: string;
  type: NotificationType;
  title: string;
  message: string;
  linkTab: string;
  referenceId: string;
}): Promise<void> {
  const id = makeId('notif');
  const path = `notifications/${id}`;
  try {
    await setDoc(doc(db, 'notifications', id), {
      id,
      recipientId: params.recipientId,
      type: params.type,
      title: params.title.slice(0, 180),
      message: params.message.slice(0, 600),
      linkTab: params.linkTab.slice(0, 40),
      referenceId: params.referenceId.slice(0, 128),
      read: false,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

const inFlightProfileRequests = new Map<
  string,
  Promise<{ directory: DirectoryProfile; isNew: boolean }>
>();
let inFlightBootstrap: Promise<void> | null = null;

export async function registerOrLoadProfile(params: {
  uid: string;
  email: string;
  firstName: string;
  lastName: string;
  username: string;
  phone?: string;
}): Promise<{ directory: DirectoryProfile; isNew: boolean }> {
  const existingPromise = inFlightProfileRequests.get(params.uid);
  if (existingPromise) {
    return existingPromise;
  }

  const task = (async () => {
    const dirRef = doc(db, 'directory', params.uid);
    const privRef = doc(db, 'profilesPrivate', params.uid);

    try {
      const existing = await getDoc(dirRef);
      if (existing.exists()) {
        return { directory: existing.data() as DirectoryProfile, isNew: false };
      }

      const isRomain =
        params.email.toLowerCase() === BOOTSTRAP_SUPER_ADMIN_EMAIL.toLowerCase();

      const firstName = (params.firstName || 'Utilisateur').trim().slice(0, 80) || 'Utilisateur';
      const lastName = (params.lastName || 'Capfinances').trim().slice(0, 80) || 'Capfinances';
      const displayName = `${firstName} ${lastName}`.trim().slice(0, 160);

      const colors = ['#1D4ED8', '#0F766E', '#4338CA', '#B45309', '#0369A1', '#334155'];
      const avatarColor = colors[params.uid.charCodeAt(0) % colors.length];

      const newDirectory: DirectoryProfile = {
        uid: params.uid,
        firstName,
        lastName,
        displayName,
        role: isRomain ? 'super_admin' : 'collaborator',
        status: isRomain ? 'active' : 'pending',
        teamIds: [],
        permissions: isRomain
          ? { ...DEFAULT_ADMIN_PERMISSIONS }
          : { ...DEFAULT_COLLABORATOR_PERMISSIONS },
        avatarColor,
        lastActivityAt: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      const safeUsername =
        (params.username || params.email.split('@')[0] || 'membre').trim().slice(0, 80) || 'membre';
      const safeEmail = (params.email || `${params.uid}@capfinances.local`).trim().slice(0, 180);

      const newPrivate: ProfilePrivate = {
        uid: params.uid,
        email: safeEmail,
        username: safeUsername,
        phone: (params.phone || '').trim().slice(0, 40),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      await setDoc(dirRef, newDirectory);
      await setDoc(privRef, newPrivate);

      if (isRomain) {
        await bootstrapInitialDefaults(params.uid, displayName);
      }

      return { directory: newDirectory, isNew: true };
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `directory/${params.uid}`);
    } finally {
      inFlightProfileRequests.delete(params.uid);
    }
  })();

  inFlightProfileRequests.set(params.uid, task);
  return task;
}

export async function bootstrapInitialDefaults(actorUid: string, actorName: string): Promise<void> {
  if (inFlightBootstrap) {
    return inFlightBootstrap;
  }

  inFlightBootstrap = (async () => {
    try {
    const generalRef = doc(db, 'appSettings', 'general');
    const generalSnap = await getDoc(generalRef);
    if (!generalSnap.exists()) {
      await setDoc(generalRef, {
        id: 'general',
        data: { ...DEFAULT_GENERAL_SETTINGS, superAdminUid: actorUid },
        updatedBy: actorUid,
        updatedAt: serverTimestamp(),
      });
    }

    const remRef = doc(db, 'appSettings', 'reminders');
    const remSnap = await getDoc(remRef);
    if (!remSnap.exists()) {
      await setDoc(remRef, {
        id: 'reminders',
        data: { ...DEFAULT_REMINDER_SETTINGS },
        updatedBy: actorUid,
        updatedAt: serverTimestamp(),
      });
    }

    const expRef = doc(db, 'appSettings', 'exports');
    const expSnap = await getDoc(expRef);
    if (!expSnap.exists()) {
      await setDoc(expRef, {
        id: 'exports',
        data: { ...DEFAULT_EXPORT_SETTINGS },
        updatedBy: actorUid,
        updatedAt: serverTimestamp(),
      });
    }

    const catsSnap = await getDocs(query(collection(db, 'activityCategories'), limit(2)));
    if (catsSnap.empty) {
      const batch = writeBatch(db);
      for (const c of DEFAULT_CATEGORIES_SEED) {
        batch.set(doc(db, 'activityCategories', c.id), {
          ...c,
          isActive: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      for (const f of DEFAULT_FORM_FIELDS_SEED) {
        batch.set(doc(db, 'activityFormFields', f.id), {
          ...f,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      for (const hc of HELP_CATEGORIES_SEED) {
        batch.set(doc(db, 'helpCategories', hc.id), {
          ...hc,
          createdAt: serverTimestamp(),
        });
      }
      for (const ha of HELP_ARTICLES_SEED) {
        batch.set(doc(db, 'helpArticles', ha.id), {
          ...ha,
          published: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();

      await logAudit({
        actorId: actorUid,
        actorName,
        actionType: 'Initialisation plateforme',
        targetType: 'appSettings',
        targetId: 'general',
        targetLabel: 'Capfinances',
        details: 'Création des catégories, champs, paramètres initiaux et centre d’aide.',
      });
    }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'appSettings');
    } finally {
      inFlightBootstrap = null;
    }
  })();

  return inFlightBootstrap;
}

export async function updateOwnProfile(params: {
  uid: string;
  firstName: string;
  lastName: string;
  email: string;
  username: string;
  phone: string;
}): Promise<void> {
  const firstName = params.firstName.trim().slice(0, 80);
  const lastName = params.lastName.trim().slice(0, 80);
  const email = params.email.trim().slice(0, 180);
  const username = params.username.trim().slice(0, 80);
  if (!firstName || !lastName || email.length < 3 || !username) {
    throw new Error('Prénom, nom, identifiant et e-mail valides sont obligatoires.');
  }
  const displayName = `${firstName} ${lastName}`.trim().slice(0, 160);
  try {
    await updateDoc(doc(db, 'directory', params.uid), {
      firstName,
      lastName,
      displayName,
      updatedAt: serverTimestamp(),
    });
    await updateDoc(doc(db, 'profilesPrivate', params.uid), {
      email,
      username,
      phone: params.phone.trim().slice(0, 40),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `directory/${params.uid}`);
  }
}

export async function adminUpdateUserAccount(params: {
  actorId: string;
  actorName: string;
  targetUid: string;
  targetDisplayName: string;
  role: UserRole;
  status: 'pending' | 'active' | 'disabled' | 'refused';
  teamIds: string[];
  permissions: UserPermissions;
  isActorSuperAdmin: boolean;
}): Promise<void> {
  try {
    await updateDoc(doc(db, 'directory', params.targetUid), {
      role: params.role,
      status: params.status,
      teamIds: params.teamIds,
      permissions: params.permissions,
      updatedAt: serverTimestamp(),
    });

    if (params.isActorSuperAdmin) {
      const adminDocRef = doc(db, 'admins', params.targetUid);
      if (params.role === 'admin' && params.status === 'active') {
        await setDoc(adminDocRef, {
          uid: params.targetUid,
          grantedBy: params.actorId,
          createdAt: serverTimestamp(),
        });
      } else if (params.role !== 'super_admin' && params.targetUid !== params.actorId) {
        const snap = await getDoc(adminDocRef);
        if (snap.exists()) {
          await deleteDoc(adminDocRef);
        }
      }
    }

    // Synchroniser la participation aux salons d'équipe associés (sans bloquer en cas de salon absent)
    for (const tid of params.teamIds) {
      try {
        const convRef = doc(db, 'conversations', `conv_${tid}`);
        const convSnap = await getDoc(convRef);
        if (convSnap.exists()) {
          const existingParticipants = (convSnap.data().participantIds as string[]) || [];
          if (params.status === 'active' && !existingParticipants.includes(params.targetUid)) {
            await updateDoc(convRef, {
              participantIds: Array.from(new Set([...existingParticipants, params.targetUid])).slice(0, 50),
            });
          }
        }
      } catch {
        // Ignore si le salon d'équipe n'est pas encore initialisé ou accessible
      }
    }

    await logAudit({
      actorId: params.actorId,
      actorName: params.actorName,
      actionType: 'Modification compte / permissions',
      targetType: 'directory',
      targetId: params.targetUid,
      targetLabel: params.targetDisplayName,
      details: `Statut: ${params.status}, Rôle: ${params.role}, Équipes: ${params.teamIds.length}`,
    });

    if (params.status === 'active') {
      await sendNotification({
        recipientId: params.targetUid,
        type: 'account',
        title: 'Accès Capfinances activé',
        message: 'Votre compte a été approuvé. Vous pouvez maintenant utiliser toutes vos fonctionnalités.',
        linkTab: 'dashboard',
        referenceId: params.targetUid,
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `directory/${params.targetUid}`);
  }
}

export async function saveTeam(params: {
  actorId: string;
  actorName: string;
  teamId?: string;
  name: string;
  description: string;
  managerIds: string[];
}): Promise<string> {
  const id = params.teamId || makeId('team');
  const isNew = !params.teamId;
  try {
    if (isNew) {
      await setDoc(doc(db, 'teams', id), {
        id,
        name: params.name.trim().slice(0, 100),
        description: params.description.trim().slice(0, 500),
        managerIds: params.managerIds,
        createdBy: params.actorId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      // Créer automatiquement un salon de messagerie pour cette équipe
      const convId = `conv_${id}`;
      const participants = Array.from(new Set([params.actorId, ...params.managerIds]));
      await setDoc(doc(db, 'conversations', convId), {
        id: convId,
        name: `Équipe — ${params.name.trim().slice(0, 90)}`,
        type: 'team',
        teamId: id,
        participantIds: participants,
        createdBy: params.actorId,
        lastMessagePreview: 'Salon créé automatiquement pour l’équipe.',
        lastMessageAt: serverTimestamp(),
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'teams', id), {
        name: params.name.trim().slice(0, 100),
        description: params.description.trim().slice(0, 500),
        managerIds: params.managerIds,
        updatedAt: serverTimestamp(),
      });
      const convRef = doc(db, 'conversations', `conv_${id}`);
      const convSnap = await getDoc(convRef);
      if (convSnap.exists()) {
        const existingParticipants = (convSnap.data().participantIds as string[]) || [];
        await updateDoc(convRef, {
          name: `Équipe — ${params.name.trim().slice(0, 90)}`,
          participantIds: Array.from(new Set([...existingParticipants, ...params.managerIds])).slice(0, 50),
        });
      }
    }

    await logAudit({
      actorId: params.actorId,
      actorName: params.actorName,
      actionType: isNew ? 'Création équipe' : 'Modification équipe',
      targetType: 'teams',
      targetId: id,
      targetLabel: params.name,
      details: `${params.managerIds.length} responsable(s) assigné(s).`,
    });

    return id;
  } catch (err) {
    handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, `teams/${id}`);
  }
}

export async function deleteTeam(params: {
  actorId: string;
  actorName: string;
  team: Team;
}): Promise<void> {
  try {
    await deleteDoc(doc(db, 'teams', params.team.id));
    await logAudit({
      actorId: params.actorId,
      actorName: params.actorName,
      actionType: 'Suppression équipe',
      targetType: 'teams',
      targetId: params.team.id,
      targetLabel: params.team.name,
      details: 'Équipe supprimée par administration.',
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `teams/${params.team.id}`);
  }
}

export async function saveActivity(params: {
  actor: DirectoryProfile;
  existingActivity?: Activity | null;
  data: {
    teamIds: string[];
    categoryId: string;
    categoryName: string;
    mode: 'structured' | 'free';
    title: string;
    description: string;
    formData: Record<string, string | number | boolean>;
    priority: 'low' | 'normal' | 'urgent';
    status: 'recorded' | 'in_review' | 'validated';
    date: string;
  };
  pendingAttachments?: Array<{
    fileName: string;
    mimeType: ActivityAttachment['mimeType'];
    sizeBytes: number;
    dataUrl: string;
  }>;
}): Promise<string> {
  const isNew = !params.existingActivity;
  const id = params.existingActivity?.id || makeId('act');
  const attachmentsToAdd = params.pendingAttachments || [];

  try {
    if (isNew) {
      await setDoc(doc(db, 'activities', id), {
        id,
        authorId: params.actor.uid,
        authorName: params.actor.displayName,
        teamIds: params.data.teamIds,
        categoryId: params.data.categoryId,
        categoryName: params.data.categoryName,
        mode: params.data.mode,
        title: params.data.title.trim().slice(0, 200),
        description: params.data.description.trim().slice(0, 4000),
        formData: params.data.formData,
        priority: params.data.priority,
        status: params.data.status,
        date: params.data.date,
        locked: false,
        lockedBy: '',
        attachmentCount: attachmentsToAdd.length,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await updateDoc(doc(db, 'directory', params.actor.uid), {
        lastActivityAt: params.data.date,
        updatedAt: serverTimestamp(),
      });
    } else {
      const currentCount = params.existingActivity?.attachmentCount || 0;
      await updateDoc(doc(db, 'activities', id), {
        teamIds: params.data.teamIds,
        categoryId: params.data.categoryId,
        categoryName: params.data.categoryName,
        mode: params.data.mode,
        title: params.data.title.trim().slice(0, 200),
        description: params.data.description.trim().slice(0, 4000),
        formData: params.data.formData,
        priority: params.data.priority,
        status: params.data.status,
        date: params.data.date,
        attachmentCount: currentCount + attachmentsToAdd.length,
        updatedAt: serverTimestamp(),
      });
    }

    for (const att of attachmentsToAdd) {
      const attId = makeId('att');
      await setDoc(doc(db, 'activities', id, 'attachments', attId), {
        id: attId,
        activityId: id,
        authorId: params.actor.uid,
        fileName: att.fileName.slice(0, 180),
        mimeType: att.mimeType,
        sizeBytes: att.sizeBytes,
        dataUrl: att.dataUrl,
        createdAt: serverTimestamp(),
      });
    }

    await logAudit({
      actorId: params.actor.uid,
      actorName: params.actor.displayName,
      actionType: isNew ? 'Création activité' : 'Modification activité',
      targetType: 'activities',
      targetId: id,
      targetLabel: params.data.title,
      details: `${params.data.categoryName} (${params.data.date})`,
    });

    return id;
  } catch (err) {
    handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, `activities/${id}`);
  }
}

export async function toggleActivityLock(params: {
  actor: DirectoryProfile;
  activity: Activity;
}): Promise<void> {
  const nextLocked = !params.activity.locked;
  try {
    await updateDoc(doc(db, 'activities', params.activity.id), {
      locked: nextLocked,
      lockedBy: nextLocked ? params.actor.uid : '',
      updatedAt: serverTimestamp(),
    });
    await logAudit({
      actorId: params.actor.uid,
      actorName: params.actor.displayName,
      actionType: nextLocked ? 'Verrouillage activité' : 'Déverrouillage activité',
      targetType: 'activities',
      targetId: params.activity.id,
      targetLabel: params.activity.title,
      details: `Auteur: ${params.activity.authorName}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `activities/${params.activity.id}`);
  }
}

export async function deleteActivityRecord(params: {
  actor: DirectoryProfile;
  activity: Activity;
}): Promise<void> {
  try {
    await deleteDoc(doc(db, 'activities', params.activity.id));
    await logAudit({
      actorId: params.actor.uid,
      actorName: params.actor.displayName,
      actionType: 'Suppression activité',
      targetType: 'activities',
      targetId: params.activity.id,
      targetLabel: params.activity.title,
      details: `Activité du ${params.activity.date} supprimée.`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `activities/${params.activity.id}`);
  }
}

export async function listActivityComments(activityId: string): Promise<ActivityComment[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'activities', activityId, 'comments'), orderBy('createdAt', 'asc'), limit(100))
    );
    return snap.docs.map((d) => d.data() as ActivityComment);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `activities/${activityId}/comments`);
  }
}

export async function addActivityComment(params: {
  activity: Activity;
  actor: DirectoryProfile;
  content: string;
}): Promise<void> {
  const id = makeId('com');
  try {
    await setDoc(doc(db, 'activities', params.activity.id, 'comments', id), {
      id,
      activityId: params.activity.id,
      authorId: params.actor.uid,
      authorName: params.actor.displayName,
      content: params.content.trim().slice(0, 2000),
      createdAt: serverTimestamp(),
    });

    if (params.activity.authorId !== params.actor.uid) {
      await sendNotification({
        recipientId: params.activity.authorId,
        type: 'comment',
        title: `Nouveau commentaire sur « ${params.activity.title} »`,
        message: `${params.actor.displayName} : ${params.content.trim().slice(0, 120)}`,
        linkTab: 'activities',
        referenceId: params.activity.id,
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `activities/${params.activity.id}/comments/${id}`);
  }
}

export async function listActivityAttachments(activityId: string): Promise<ActivityAttachment[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'activities', activityId, 'attachments'), limit(20))
    );
    return snap.docs.map((d) => d.data() as ActivityAttachment);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `activities/${activityId}/attachments`);
  }
}

export async function deleteActivityAttachment(params: {
  activity: Activity;
  attachmentId: string;
}): Promise<void> {
  try {
    await deleteDoc(doc(db, 'activities', params.activity.id, 'attachments', params.attachmentId));
    await updateDoc(doc(db, 'activities', params.activity.id), {
      attachmentCount: Math.max(0, (params.activity.attachmentCount || 1) - 1),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.DELETE,
      `activities/${params.activity.id}/attachments/${params.attachmentId}`
    );
  }
}

export async function saveCategory(params: {
  actor: DirectoryProfile;
  category?: ActivityCategory | null;
  name: string;
  color: string;
  order: number;
  isActive: boolean;
}): Promise<string> {
  const id = params.category?.id || makeId('cat');
  const isNew = !params.category;
  try {
    if (isNew) {
      await setDoc(doc(db, 'activityCategories', id), {
        id,
        name: params.name.trim().slice(0, 80),
        color: params.color,
        order: params.order,
        isActive: params.isActive,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'activityCategories', id), {
        name: params.name.trim().slice(0, 80),
        color: params.color,
        order: params.order,
        isActive: params.isActive,
        updatedAt: serverTimestamp(),
      });
    }
    await logAudit({
      actorId: params.actor.uid,
      actorName: params.actor.displayName,
      actionType: isNew ? 'Création catégorie' : 'Modification catégorie',
      targetType: 'activityCategories',
      targetId: id,
      targetLabel: params.name,
      details: `Couleur: ${params.color}`,
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, `activityCategories/${id}`);
  }
}

export async function deleteCategory(params: {
  actor: DirectoryProfile;
  category: ActivityCategory;
}): Promise<void> {
  try {
    await deleteDoc(doc(db, 'activityCategories', params.category.id));
    await logAudit({
      actorId: params.actor.uid,
      actorName: params.actor.displayName,
      actionType: 'Suppression catégorie',
      targetType: 'activityCategories',
      targetId: params.category.id,
      targetLabel: params.category.name,
      details: 'Catégorie supprimée depuis les paramètres.',
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `activityCategories/${params.category.id}`);
  }
}

export async function saveFormField(params: {
  actor: DirectoryProfile;
  field?: ActivityFormField | null;
  categoryId: string;
  label: string;
  type: ActivityFormField['type'];
  required: boolean;
  order: number;
  options: string[];
  placeholder: string;
}): Promise<string> {
  const id = params.field?.id || makeId('fld');
  const isNew = !params.field;
  try {
    if (isNew) {
      await setDoc(doc(db, 'activityFormFields', id), {
        id,
        categoryId: params.categoryId,
        label: params.label.trim().slice(0, 120),
        type: params.type,
        required: params.required,
        order: params.order,
        options: params.options.slice(0, 30),
        placeholder: params.placeholder.trim().slice(0, 200),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'activityFormFields', id), {
        categoryId: params.categoryId,
        label: params.label.trim().slice(0, 120),
        type: params.type,
        required: params.required,
        order: params.order,
        options: params.options.slice(0, 30),
        placeholder: params.placeholder.trim().slice(0, 200),
        updatedAt: serverTimestamp(),
      });
    }
    await logAudit({
      actorId: params.actor.uid,
      actorName: params.actor.displayName,
      actionType: isNew ? 'Ajout champ formulaire' : 'Modification champ formulaire',
      targetType: 'activityFormFields',
      targetId: id,
      targetLabel: params.label,
      details: `Type: ${params.type}, Obligatoire: ${params.required ? 'Oui' : 'Non'}`,
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, `activityFormFields/${id}`);
  }
}

export async function deleteFormField(params: {
  actor: DirectoryProfile;
  field: ActivityFormField;
}): Promise<void> {
  try {
    await deleteDoc(doc(db, 'activityFormFields', params.field.id));
    await logAudit({
      actorId: params.actor.uid,
      actorName: params.actor.displayName,
      actionType: 'Suppression champ formulaire',
      targetType: 'activityFormFields',
      targetId: params.field.id,
      targetLabel: params.field.label,
      details: 'Champ supprimé.',
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `activityFormFields/${params.field.id}`);
  }
}

export async function saveObjective(params: {
  actor: DirectoryProfile;
  objective?: Objective | null;
  data: Omit<Objective, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>;
}): Promise<string> {
  const id = params.objective?.id || makeId('obj');
  const isNew = !params.objective;
  try {
    if (isNew) {
      await setDoc(doc(db, 'objectives', id), {
        id,
        ...params.data,
        createdBy: params.actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'objectives', id), {
        ...params.data,
        updatedAt: serverTimestamp(),
      });
    }
    await logAudit({
      actorId: params.actor.uid,
      actorName: params.actor.displayName,
      actionType: isNew ? 'Création objectif' : 'Modification objectif',
      targetType: 'objectives',
      targetId: id,
      targetLabel: params.data.title,
      details: `Cible: ${params.data.targetValue} (${params.data.startDate} -> ${params.data.endDate})`,
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, `objectives/${id}`);
  }
}

export async function deleteObjective(objectiveId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'objectives', objectiveId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `objectives/${objectiveId}`);
  }
}

export async function saveTask(params: {
  actor: DirectoryProfile;
  existingTask?: TaskItem | null;
  data: {
    title: string;
    description: string;
    assigneeId: string;
    assigneeName: string;
    teamId: string;
    priority: 'low' | 'normal' | 'urgent';
    status: 'todo' | 'in_progress' | 'done';
    dueDate: string;
  };
}): Promise<string> {
  const id = params.existingTask?.id || makeId('task');
  const isNew = !params.existingTask;
  const completedAt = params.data.status === 'done' ? new Date().toISOString() : '';

  try {
    if (isNew) {
      await setDoc(doc(db, 'tasks', id), {
        id,
        title: params.data.title.trim().slice(0, 200),
        description: params.data.description.trim().slice(0, 2000),
        assigneeId: params.data.assigneeId,
        assigneeName: params.data.assigneeName,
        teamId: params.data.teamId,
        priority: params.data.priority,
        status: params.data.status,
        dueDate: params.data.dueDate,
        createdBy: params.actor.uid,
        createdByName: params.actor.displayName,
        completedAt,
        overdueNotified: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await sendNotification({
        recipientId: params.data.assigneeId,
        type: 'task',
        title: `Nouvelle tâche : ${params.data.title}`,
        message: `Assignée par ${params.actor.displayName}${params.data.dueDate ? ` · Échéance : ${params.data.dueDate}` : ''}`,
        linkTab: 'tasks',
        referenceId: id,
      });

      await logAudit({
        actorId: params.actor.uid,
        actorName: params.actor.displayName,
        actionType: 'Création tâche',
        targetType: 'tasks',
        targetId: id,
        targetLabel: params.data.title,
        details: `Pour ${params.data.assigneeName}`,
      });
    } else {
      await updateDoc(doc(db, 'tasks', id), {
        title: params.data.title.trim().slice(0, 200),
        description: params.data.description.trim().slice(0, 2000),
        assigneeId: params.data.assigneeId,
        assigneeName: params.data.assigneeName,
        teamId: params.data.teamId,
        priority: params.data.priority,
        status: params.data.status,
        dueDate: params.data.dueDate,
        completedAt,
        updatedAt: serverTimestamp(),
      });
    }
    return id;
  } catch (err) {
    handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, `tasks/${id}`);
  }
}

export async function updateTaskStatus(params: {
  task: TaskItem;
  status: 'todo' | 'in_progress' | 'done';
}): Promise<void> {
  try {
    await updateDoc(doc(db, 'tasks', params.task.id), {
      status: params.status,
      completedAt: params.status === 'done' ? new Date().toISOString() : '',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `tasks/${params.task.id}`);
  }
}

export async function markTaskOverdueNotified(taskId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'tasks', taskId), {
      overdueNotified: true,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `tasks/${taskId}`);
  }
}

export async function saveAnnouncement(params: {
  actor: DirectoryProfile;
  existing?: Announcement | null;
  title: string;
  content: string;
  targetType: 'all' | 'teams' | 'users';
  targetTeamIds: string[];
  targetUserIds: string[];
  recipientUids: string[];
}): Promise<string> {
  const id = params.existing?.id || makeId('ann');
  const isNew = !params.existing;
  try {
    if (isNew) {
      await setDoc(doc(db, 'announcements', id), {
        id,
        title: params.title.trim().slice(0, 180),
        content: params.content.trim().slice(0, 3000),
        authorId: params.actor.uid,
        authorName: params.actor.displayName,
        targetType: params.targetType,
        targetTeamIds: params.targetTeamIds,
        targetUserIds: params.targetUserIds,
        isActive: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      for (const rUid of params.recipientUids) {
        if (rUid !== params.actor.uid) {
          await sendNotification({
            recipientId: rUid,
            type: 'announcement',
            title: `Annonce : ${params.title.trim().slice(0, 120)}`,
            message: params.content.trim().slice(0, 180),
            linkTab: 'messaging',
            referenceId: id,
          });
        }
      }
    } else {
      await updateDoc(doc(db, 'announcements', id), {
        title: params.title.trim().slice(0, 180),
        content: params.content.trim().slice(0, 3000),
        targetType: params.targetType,
        targetTeamIds: params.targetTeamIds,
        targetUserIds: params.targetUserIds,
        isActive: true,
        updatedAt: serverTimestamp(),
      });
    }
    return id;
  } catch (err) {
    handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, `announcements/${id}`);
  }
}

export async function deleteAnnouncement(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'announcements', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `announcements/${id}`);
  }
}

export async function saveConversation(params: {
  actor: DirectoryProfile;
  existing?: Conversation | null;
  name: string;
  type: 'team' | 'group' | 'direct';
  teamId: string;
  participantIds: string[];
}): Promise<string> {
  const id = params.existing?.id || makeId('conv');
  const isNew = !params.existing;
  const participants = Array.from(new Set([params.actor.uid, ...params.participantIds]));
  try {
    if (isNew) {
      await setDoc(doc(db, 'conversations', id), {
        id,
        name: params.name.trim().slice(0, 120),
        type: params.type,
        teamId: params.teamId,
        participantIds: participants,
        createdBy: params.actor.uid,
        lastMessagePreview: 'Nouvelle conversation ouverte.',
        lastMessageAt: serverTimestamp(),
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'conversations', id), {
        name: params.name.trim().slice(0, 120),
        participantIds: participants,
      });
    }
    return id;
  } catch (err) {
    handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, `conversations/${id}`);
  }
}

export async function sendChatMessage(params: {
  conversation: Conversation;
  actor: DirectoryProfile;
  content: string;
}): Promise<void> {
  const id = makeId('msg');
  const trimmed = params.content.trim().slice(0, 2500);
  try {
    await setDoc(doc(db, 'conversations', params.conversation.id, 'messages', id), {
      id,
      conversationId: params.conversation.id,
      senderId: params.actor.uid,
      senderName: params.actor.displayName,
      content: trimmed,
      createdAt: serverTimestamp(),
    });
    await updateDoc(doc(db, 'conversations', params.conversation.id), {
      lastMessagePreview: `${params.actor.firstName}: ${trimmed}`.slice(0, 200),
      lastMessageAt: serverTimestamp(),
    });
    for (const pUid of params.conversation.participantIds) {
      if (pUid !== params.actor.uid) {
        await sendNotification({
          recipientId: pUid,
          type: 'message',
          title: `Message dans ${params.conversation.name}`,
          message: `${params.actor.displayName} : ${trimmed.slice(0, 120)}`,
          linkTab: 'messaging',
          referenceId: params.conversation.id,
        });
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `conversations/${params.conversation.id}/messages/${id}`);
  }
}

export async function markNotificationRead(id: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', id), { read: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `notifications/${id}`);
  }
}

export async function saveAppSetting(params: {
  settingId: 'general' | 'reminders' | 'exports';
  actor: DirectoryProfile;
  data: GeneralSettingsData | ReminderSettingsData | ExportSettingsData;
}): Promise<void> {
  try {
    await setDoc(doc(db, 'appSettings', params.settingId), {
      id: params.settingId,
      data: params.data as unknown as Record<string, unknown>,
      updatedBy: params.actor.uid,
      updatedAt: serverTimestamp(),
    });
    await logAudit({
      actorId: params.actor.uid,
      actorName: params.actor.displayName,
      actionType: 'Modification paramètres',
      targetType: 'appSettings',
      targetId: params.settingId,
      targetLabel: params.settingId,
      details: 'Paramètres mis à jour et enregistrés.',
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `appSettings/${params.settingId}`);
  }
}

export async function recordExportHistory(params: {
  actor: DirectoryProfile;
  format: 'A' | 'B' | 'C';
  periodLabel: string;
  startDate: string;
  endDate: string;
  rowCount: number;
  deliveryMode: 'download' | 'email';
}): Promise<void> {
  const id = makeId('exp');
  try {
    await setDoc(doc(db, 'exports', id), {
      id,
      createdBy: params.actor.uid,
      createdByName: params.actor.displayName,
      format: params.format,
      periodLabel: params.periodLabel.slice(0, 120),
      startDate: params.startDate,
      endDate: params.endDate,
      rowCount: params.rowCount,
      deliveryMode: params.deliveryMode,
      createdAt: serverTimestamp(),
    });
    await logAudit({
      actorId: params.actor.uid,
      actorName: params.actor.displayName,
      actionType: 'Export Excel',
      targetType: 'exports',
      targetId: id,
      targetLabel: `Format ${params.format} (${params.periodLabel})`,
      details: `${params.rowCount} ligne(s), mode: ${params.deliveryMode}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `exports/${id}`);
  }
}

export async function saveUserOnboarding(params: {
  uid: string;
  tourCompleted: boolean;
  tourDismissed: boolean;
  lastStep: number;
  completedArticleIds: string[];
}): Promise<void> {
  try {
    await setDoc(doc(db, 'userOnboarding', params.uid), {
      uid: params.uid,
      tourCompleted: params.tourCompleted,
      tourDismissed: params.tourDismissed,
      lastStep: params.lastStep,
      completedArticleIds: params.completedArticleIds,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `userOnboarding/${params.uid}`);
  }
}

export async function saveHelpCategory(params: {
  category?: HelpCategory | null;
  title: string;
  description: string;
  order: number;
}): Promise<void> {
  const id = params.category?.id || makeId('hcat');
  try {
    if (!params.category) {
      await setDoc(doc(db, 'helpCategories', id), {
        id,
        title: params.title.trim().slice(0, 120),
        description: params.description.trim().slice(0, 300),
        order: params.order,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'helpCategories', id), {
        title: params.title.trim().slice(0, 120),
        description: params.description.trim().slice(0, 300),
        order: params.order,
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `helpCategories/${id}`);
  }
}

export async function saveHelpArticle(params: {
  article?: HelpArticle | null;
  categoryId: string;
  title: string;
  summary: string;
  steps: string[];
  tips: string;
  warnings: string;
  targetRoles: UserRole[];
  published: boolean;
  order: number;
}): Promise<void> {
  const id = params.article?.id || makeId('hart');
  try {
    if (!params.article) {
      await setDoc(doc(db, 'helpArticles', id), {
        id,
        categoryId: params.categoryId,
        title: params.title.trim().slice(0, 160),
        summary: params.summary.trim().slice(0, 400),
        steps: params.steps,
        tips: params.tips.trim().slice(0, 800),
        warnings: params.warnings.trim().slice(0, 800),
        targetRoles: params.targetRoles,
        published: params.published,
        order: params.order,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'helpArticles', id), {
        categoryId: params.categoryId,
        title: params.title.trim().slice(0, 160),
        summary: params.summary.trim().slice(0, 400),
        steps: params.steps,
        tips: params.tips.trim().slice(0, 800),
        warnings: params.warnings.trim().slice(0, 800),
        targetRoles: params.targetRoles,
        published: params.published,
        order: params.order,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `helpArticles/${id}`);
  }
}

export async function deleteHelpArticle(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'helpArticles', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `helpArticles/${id}`);
  }
}

export async function purgeExpiredActivities(params: {
  actor: DirectoryProfile;
  activitiesToPurge: Activity[];
  retentionDays: number;
}): Promise<number> {
  let deleted = 0;
  try {
    for (const act of params.activitiesToPurge) {
      await deleteDoc(doc(db, 'activities', act.id));
      deleted++;
    }
    await logAudit({
      actorId: params.actor.uid,
      actorName: params.actor.displayName,
      actionType: 'Purge RGPD contrôlée',
      targetType: 'activities',
      targetId: 'retention',
      targetLabel: `Rétention ${params.retentionDays} jours`,
      details: `${deleted} activité(s) expirée(s) supprimée(s) après confirmation.`,
    });
    return deleted;
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, 'activities');
  }
}

export async function seedDemoWorkspace(actor: DirectoryProfile): Promise<void> {
  try {
    // Création limitée (<= 10 docs) d'équipe, activités de démonstration et tâches clairement identifiées
    const demoTeamId = 'team_demo_paris';
    await setDoc(doc(db, 'teams', demoTeamId), {
      id: demoTeamId,
      name: 'Équipe Conseil Paris (Démo)',
      description: 'Équipe de démonstration pour tester les tableaux, objectifs et exports.',
      managerIds: [actor.uid],
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await setDoc(doc(db, 'conversations', `conv_${demoTeamId}`), {
      id: `conv_${demoTeamId}`,
      name: 'Équipe — Conseil Paris (Démo)',
      type: 'team',
      teamId: demoTeamId,
      participantIds: [actor.uid],
      createdBy: actor.uid,
      lastMessagePreview: 'Salon de démonstration prêt.',
      lastMessageAt: serverTimestamp(),
      createdAt: serverTimestamp(),
    });

    const today = new Date();
    const fmt = (offset: number) => {
      const d = new Date(today);
      d.setDate(today.getDate() + offset);
      return d.toISOString().slice(0, 10);
    };

    const demoActs = [
      {
        id: makeId('demo_act'),
        catId: 'cat_r1',
        catName: 'R1',
        title: '[Démo] R1 — Découverte patrimoniale M. Lefèvre',
        desc: 'Premier entretien structuré de découverte patrimoniale.',
        priority: 'normal' as const,
        status: 'validated' as const,
        date: fmt(-2),
      },
      {
        id: makeId('demo_act'),
        catId: 'cat_contrat',
        catName: 'Contrat',
        title: '[Démo] Contrat — Souscription assurance-vie Mme Bernard',
        desc: 'Dossier complet vérifié et validé.',
        priority: 'urgent' as const,
        status: 'validated' as const,
        date: fmt(-1),
      },
      {
        id: makeId('demo_act'),
        catId: 'cat_appel',
        catName: 'Appel',
        title: '[Démo] Appel — Prise de rendez-vous prospect Moreau',
        desc: 'Rendez-vous fixé pour la semaine prochaine.',
        priority: 'normal' as const,
        status: 'recorded' as const,
        date: fmt(0),
      },
    ];

    for (const a of demoActs) {
      await setDoc(doc(db, 'activities', a.id), {
        id: a.id,
        authorId: actor.uid,
        authorName: actor.displayName,
        teamIds: [demoTeamId],
        categoryId: a.catId,
        categoryName: a.catName,
        mode: 'structured',
        title: a.title,
        description: a.desc,
        formData: { Demonstration: 'Oui' },
        priority: a.priority,
        status: a.status,
        date: a.date,
        locked: false,
        lockedBy: '',
        attachmentCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const objId = makeId('demo_obj');
    await setDoc(doc(db, 'objectives', objId), {
      id: objId,
      title: '[Démo] Objectif hebdomadaire d’activités',
      type: 'individual',
      targetUserId: actor.uid,
      targetTeamId: '',
      metric: 'total_activities',
      categoryId: '',
      targetValue: 10,
      periodType: 'week',
      startDate: fmt(-5),
      endDate: fmt(5),
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const taskId = makeId('demo_task');
    await setDoc(doc(db, 'tasks', taskId), {
      id: taskId,
      title: '[Démo] Préparer le récapitulatif commercial hebdomadaire',
      description: 'Vérifier les activités saisies puis exporter le Format C depuis la page Excel.',
      assigneeId: actor.uid,
      assigneeName: actor.displayName,
      teamId: demoTeamId,
      priority: 'normal',
      status: 'todo',
      dueDate: fmt(2),
      createdBy: actor.uid,
      createdByName: actor.displayName,
      completedAt: '',
      overdueNotified: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await logAudit({
      actorId: actor.uid,
      actorName: actor.displayName,
      actionType: 'Création données de démonstration',
      targetType: 'system',
      targetId: demoTeamId,
      targetLabel: 'Jeu de démonstration Capfinances',
      details: 'Données de démonstration clairement identifiées créées à la demande.',
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'demo_seed');
  }
}

export async function fetchScopedCollections(profile: DirectoryProfile): Promise<{
  directory: DirectoryProfile[];
  teams: Team[];
  categories: ActivityCategory[];
  formFields: ActivityFormField[];
  activities: Activity[];
  objectives: Objective[];
  tasks: TaskItem[];
  announcements: Announcement[];
  conversations: Conversation[];
  auditLogs: AuditLog[];
  exports: ExportRecord[];
  helpCategories: HelpCategory[];
  helpArticles: HelpArticle[];
  generalSettings: GeneralSettingsData;
  reminderSettings: ReminderSettingsData;
  exportSettings: ExportSettingsData;
}> {
  const isAdminRole = profile.role === 'super_admin' || profile.role === 'admin';
  const canViewAll = isAdminRole || profile.permissions.canViewAllTeams;

  try {
    const [dirSnap, catSnap, fldSnap, hCatSnap, hArtSnap, genSnap, remSnap, expSetSnap] =
      await Promise.all([
        getDocs(
          isAdminRole || profile.permissions.canManageUsers
            ? query(collection(db, 'directory'), limit(200))
            : query(collection(db, 'directory'), where('status', '==', 'active'), limit(200))
        ),
        getDocs(query(collection(db, 'activityCategories'), orderBy('order', 'asc'), limit(50))),
        getDocs(query(collection(db, 'activityFormFields'), orderBy('order', 'asc'), limit(200))),
        getDocs(query(collection(db, 'helpCategories'), orderBy('order', 'asc'), limit(30))),
        isAdminRole || profile.permissions.canManageHelp
          ? getDocs(query(collection(db, 'helpArticles'), orderBy('order', 'asc'), limit(100)))
          : getDocs(
              query(
                collection(db, 'helpArticles'),
                where('published', '==', true),
                where('targetRoles', 'array-contains', profile.role),
                limit(100)
              )
            ),
        getDoc(doc(db, 'appSettings', 'general')),
        getDoc(doc(db, 'appSettings', 'reminders')),
        getDoc(doc(db, 'appSettings', 'exports')),
      ]);

    const directory = dirSnap.docs.map((d) => d.data() as DirectoryProfile);
    const categories = catSnap.docs.map((d) => d.data() as ActivityCategory);
    const formFields = fldSnap.docs.map((d) => d.data() as ActivityFormField);
    const helpCategories = hCatSnap.docs.map((d) => d.data() as HelpCategory);
    const helpArticles = hArtSnap.docs
      .map((d) => d.data() as HelpArticle)
      .sort((a, b) => a.order - b.order);

    let teams: Team[] = [];
    if (canViewAll) {
      const tSnap = await getDocs(query(collection(db, 'teams'), limit(100)));
      teams = tSnap.docs.map((d) => d.data() as Team);
    } else if (profile.teamIds.length > 0) {
      const tSnap = await getDocs(
        query(collection(db, 'teams'), where('id', 'in', profile.teamIds.slice(0, 10)), limit(20))
      );
      teams = tSnap.docs.map((d) => d.data() as Team);
    }

    let activities: Activity[] = [];
    if (canViewAll) {
      const aSnap = await getDocs(
        query(collection(db, 'activities'), orderBy('date', 'desc'), limit(300))
      );
      activities = aSnap.docs.map((d) => d.data() as Activity);
    } else {
      const ownSnap = await getDocs(
        query(collection(db, 'activities'), where('authorId', '==', profile.uid), limit(200))
      );
      const map = new Map<string, Activity>();
      ownSnap.docs.forEach((d) => map.set(d.id, d.data() as Activity));
      if (profile.teamIds.length > 0) {
        const teamSnap = await getDocs(
          query(
            collection(db, 'activities'),
            where('teamIds', 'array-contains-any', profile.teamIds.slice(0, 10)),
            limit(200)
          )
        );
        teamSnap.docs.forEach((d) => map.set(d.id, d.data() as Activity));
      }
      activities = Array.from(map.values()).sort((a, b) => b.date.localeCompare(a.date));
    }

    let objectives: Objective[] = [];
    if (canViewAll) {
      const oSnap = await getDocs(query(collection(db, 'objectives'), limit(100)));
      objectives = oSnap.docs.map((d) => d.data() as Objective);
    } else {
      const oMap = new Map<string, Objective>();
      const indSnap = await getDocs(
        query(collection(db, 'objectives'), where('targetUserId', '==', profile.uid), limit(50))
      );
      indSnap.docs.forEach((d) => oMap.set(d.id, d.data() as Objective));
      if (profile.teamIds.length > 0) {
        const tmSnap = await getDocs(
          query(
            collection(db, 'objectives'),
            where('type', '==', 'team'),
            where('targetTeamId', 'in', profile.teamIds.slice(0, 10)),
            limit(50)
          )
        );
        tmSnap.docs.forEach((d) => oMap.set(d.id, d.data() as Objective));
      }
      objectives = Array.from(oMap.values());
    }

    let tasks: TaskItem[] = [];
    if (isAdminRole || profile.permissions.canCreateTasks) {
      const tkSnap = await getDocs(query(collection(db, 'tasks'), limit(200)));
      tasks = tkSnap.docs.map((d) => d.data() as TaskItem);
    } else {
      const tMap = new Map<string, TaskItem>();
      const myTk = await getDocs(
        query(collection(db, 'tasks'), where('assigneeId', '==', profile.uid), limit(100))
      );
      myTk.docs.forEach((d) => tMap.set(d.id, d.data() as TaskItem));
      if (profile.teamIds.length > 0) {
        const teamTk = await getDocs(
          query(collection(db, 'tasks'), where('teamId', 'in', profile.teamIds.slice(0, 10)), limit(100))
        );
        teamTk.docs.forEach((d) => tMap.set(d.id, d.data() as TaskItem));
      }
      tasks = Array.from(tMap.values());
    }

    let announcements: Announcement[] = [];
    if (isAdminRole) {
      const anSnap = await getDocs(query(collection(db, 'announcements'), limit(50)));
      announcements = anSnap.docs.map((d) => d.data() as Announcement);
    } else {
      const anMap = new Map<string, Announcement>();
      const allAn = await getDocs(
        query(
          collection(db, 'announcements'),
          where('isActive', '==', true),
          where('targetType', '==', 'all'),
          limit(30)
        )
      );
      allAn.docs.forEach((d) => anMap.set(d.id, d.data() as Announcement));
      const userAn = await getDocs(
        query(
          collection(db, 'announcements'),
          where('isActive', '==', true),
          where('targetUserIds', 'array-contains', profile.uid),
          limit(30)
        )
      );
      userAn.docs.forEach((d) => anMap.set(d.id, d.data() as Announcement));
      if (profile.teamIds.length > 0) {
        const teamAn = await getDocs(
          query(
            collection(db, 'announcements'),
            where('isActive', '==', true),
            where('targetTeamIds', 'array-contains-any', profile.teamIds.slice(0, 10)),
            limit(30)
          )
        );
        teamAn.docs.forEach((d) => anMap.set(d.id, d.data() as Announcement));
      }
      announcements = Array.from(anMap.values());
    }

    let conversations: Conversation[] = [];
    if (isAdminRole) {
      const cSnap = await getDocs(query(collection(db, 'conversations'), limit(100)));
      conversations = cSnap.docs.map((d) => d.data() as Conversation);
    } else {
      const cSnap = await getDocs(
        query(
          collection(db, 'conversations'),
          where('participantIds', 'array-contains', profile.uid),
          limit(100)
        )
      );
      conversations = cSnap.docs.map((d) => d.data() as Conversation);
    }

    let auditLogs: AuditLog[] = [];
    if (isAdminRole || profile.permissions.canViewAudit) {
      const audSnap = await getDocs(
        query(collection(db, 'auditLogs'), orderBy('createdAt', 'desc'), limit(200))
      );
      auditLogs = audSnap.docs.map((d) => d.data() as AuditLog);
    }

    let exports: ExportRecord[] = [];
    if (isAdminRole || profile.permissions.canExportExcel) {
      const exSnap = await getDocs(
        query(collection(db, 'exports'), orderBy('createdAt', 'desc'), limit(50))
      );
      exports = exSnap.docs.map((d) => d.data() as ExportRecord);
    }

    return {
      directory,
      teams,
      categories,
      formFields,
      activities,
      objectives,
      tasks,
      announcements,
      conversations,
      auditLogs,
      exports,
      helpCategories,
      helpArticles,
      generalSettings: genSnap.exists()
        ? (genSnap.data().data as GeneralSettingsData)
        : DEFAULT_GENERAL_SETTINGS,
      reminderSettings: remSnap.exists()
        ? (remSnap.data().data as ReminderSettingsData)
        : DEFAULT_REMINDER_SETTINGS,
      exportSettings: expSetSnap.exists()
        ? (expSetSnap.data().data as ExportSettingsData)
        : DEFAULT_EXPORT_SETTINGS,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'workspace');
  }
}

export async function loadPrivateEmailsForAdmin(): Promise<Record<string, ProfilePrivate>> {
  try {
    const snap = await getDocs(query(collection(db, 'profilesPrivate'), limit(200)));
    const map: Record<string, ProfilePrivate> = {};
    snap.docs.forEach((d) => {
      const data = d.data() as ProfilePrivate;
      map[data.uid] = data;
    });
    return map;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'profilesPrivate');
  }
}

export async function loadOwnOnboarding(uid: string): Promise<UserOnboarding> {
  try {
    const snap = await getDoc(doc(db, 'userOnboarding', uid));
    if (snap.exists()) {
      return snap.data() as UserOnboarding;
    }
    return {
      uid,
      tourCompleted: false,
      tourDismissed: false,
      lastStep: 0,
      completedArticleIds: [],
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `userOnboarding/${uid}`);
  }
}
