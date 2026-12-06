# Spécification de Sécurité Firestore — Capfinances

## 1. Invariants de données

1. **Isolation des comptes en attente** : Un utilisateur dont le statut dans `directory/{uid}` est `pending`, `disabled` ou `refused` ne peut jamais lire ou écrire dans les collections internes (`activities`, `teams`, `tasks`, `conversations`, `objectives`, `announcements`, `exports`, `auditLogs`).
2. **Séparation PII** : Les adresses e-mail, identifiants et téléphones sont isolés dans `profilesPrivate/{uid}` et ne sont lisibles que par le propriétaire (`uid == request.auth.uid`) ou un administrateur.
3. **Protection du rôle principal (Romain)** : Aucun administrateur désigné ne peut rétrograder, désactiver ou modifier les droits de Romain (`super_admin`), ni créer/supprimer d'autres administrateurs sans être `super_admin`.
4. **Verrouillage des activités** : Un collaborateur ne peut modifier ou supprimer que ses propres activités non verrouillées (`locked == false`). Une fois verrouillée par Romain/Admin, seul un admin peut modifier ou déverrouiller l'activité.
5. **Cloisonnement par équipe** : Un utilisateur non administrateur ne peut consulter que ses propres activités ou celles des équipes auxquelles il appartient, ainsi que les salons dont il est participant.
6. **Journal d'audit immuable** : Les entrées `auditLogs` ne peuvent jamais être modifiées ni supprimées par le client.
7. **Intégrité temporelle et validation stricte** : Chaque création impose `createdAt == request.time`, chaque mise à jour impose `updatedAt == request.time`, des limites de taille sur chaque chaîne/tableau et une liste fermée de clés (`hasOnly`).

## 2. Les 12 charges utiles hostiles ("Dirty Dozen")

1. **Escalade de privilèges à l'inscription** : `{ uid: "u2", role: "super_admin", status: "active", ... }` -> Refusé (`PERMISSION_DENIED`).
2. **Usurpation d'auteur sur activité** : `{ authorId: "romain_uid", title: "Fausse activité", ... }` par un collaborateur -> Refusé.
3. **Modification d'une activité verrouillée par son auteur** : `updateDoc(activity, { title: "Modif après verrou" })` quand `locked == true` -> Refusé.
4. **Champ fantôme ("Shadow Update")** : `{ title: "RDV", shadowAdminFlag: true }` -> Refusé par `hasOnly()`.
5. **Lecture de PII d'un collègue** : `getDoc(doc(db, "profilesPrivate", "autre_uid"))` par un collaborateur -> Refusé.
6. **Lecture d'activité d'une autre équipe** : `list` sur `activities` sans filtre d'équipe/auteur par un collaborateur -> Refusé.
7. **Modification d'un log d'audit** : `updateDoc(doc(db, "auditLogs", "log1"), { actionType: "effacé" })` -> Refusé.
8. **Suppression d'un compte super_admin par un admin désigné** : `updateDoc(doc(db, "directory", "superAdminUid"), { status: "disabled" })` -> Refusé.
9. **ID empoisonné (1.5 Ko)** : `setDoc(doc(db, "activities", "a".repeat(1500)), ...)` -> Refusé par `isValidId()`.
10. **Horodatage falsifié** : `{ createdAt: new Date("2020-01-01") }` -> Refusé par `createdAt == request.time`.
11. **Création de tâche par un collaborateur sans permission** : `setDoc(doc(db, "tasks", "t1"), ...)` -> Refusé.
12. **Pièce jointe avec type MIME interdit** : `{ mimeType: "application/x-msdownload", ... }` -> Refusé.
