import React, { useState } from 'react';
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from 'firebase/auth';
import { Clock, KeyRound, Lock, LogOut, Mail, ShieldCheck, UserPlus } from 'lucide-react';
import { auth, googleAuthProvider } from '../lib/firebase';
import { registerOrLoadProfile } from '../services/firestoreService';
import type { DirectoryProfile } from '../types/capfinances';
import { PWAInstallButton } from './PWAInstallButton';

interface AuthGateProps {
  currentUserEmail: string | null;
  profile: DirectoryProfile | null;
  onAuthenticated: (profile: DirectoryProfile) => void;
}

export const AuthGate: React.FC<AuthGateProps> = ({
  currentUserEmail,
  profile,
  onAuthenticated,
}) => {
  const [mode, setMode] = useState<'login' | 'register' | 'reset'>('login');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  // Si connecté avec un e-mail non vérifié
  if (currentUserEmail && !profile && auth.currentUser && !auth.currentUser.emailVerified) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-6">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-8 space-y-5">
          <div className="flex items-center justify-between">
            <span className="font-display text-xl font-bold text-slate-900">Capfinances</span>
            <span className="text-xs font-medium text-amber-700">Vérification requise</span>
          </div>
          <div className="space-y-2">
            <h1 className="text-lg font-semibold text-slate-900">Confirmez votre adresse e-mail</h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              Un lien de confirmation a été envoyé à <strong>{currentUserEmail}</strong>. Cliquez sur ce lien puis reconnectez-vous pour accéder à Capfinances.
            </p>
          </div>
          <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-3">
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setError('');
                setInfo('');
                try {
                  if (auth.currentUser) {
                    await sendEmailVerification(auth.currentUser);
                    setInfo('E-mail de vérification renvoyé.');
                  }
                } catch (err: unknown) {
                  setError(err instanceof Error ? err.message : 'Impossible de renvoyer l’e-mail.');
                } finally {
                  setBusy(false);
                }
              }}
              className="text-xs font-medium text-blue-700 hover:underline"
            >
              Renvoyer le lien
            </button>
            <button
              type="button"
              onClick={() => void signOut(auth)}
              className="inline-flex items-center gap-1.5 text-xs text-slate-700 hover:text-slate-900 font-medium"
            >
              <LogOut className="w-3.5 h-3.5" />
              Se déconnecter
            </button>
          </div>
          {info && <p className="text-xs text-emerald-700">{info}</p>}
          {error && <p className="text-xs text-red-700">{error}</p>}
        </div>
      </div>
    );
  }

  // Si connecté mais en attente, désactivé ou refusé
  if (profile && profile.status !== 'active') {
    const statusMap = {
      pending: {
        title: 'Compte en attente de validation',
        desc: 'Votre demande d’accès a bien été enregistrée. Romain ou un administrateur autorisé doit valider votre inscription avant de débloquer l’espace interne Capfinances.',
        badge: 'En attente d’approbation',
      },
      disabled: {
        title: 'Compte temporairement désactivé',
        desc: 'Votre accès à l’espace interne Capfinances a été suspendu par un administrateur. Contactez Romain pour le réactiver.',
        badge: 'Compte désactivé',
      },
      refused: {
        title: 'Demande d’accès refusée',
        desc: 'Votre demande d’inscription n’a pas été retenue par l’administration Capfinances.',
        badge: 'Accès refusé',
      },
    };
    const stateInfo = statusMap[profile.status];

    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-6">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-8 space-y-5">
          <div className="flex items-center justify-between">
            <span className="font-display text-xl font-bold text-slate-900">Capfinances</span>
            <span className="text-xs font-medium text-amber-700">{stateInfo.badge}</span>
          </div>
          <div className="w-11 h-11 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-700">
            <Clock className="w-5 h-5" />
          </div>
          <div className="space-y-2">
            <h1 className="text-lg font-semibold text-slate-900">{stateInfo.title}</h1>
            <p className="text-sm text-slate-600 leading-relaxed">{stateInfo.desc}</p>
          </div>
          <div className="pt-2 border-t border-slate-100 text-xs text-slate-500 flex items-center justify-between">
            <span>Compte : {profile.displayName} ({currentUserEmail})</span>
            <button
              type="button"
              onClick={() => void signOut(auth)}
              className="inline-flex items-center gap-1.5 text-slate-700 hover:text-slate-900 font-medium"
            >
              <LogOut className="w-3.5 h-3.5" />
              Se déconnecter
            </button>
          </div>
        </div>
      </div>
    );
  }

  const handleGoogleSignIn = async (isRegistering: boolean) => {
    setError('');
    setInfo('');
    if (isRegistering && (!firstName.trim() || !lastName.trim() || !username.trim())) {
      setError('Veuillez renseigner votre prénom, nom et identifiant avant de continuer avec Google.');
      return;
    }
    setBusy(true);
    try {
      const cred = await signInWithPopup(auth, googleAuthProvider);
      const u = cred.user;
      const parts = (u.displayName || '').trim().split(/\s+/);
      const fName = firstName.trim() || parts[0] || 'Utilisateur';
      const lName = lastName.trim() || parts.slice(1).join(' ') || 'Capfinances';
      const uname = username.trim() || (u.email ? u.email.split('@')[0] : 'membre');
      const { directory } = await registerOrLoadProfile({
        uid: u.uid,
        email: u.email || '',
        firstName: fName,
        lastName: lName,
        username: uname,
      });
      onAuthenticated(directory);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('popup-closed-by-user')) {
        setError('La fenêtre de connexion Google a été fermée avant la fin.');
      } else {
        setError(`Impossible de se connecter avec Google : ${msg}`);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    if (!email.trim() || !password) {
      setError('Veuillez saisir votre adresse e-mail et votre mot de passe.');
      return;
    }
    setBusy(true);
    try {
      const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
      if (!cred.user.emailVerified) {
        await sendEmailVerification(cred.user);
        setInfo('Un lien de vérification vient d’être envoyé à votre adresse e-mail. Veuillez le confirmer puis vous reconnecter.');
        await signOut(auth);
        setBusy(false);
        return;
      }
      const parts = (cred.user.displayName || '').trim().split(/\s+/);
      const { directory } = await registerOrLoadProfile({
        uid: cred.user.uid,
        email: cred.user.email || email.trim(),
        firstName: parts[0] || 'Utilisateur',
        lastName: parts.slice(1).join(' ') || 'Capfinances',
        username: (cred.user.email || email).split('@')[0],
      });
      onAuthenticated(directory);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('operation-not-allowed')) {
        setError("La connexion par e-mail/mot de passe n'est pas activée dans la console Firebase. Utilisez le bouton « Se connecter avec Google » ou activez le fournisseur E-mail/Mot de passe dans Firebase Console > Authentication.");
      } else {
        setError('Identifiants invalides ou compte introuvable. Vérifiez votre saisie ou utilisez Google.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleEmailRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    if (!firstName.trim() || !lastName.trim() || !username.trim() || !email.trim()) {
      setError('Tous les champs d’identité sont obligatoires.');
      return;
    }
    if (password.length < 8) {
      setError('Le mot de passe doit contenir au moins 8 caractères.');
      return;
    }
    if (password !== confirmPassword) {
      setError('La confirmation du mot de passe ne correspond pas.');
      return;
    }
    setBusy(true);
    try {
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      await updateProfile(cred.user, {
        displayName: `${firstName.trim()} ${lastName.trim()}`,
      });
      await sendEmailVerification(cred.user);
      setInfo('Compte créé ! Vérifiez votre boîte mail (lien de confirmation) puis connectez-vous : votre compte sera soumis à la validation de Romain.');
      await signOut(auth);
      setMode('login');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('operation-not-allowed')) {
        setError("L'inscription par e-mail/mot de passe nécessite l'activation du fournisseur « E-mail/Mot de passe » dans Firebase Console > Authentication. Vous pouvez utiliser « S'inscrire avec Google » immédiatement ci-dessous.");
      } else {
        setError(`Impossible de créer le compte : ${msg}`);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    if (!email.trim()) {
      setError('Veuillez saisir votre adresse e-mail.');
      return;
    }
    setBusy(true);
    try {
      await sendPasswordResetEmail(auth, email.trim());
      setInfo('Un e-mail de réinitialisation du mot de passe a été envoyé si ce compte existe.');
      setMode('login');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la réinitialisation.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-between p-6">
      <header className="max-w-6xl w-full mx-auto flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-slate-900 text-white font-display font-bold flex items-center justify-center text-lg">
            C
          </div>
          <span className="font-display text-lg font-bold tracking-tight text-slate-900">
            Capfinances
          </span>
        </div>
        <PWAInstallButton />
      </header>

      <main className="max-w-5xl w-full mx-auto my-8 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
        <div className="lg:col-span-6 space-y-6">
          <p className="text-xs font-medium text-blue-700 tracking-wide">
            Plateforme interne privée · Accès réservé
          </p>
          <h1 className="font-display text-3xl lg:text-4xl font-bold text-slate-900 leading-tight">
            Toute l’activité commerciale Capfinances sur un espace simple et unifié
          </h1>
          <p className="text-base text-slate-600 leading-relaxed max-w-xl">
            Enregistrez vos activités en quelques secondes, suivez vos objectifs, collaborez par équipe, pilotez vos tâches et générez vos tableaux Excel prêts pour la direction.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
              <p className="text-sm font-semibold text-slate-900">Accès contrôlé</p>
              <p className="text-xs text-slate-500">
                Chaque nouveau compte est validé manuellement par Romain ou un administrateur.
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
              <p className="text-sm font-semibold text-slate-900">Guidé pas à pas</p>
              <p className="text-xs text-slate-500">
                Tutoriel de prise en main et centre d’aide complet intégré dès la première connexion.
              </p>
            </div>
          </div>
        </div>

        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
                setInfo('');
              }}
              className={`flex-1 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                mode === 'login' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Connexion
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError('');
                setInfo('');
              }}
              className={`flex-1 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                mode === 'register' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Demander un accès
            </button>
          </div>

          {error && (
            <div className="rounded-lg bg-red-50 border border-red-200 p-3 text-xs text-red-800 leading-relaxed">
              {error}
            </div>
          )}

          {info && (
            <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-800 leading-relaxed">
              {info}
            </div>
          )}

          {mode === 'login' && (
            <div className="space-y-5">
              <button
                type="button"
                disabled={busy}
                onClick={() => handleGoogleSignIn(false)}
                className="w-full inline-flex items-center justify-center gap-3 px-4 py-2.5 bg-slate-900 text-white text-sm font-medium rounded-lg hover:bg-slate-800 transition-colors disabled:opacity-50"
              >
                <ShieldCheck className="w-4 h-4 text-blue-400" />
                Se connecter avec Google (Recommandé)
              </button>

              <div className="relative flex items-center py-1">
                <div className="flex-grow border-t border-slate-200" />
                <span className="shrink mx-3 text-xs text-slate-400">ou par e-mail</span>
                <div className="flex-grow border-t border-slate-200" />
              </div>

              <form onSubmit={handleEmailLogin} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Adresse e-mail professionnelle
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="nom@capfinances.fr"
                      className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-medium text-slate-700">Mot de passe</label>
                    <button
                      type="button"
                      onClick={() => setMode('reset')}
                      className="text-xs text-blue-700 hover:underline"
                    >
                      Mot de passe oublié ?
                    </button>
                  </div>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                    <input
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-2.5 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-50"
                >
                  {busy ? 'Connexion en cours…' : 'Se connecter'}
                </button>
              </form>
            </div>
          )}

          {mode === 'register' && (
            <form onSubmit={handleEmailRegister} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Prénom</label>
                  <input
                    type="text"
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    placeholder="Claire"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Nom</label>
                  <input
                    type="text"
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    placeholder="Moreau"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:border-blue-600 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Identifiant</label>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="c.moreau"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Adresse e-mail</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="c.moreau@capfinances.fr"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Mot de passe</label>
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="8 caractères min."
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Confirmation</label>
                  <input
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Confirmer"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:border-blue-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="pt-1 space-y-2.5">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleGoogleSignIn(true)}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 bg-slate-900 text-white text-sm font-medium rounded-lg hover:bg-slate-800 transition-colors disabled:opacity-50"
                >
                  <UserPlus className="w-4 h-4 text-blue-400" />
                  S’inscrire avec Google (compte placé en attente)
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-2 border border-slate-200 text-slate-700 text-xs font-medium rounded-lg hover:bg-slate-50 transition-colors disabled:opacity-50"
                >
                  Créer un compte avec mot de passe
                </button>
              </div>
            </form>
          )}

          {mode === 'reset' && (
            <form onSubmit={handleResetPassword} className="space-y-4">
              <div className="flex items-center gap-2 text-slate-800">
                <KeyRound className="w-4 h-4 text-blue-600" />
                <h2 className="text-sm font-semibold">Réinitialiser mon mot de passe</h2>
              </div>
              <p className="text-xs text-slate-500">
                Saisissez votre adresse e-mail pour recevoir un lien sécurisé de réinitialisation.
              </p>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nom@capfinances.fr"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:border-blue-600 focus:outline-none"
              />
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setMode('login')}
                  className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900"
                >
                  Retour
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="flex-1 py-2 bg-blue-600 text-white text-xs font-medium rounded-lg hover:bg-blue-700 transition-colors"
                >
                  Envoyer le lien
                </button>
              </div>
            </form>
          )}
        </div>
      </main>

      <footer className="max-w-6xl w-full mx-auto text-xs text-slate-400 flex flex-wrap items-center justify-between gap-2">
        <span>Capfinances · Espace interne privé</span>
        <span>Données protégées conformément au RGPD</span>
      </footer>
    </div>
  );
};
