import React, { useEffect, useMemo, useState } from 'react';
import { collection, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import { Megaphone, MessageSquare, Plus, Send, Trash2, Users, X } from 'lucide-react';
import { OperationType, db, handleFirestoreError } from '../lib/firebase';
import {
  deleteAnnouncement,
  saveAnnouncement,
  saveConversation,
  sendChatMessage,
} from '../services/firestoreService';
import type {
  Announcement,
  ChatMessage,
  Conversation,
  DirectoryProfile,
  Team,
} from '../types/capfinances';

interface MessagingPageProps {
  profile: DirectoryProfile;
  directory: DirectoryProfile[];
  teams: Team[];
  announcements: Announcement[];
  conversations: Conversation[];
  onRefresh: () => Promise<void>;
}

export const MessagingPage: React.FC<MessagingPageProps> = ({
  profile,
  directory,
  teams,
  announcements,
  conversations,
  onRefresh,
}) => {
  const isAdmin = profile.role === 'super_admin' || profile.role === 'admin';
  const canAnnounce = isAdmin || profile.permissions.canPublishAnnouncements;

  const [selectedConvId, setSelectedConvId] = useState<string>(conversations[0]?.id || '');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');

  // Modal nouveau salon / DM
  const [showNewConv, setShowNewConv] = useState(false);
  const [convType, setConvType] = useState<'direct' | 'group'>('direct');
  const [convName, setConvName] = useState('');
  const [convParticipants, setConvParticipants] = useState<string[]>([]);

  // Modal annonce
  const [showAnnModal, setShowAnnModal] = useState(false);
  const [annTitle, setAnnTitle] = useState('');
  const [annContent, setAnnContent] = useState('');
  const [annTargetType, setAnnTargetType] = useState<'all' | 'teams' | 'users'>('all');
  const [annTeams, setAnnTeams] = useState<string[]>([]);
  const [annUsers, setAnnUsers] = useState<string[]>([]);
  const [errorMsg, setErrorMsg] = useState('');

  const activeUsers = useMemo(
    () => directory.filter((u) => u.status === 'active' && u.uid !== profile.uid),
    [directory, profile.uid]
  );

  const selectedConv = useMemo(
    () => conversations.find((c) => c.id === selectedConvId) || conversations[0] || null,
    [conversations, selectedConvId]
  );

  useEffect(() => {
    if (!selectedConv?.id) {
      setMessages([]);
      return;
    }
    const path = `conversations/${selectedConv.id}/messages`;
    const q = query(collection(db, path), orderBy('createdAt', 'asc'), limit(100));
    const unsub = onSnapshot(
      q,
      (snap) => {
        setMessages(snap.docs.map((d) => d.data() as ChatMessage));
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, path);
      }
    );
    return unsub;
  }, [selectedConv?.id]);

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedConv || !draft.trim()) return;
    setErrorMsg('');
    const text = draft.trim();
    setDraft('');
    try {
      await sendChatMessage({ conversation: selectedConv, actor: profile, content: text });
    } catch (err: unknown) {
      setDraft(text);
      setErrorMsg(err instanceof Error ? err.message : 'Impossible d’envoyer le message.');
    }
  };

  const handleCreateConv = async (e: React.FormEvent) => {
    e.preventDefault();
    if (convParticipants.length === 0) {
      setErrorMsg('Sélectionnez au moins un participant.');
      return;
    }
    setErrorMsg('');
    const label =
      convType === 'direct'
        ? activeUsers.find((u) => u.uid === convParticipants[0])?.displayName || 'Message privé'
        : convName.trim() || 'Salon interne';
    try {
      const newId = await saveConversation({
        actor: profile,
        name: label,
        type: convType,
        teamId: '',
        participantIds: convParticipants,
      });
      setShowNewConv(false);
      setConvName('');
      setConvParticipants([]);
      await onRefresh();
      setSelectedConvId(newId);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Impossible de créer la conversation.');
    }
  };

  const handleCreateAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!annTitle.trim() || !annContent.trim()) return;
    setErrorMsg('');
    const allActive = directory.filter((u) => u.status === 'active');
    let recipients: string[] = [];
    if (annTargetType === 'all') recipients = allActive.map((u) => u.uid);
    else if (annTargetType === 'teams') {
      if (annTeams.length === 0) {
        setErrorMsg('Sélectionnez au moins une équipe destinataire.');
        return;
      }
      recipients = allActive
        .filter((u) => u.teamIds.some((tid) => annTeams.includes(tid)))
        .map((u) => u.uid);
    } else {
      if (annUsers.length === 0) {
        setErrorMsg('Sélectionnez au moins un collaborateur destinataire.');
        return;
      }
      recipients = annUsers;
    }

    try {
      await saveAnnouncement({
        actor: profile,
        title: annTitle,
        content: annContent,
        targetType: annTargetType,
        targetTeamIds: annTeams,
        targetUserIds: annUsers,
        recipientUids: recipients,
      });
      setShowAnnModal(false);
      setAnnTitle('');
      setAnnContent('');
      await onRefresh();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Impossible de publier l’annonce.');
    }
  };

  return (
    <div className="space-y-5">
      {errorMsg && (
        <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-2.5 text-xs text-red-900 flex items-center justify-between">
          <span>{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg('')} className="hover:underline">
            Fermer
          </button>
        </div>
      )}
      {/* Annonces actives */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Megaphone className="w-4 h-4 text-blue-600" />
            <h2 className="text-sm font-semibold text-slate-900">Annonces actives</h2>
          </div>
          {canAnnounce && (
            <button
              type="button"
              onClick={() => setShowAnnModal(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-900 text-white text-xs font-medium rounded-lg hover:bg-slate-800"
            >
              <Plus className="w-3.5 h-3.5" />
              Publier une annonce
            </button>
          )}
        </div>

        {announcements.filter((a) => a.isActive).length === 0 ? (
          <p className="text-xs text-slate-500">Aucune annonce active en ce moment.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {announcements
              .filter((a) => a.isActive)
              .map((ann) => (
                <div key={ann.id} className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs font-semibold text-slate-900">{ann.title}</p>
                    {canAnnounce && (
                      <button
                        type="button"
                        onClick={async () => {
                          setErrorMsg('');
                          try {
                            await deleteAnnouncement(ann.id);
                            await onRefresh();
                          } catch (err: unknown) {
                            setErrorMsg(
                              err instanceof Error ? err.message : 'Impossible de supprimer cette annonce.'
                            );
                          }
                        }}
                        className="text-slate-400 hover:text-red-600"
                        title="Supprimer cette annonce"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <p className="text-xs text-slate-600 whitespace-pre-wrap">{ann.content}</p>
                  <p className="text-[11px] text-slate-400">Par {ann.authorName}</p>
                </div>
              ))}
          </div>
        )}
      </div>

      {/* Messagerie (Salons & Messages privés) */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 min-h-[460px]">
        <div className="lg:col-span-4 border-r border-slate-200 flex flex-col">
          <div className="p-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-blue-600" />
              Conversations
            </h2>
            <button
              type="button"
              onClick={() => setShowNewConv(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-blue-600 text-white rounded-lg hover:bg-blue-700"
            >
              <Plus className="w-3.5 h-3.5" />
              Nouveau
            </button>
          </div>
          <div className="divide-y divide-slate-100 overflow-y-auto flex-1">
            {conversations.length === 0 ? (
              <p className="p-6 text-xs text-slate-400 text-center">
                Aucune conversation ouverte.
              </p>
            ) : (
              conversations.map((c) => {
                const active = selectedConv?.id === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSelectedConvId(c.id)}
                    className={`w-full text-left p-3.5 hover:bg-slate-50 transition-colors ${
                      active ? 'bg-blue-50/70' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-slate-900 truncate">{c.name}</p>
                      <span className="text-[10px] text-slate-400 shrink-0">
                        {c.type === 'team' ? 'Équipe' : c.type === 'group' ? 'Salon' : 'Privé'}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 truncate mt-0.5">
                      {c.lastMessagePreview}
                    </p>
                  </button>
                );
              })
            )}
          </div>
        </div>

        <div className="lg:col-span-8 flex flex-col">
          {selectedConv ? (
            <>
              <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                <div>
                  <p className="text-sm font-semibold text-slate-900">{selectedConv.name}</p>
                  <p className="text-[11px] text-slate-500 flex items-center gap-1">
                    <Users className="w-3 h-3" />
                    {selectedConv.participantIds.length} participant(s)
                  </p>
                </div>
              </div>

              <div className="flex-1 p-5 space-y-3 overflow-y-auto max-h-[360px] bg-slate-50/50">
                {messages.length === 0 ? (
                  <p className="text-xs text-slate-400 text-center py-8">
                    Aucun message dans cette conversation. Démarrez l’échange ci-dessous.
                  </p>
                ) : (
                  messages.map((m) => {
                    const mine = m.senderId === profile.uid;
                    return (
                      <div
                        key={m.id}
                        className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}
                      >
                        <span className="text-[10px] text-slate-400 mb-0.5">{m.senderName}</span>
                        <div
                          className={`max-w-[78%] px-3.5 py-2 rounded-xl text-xs leading-relaxed ${
                            mine
                              ? 'bg-slate-900 text-white'
                              : 'bg-white border border-slate-200 text-slate-800'
                          }`}
                        >
                          {m.content}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              <form onSubmit={handleSendMessage} className="p-3 border-t border-slate-200 flex gap-2 bg-white">
                <input
                  type="text"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder="Écrire un message…"
                  className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-lg focus:border-blue-600 focus:outline-none"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 text-white text-xs font-medium rounded-lg hover:bg-blue-700"
                >
                  <Send className="w-3.5 h-3.5" />
                  Envoyer
                </button>
              </form>
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center p-8 text-xs text-slate-400">
              Sélectionnez ou créez une conversation pour échanger.
            </div>
          )}
        </div>
      </div>

      {/* Modal Nouvelle conversation */}
      {showNewConv && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">Démarrer une conversation</h3>
              <button type="button" onClick={() => setShowNewConv(false)} className="p-1 text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateConv} className="space-y-3">
              {isAdmin && (
                <div className="flex gap-1 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setConvType('direct')}
                    className={`flex-1 py-1.5 text-xs font-medium rounded ${
                      convType === 'direct' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    Message privé
                  </button>
                  <button
                    type="button"
                    onClick={() => setConvType('group')}
                    className={`flex-1 py-1.5 text-xs font-medium rounded ${
                      convType === 'group' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    Nouveau salon
                  </button>
                </div>
              )}

              {convType === 'group' && (
                <input
                  type="text"
                  value={convName}
                  onChange={(e) => setConvName(e.target.value)}
                  placeholder="Nom du salon"
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                />
              )}

              <div>
                <p className="text-xs font-medium text-slate-700 mb-1.5">Participant(s)</p>
                <div className="max-h-44 overflow-y-auto space-y-1 border border-slate-200 rounded-lg p-2">
                  {activeUsers.map((u) => {
                    const checked = convParticipants.includes(u.uid);
                    return (
                      <label key={u.uid} className="flex items-center gap-2 text-xs p-1 hover:bg-slate-50 rounded cursor-pointer">
                        <input
                          type={convType === 'direct' ? 'radio' : 'checkbox'}
                          name="convParticipant"
                          checked={checked}
                          onChange={() => {
                            if (convType === 'direct') setConvParticipants([u.uid]);
                            else
                              setConvParticipants((prev) =>
                                checked ? prev.filter((x) => x !== u.uid) : [...prev, u.uid]
                              );
                          }}
                        />
                        <span>{u.displayName}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowNewConv(false)} className="px-3 py-1.5 text-xs text-slate-600">
                  Annuler
                </button>
                <button type="submit" className="px-4 py-1.5 bg-blue-600 text-white text-xs font-medium rounded-lg">
                  Ouvrir
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Annonce */}
      {showAnnModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">Publier une annonce</h3>
              <button type="button" onClick={() => setShowAnnModal(false)} className="p-1 text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateAnnouncement} className="space-y-3">
              <input
                type="text"
                required
                value={annTitle}
                onChange={(e) => setAnnTitle(e.target.value)}
                placeholder="Titre de l’annonce"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
              <textarea
                rows={4}
                required
                value={annContent}
                onChange={(e) => setAnnContent(e.target.value)}
                placeholder="Message à diffuser…"
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              />
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Destinataires</label>
                <select
                  value={annTargetType}
                  onChange={(e) => setAnnTargetType(e.target.value as 'all' | 'teams' | 'users')}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                >
                  <option value="all">Toute l’entreprise</option>
                  <option value="teams">Équipes sélectionnées</option>
                  <option value="users">Collaborateurs sélectionnés</option>
                </select>
              </div>

              {annTargetType === 'teams' && (
                <div className="flex flex-wrap gap-2">
                  {teams.map((t) => {
                    const active = annTeams.includes(t.id);
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() =>
                          setAnnTeams((prev) =>
                            active ? prev.filter((x) => x !== t.id) : [...prev, t.id]
                          )
                        }
                        className={`px-2.5 py-1 text-xs rounded-md border ${
                          active ? 'bg-slate-900 text-white' : 'bg-white text-slate-700 border-slate-200'
                        }`}
                      >
                        {t.name}
                      </button>
                    );
                  })}
                </div>
              )}

              {annTargetType === 'users' && (
                <div className="flex flex-wrap gap-2 max-h-28 overflow-y-auto">
                  {activeUsers.map((u) => {
                    const active = annUsers.includes(u.uid);
                    return (
                      <button
                        key={u.uid}
                        type="button"
                        onClick={() =>
                          setAnnUsers((prev) =>
                            active ? prev.filter((x) => x !== u.uid) : [...prev, u.uid]
                          )
                        }
                        className={`px-2.5 py-1 text-xs rounded-md border ${
                          active ? 'bg-slate-900 text-white' : 'bg-white text-slate-700 border-slate-200'
                        }`}
                      >
                        {u.displayName}
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowAnnModal(false)} className="px-3 py-1.5 text-xs text-slate-600">
                  Annuler
                </button>
                <button type="submit" className="px-4 py-1.5 bg-blue-600 text-white text-xs font-medium rounded-lg">
                  Publier et notifier
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
