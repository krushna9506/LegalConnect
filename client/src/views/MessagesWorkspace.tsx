import React, { useState, useRef, useEffect } from 'react';
import {
  Send, Paperclip, Phone, Video, Download, Archive, MessageSquare, Lock, Search, ArrowLeft,
  Users, UserCheck, Building2, Plus
} from 'lucide-react';
import { api } from '../services/api';
import type { Conversation, User, LawyerProfile, Appointment, LegalCase, FirmMember } from '../services/api';

interface MessagesWorkspaceProps {
  currentUser: User;
  conversations: Conversation[];
  lawyers: LawyerProfile[];
  connectedClients?: Array<{ id: string; name: string; email: string; phone?: string }>;
  appointments: Appointment[];
  cases: LegalCase[];
  initialPeerId?: string | null;
  onConsumeInitialPeer?: () => void;
  onSendMessage: (convId: string, content: string, attachmentDocId?: string, attachmentTitle?: string) => Promise<void>;
  onStartConversation: (peerId: string, initialMessage?: string) => Promise<string | undefined>;
  onArchiveConversation: (convId: string) => Promise<void>;
  onUploadFile: (file: File, shareWithLawyerId?: string, convId?: string) => Promise<void>;
  onStartCall: (peerId: string, peerName: string, callType: 'video' | 'audio') => void;
  onGoToDirectory: () => void;
  onRefreshConversations?: () => Promise<void>;
}

export const MessagesWorkspace: React.FC<MessagesWorkspaceProps> = ({
  currentUser,
  conversations,
  lawyers,
  connectedClients = [],
  appointments,
  cases,
  initialPeerId,
  onConsumeInitialPeer,
  onSendMessage,
  onStartConversation,
  onArchiveConversation,
  onUploadFile,
  onStartCall,
  onGoToDirectory,
  onRefreshConversations
}) => {
  const isFirmMember = currentUser.role === 'lawyer' && currentUser.practice_type === 'firm' && Boolean(currentUser.firm_id);

  const [selectedConvId, setSelectedConvId] = useState<string>('');
  const [convFolder, setConvFolder] = useState<'all' | 'firm' | 'clients' | 'archived'>('all');
  const [threadSearch, setThreadSearch] = useState('');
  const [chatMessage, setChatMessage] = useState('');
  const [firmMembers, setFirmMembers] = useState<FirmMember[]>([]);
  const [newGroupName, setNewGroupName] = useState('');
  const [showNewGroupInput, setShowNewGroupInput] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isFirmMember) return;
    api.getFirmMe().then((res) => {
      if (res.firm?.members) {
        setFirmMembers(res.firm.members.filter((m: FirmMember) => m.user_id !== currentUser.id));
      }
    });
  }, [isFirmMember, currentUser.id]);

  useEffect(() => {
    if (!initialPeerId) return;
    setConvFolder('all');
    const match = conversations.find(
      (c) =>
        (c.channel_type || 'client_lawyer') === 'client_lawyer' &&
        (c.lawyer_id === initialPeerId || c.customer_id === initialPeerId)
    );
    if (match) {
      setSelectedConvId(match.id);
      onConsumeInitialPeer?.();
    } else {
      onStartConversation(initialPeerId, 'Hello, starting a conversation regarding our case.').then((newId) => {
        if (newId) setSelectedConvId(newId);
        onConsumeInitialPeer?.();
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPeerId]);

  const getChannelMeta = (conv: Conversation) => {
    const chType = conv.channel_type || 'client_lawyer';
    if (chType === 'firm_group') {
      return {
        type: 'firm_group' as const,
        title: conv.channel_title || `${currentUser.firm_name || 'Law Firm'} — Team Group`,
        subtitle: 'Team Group Chat · All firm members can read and reply',
        badge: 'Team Group',
        canCall1on1: false,
        peerId: ''
      };
    }
    if (chType === 'firm_dm') {
      const peerIsCustomerSlot = conv.customer_id !== currentUser.id;
      const peerName = peerIsCustomerSlot ? conv.customer_name : conv.lawyer_name;
      const peerId = peerIsCustomerSlot ? conv.customer_id : conv.lawyer_id;
      return {
        type: 'firm_dm' as const,
        title: peerName,
        subtitle: `${currentUser.firm_name || 'Law Firm'} · Private 1-on-1 Colleague Chat`,
        badge: 'Colleague',
        canCall1on1: true,
        peerId
      };
    }
    const title = currentUser.role === 'customer' ? conv.lawyer_name : conv.customer_name;
    const peerId = currentUser.role === 'customer' ? conv.lawyer_id : conv.customer_id;
    return {
      type: 'client_lawyer' as const,
      title,
      subtitle:
        currentUser.role === 'customer'
          ? 'Private chat with your lawyer'
          : 'Private chat with your client',
      badge: currentUser.role === 'customer' ? 'Lawyer' : 'Client',
      canCall1on1: true,
      peerId
    };
  };

  const filteredConversations = conversations.filter((c) => {
    const chType = c.channel_type || 'client_lawyer';
    const isArchived = Array.isArray(c.archived_by) && c.archived_by.includes(currentUser.id);
    if (convFolder === 'archived') {
      if (!isArchived) return false;
    } else {
      if (isArchived) return false;
      if (convFolder === 'firm' && chType !== 'firm_group' && chType !== 'firm_dm') return false;
      if (convFolder === 'clients' && chType !== 'client_lawyer') return false;
    }
    if (threadSearch.trim()) {
      const q = threadSearch.toLowerCase();
      const meta = getChannelMeta(c);
      if (!meta.title.toLowerCase().includes(q) && !c.last_message.toLowerCase().includes(q)) return false;
    }
    return true;
  });

  const activeConversation =
    filteredConversations.find((c) => c.id === selectedConvId) || filteredConversations[0] || null;
  const activeMeta = activeConversation ? getChannelMeta(activeConversation) : null;

  // Quick-start helpers scoped strictly per user definition
  const connectedLawyersWithoutThread = currentUser.role === 'customer'
    ? lawyers.filter((l) => {
        const isConnected =
          appointments.some(
            (a) =>
              a.status !== 'cancelled' &&
              (a.lawyer_id === l.user_id || (l.firm_id && a.firm_id === l.firm_id))
          ) ||
          cases.some((c) => c.lawyer_id === l.user_id || (l.firm_id && c.firm_id === l.firm_id));
        const hasConv = conversations.some(
          (c) => (c.channel_type || 'client_lawyer') === 'client_lawyer' && c.lawyer_id === l.user_id
        );
        return isConnected && !hasConv;
      })
    : [];

  const connectedClientsWithoutThread = currentUser.role === 'lawyer'
    ? connectedClients.filter(
        (cl) =>
          !conversations.some(
            (c) => (c.channel_type || 'client_lawyer') === 'client_lawyer' && c.customer_id === cl.id
          )
      )
    : [];

  const handleStartFirmDM = async (colleague: FirmMember) => {
    const res = await api.startFirmColleagueDM(colleague.user_id);
    if (res.error) {
      alert(res.error);
      return;
    }
    if (onRefreshConversations) await onRefreshConversations();
    if (res.conversation?.id) {
      setConvFolder('all');
      setSelectedConvId(res.conversation.id);
    }
  };

  const handleCreateFirmGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newGroupName.trim()) return;
    const res = await api.createFirmGroupChat(newGroupName.trim());
    if (res.error) {
      alert(res.error);
      return;
    }
    setNewGroupName('');
    setShowNewGroupInput(false);
    if (onRefreshConversations) await onRefreshConversations();
    if (res.conversation?.id) {
      setConvFolder('all');
      setSelectedConvId(res.conversation.id);
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatMessage.trim() || !activeConversation) return;
    await onSendMessage(activeConversation.id, chatMessage.trim());
    setChatMessage('');
  };

  const pageHeading = isFirmMember
    ? `${currentUser.firm_name} Messages`
    : currentUser.role === 'customer'
    ? 'Messages with Your Lawyers'
    : 'Messages with Your Clients';

  const pageSubtitle = isFirmMember
    ? 'Team group chats, private 1-on-1 colleague messages, and client conversations.'
    : currentUser.role === 'customer'
    ? 'Private chat, file sharing, and voice or video calls with your booked lawyers.'
    : 'Private chat, file sharing, and voice or video calls with your clients.';

  return (
    <div className="mx-auto flex h-[calc(100dvh-9rem)] min-h-[20rem] w-full max-w-7xl flex-col gap-4 px-4 py-4 sm:gap-5 sm:px-6 sm:py-6 lg:h-[calc(100dvh-4rem)] lg:px-8 lg:py-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 tracking-tight">{pageHeading}</h2>
          <p className="text-sm text-slate-500 mt-0.5">{pageSubtitle}</p>
        </div>

        {/* Role-specific quick launch actions */}
        <div className="flex flex-wrap items-center gap-2">
          {isFirmMember && (
            <>
              <button
                type="button"
                onClick={() => setShowNewGroupInput(!showNewGroupInput)}
                className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 shadow-xs cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>New Firm Group Chat</span>
              </button>

              {firmMembers.map((colleague) => (
                <button
                  key={colleague.user_id}
                  type="button"
                  onClick={() => handleStartFirmDM(colleague)}
                  className="px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  title={`Open 1-on-1 chat with ${colleague.name}`}
                >
                  <UserCheck className="w-3.5 h-3.5 text-blue-600" />
                  <span>Chat with {colleague.name}</span>
                </button>
              ))}
            </>
          )}

          {connectedLawyersWithoutThread.map((l) => (
            <button
              key={l.id}
              onClick={async () => {
                const id = await onStartConversation(l.user_id, `Hello ${l.name}, following up on my consultation.`);
                if (id) setSelectedConvId(id);
              }}
              className="px-3 py-1.5 bg-white hover:bg-blue-50 text-blue-700 border border-blue-200 rounded-lg text-xs font-semibold cursor-pointer transition-colors"
            >
              + Message {l.name}
            </button>
          ))}

          {connectedClientsWithoutThread.map((cl) => (
            <button
              key={cl.id}
              onClick={async () => {
                const id = await onStartConversation(cl.id, `Hello ${cl.name}, reaching out regarding your legal matter.`);
                if (id) setSelectedConvId(id);
              }}
              className="px-3 py-1.5 bg-white hover:bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-lg text-xs font-semibold cursor-pointer transition-colors"
            >
              + Client Chat: {cl.name}
            </button>
          ))}
        </div>
      </div>

      {/* Inline Firm Group Creation Bar */}
      {isFirmMember && showNewGroupInput && (
        <form
          onSubmit={handleCreateFirmGroup}
          className="bg-white p-3.5 rounded-xl border border-blue-200 shadow-xs flex flex-wrap items-center gap-2.5"
        >
          <Users className="w-4 h-4 text-blue-600 shrink-0" />
          <input
            type="text"
            required
            value={newGroupName}
            onChange={(e) => setNewGroupName(e.target.value)}
            placeholder="Group channel title (e.g. Corporate M&A Team, High Court Desk)..."
            className="flex-1 min-w-[220px] text-xs px-3 py-2 rounded-lg border border-slate-300 bg-slate-50 focus:bg-white focus:outline-none focus:border-blue-500"
          />
          <button
            type="submit"
            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold cursor-pointer"
          >
            Create Firm Group
          </button>
          <button
            type="button"
            onClick={() => setShowNewGroupInput(false)}
            className="px-3 py-2 text-xs font-semibold text-slate-500 hover:bg-slate-100 rounded-lg cursor-pointer"
          >
            Cancel
          </button>
        </form>
      )}

      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs md:flex-row">
        {/* Left Thread List */}
        <div className={`${selectedConvId ? 'hidden' : 'flex'} min-h-0 w-full flex-1 shrink-0 flex-col border-r border-slate-200 bg-slate-50/60 md:w-80 md:flex-none md:flex`}>
          <div className="p-3.5 border-b border-slate-200 space-y-2.5 bg-white">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={threadSearch}
                onChange={(e) => setThreadSearch(e.target.value)}
                placeholder={isFirmMember ? 'Search firm groups, DMs, clients...' : 'Search conversations...'}
                className="w-full text-xs pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
              />
            </div>

            {isFirmMember ? (
              <div className="grid grid-cols-4 gap-1 text-[10px] font-semibold">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'firm', label: 'Firm' },
                    { id: 'clients', label: 'Clients' },
                    { id: 'archived', label: 'Archived' }
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setConvFolder(t.id)}
                    className={`py-1 rounded-md cursor-pointer ${
                      convFolder === t.id ? 'bg-blue-50 text-blue-700 font-bold' : 'text-slate-500 hover:bg-slate-100'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            ) : (
              <div className="flex items-center gap-2 text-[11px] font-semibold">
                <button
                  type="button"
                  onClick={() => setConvFolder('all')}
                  className={`flex-1 py-1 rounded-md cursor-pointer ${
                    convFolder === 'all' ? 'bg-blue-50 text-blue-700 font-bold' : 'text-slate-500 hover:bg-slate-100'
                  }`}
                >
                  All Inbox
                </button>
                <button
                  type="button"
                  onClick={() => setConvFolder('archived')}
                  className={`flex-1 py-1 rounded-md cursor-pointer ${
                    convFolder === 'archived' ? 'bg-blue-50 text-blue-700 font-bold' : 'text-slate-500 hover:bg-slate-100'
                  }`}
                >
                  Archived
                </button>
              </div>
            )}
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
            {filteredConversations.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400 space-y-2">
                <MessageSquare className="w-7 h-7 text-slate-300 mx-auto" />
                <p>{convFolder === 'archived' ? 'No archived threads.' : 'No active message threads yet.'}</p>
              </div>
            ) : (
              filteredConversations.map((conv) => {
                const isActive = conv.id === activeConversation?.id;
                const meta = getChannelMeta(conv);
                return (
                  <div
                    key={conv.id}
                    onClick={() => setSelectedConvId(conv.id)}
                    className={`p-3.5 cursor-pointer flex items-center gap-3 transition-colors relative ${
                      isActive ? 'bg-white' : 'hover:bg-slate-100/70'
                    }`}
                  >
                    {isActive && <div className="absolute left-0 top-0 bottom-0 w-1 bg-blue-600" />}
                    <div
                      className={`w-9 h-9 rounded-full font-bold text-xs flex items-center justify-center shrink-0 ${
                        meta.type === 'firm_group'
                          ? 'bg-indigo-100 text-indigo-700'
                          : meta.type === 'firm_dm'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-blue-100 text-blue-700'
                      }`}
                    >
                      {meta.type === 'firm_group' ? <Users className="w-4 h-4" /> : meta.title.charAt(0)}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex justify-between items-baseline gap-2">
                        <span className="text-xs font-semibold text-slate-900 truncate">{meta.title}</span>
                        <span className="text-[9px] text-slate-400 shrink-0 tabular-nums">
                          {new Date(conv.last_message_at).toLocaleDateString()}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <span
                          className={`text-[9px] font-bold uppercase px-1.5 py-0.2 rounded ${
                            meta.type === 'firm_group'
                              ? 'bg-indigo-50 text-indigo-700'
                              : meta.type === 'firm_dm'
                              ? 'bg-amber-50 text-amber-800'
                              : 'bg-emerald-50 text-emerald-700'
                          }`}
                        >
                          {meta.badge}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 truncate mt-0.5">{conv.last_message}</p>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right Chat Area */}
        <div className={`${selectedConvId ? 'flex' : 'hidden'} min-h-0 min-w-0 flex-1 flex-col bg-white md:flex`}>
          {activeConversation && activeMeta ? (
            <>
              <div className="flex items-center justify-between gap-2 border-b border-slate-200 p-3 sm:p-4">
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => setSelectedConvId('')}
                    aria-label="Back to conversations"
                    className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 md:hidden"
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </button>
                  <div
                    className={`w-9 h-9 rounded-full font-bold text-xs flex items-center justify-center shrink-0 ${
                      activeMeta.type === 'firm_group'
                        ? 'bg-indigo-600 text-white'
                        : activeMeta.type === 'firm_dm'
                        ? 'bg-amber-600 text-white'
                        : 'bg-blue-600 text-white'
                    }`}
                  >
                    {activeMeta.type === 'firm_group' ? <Users className="w-4 h-4" /> : activeMeta.title.charAt(0)}
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-slate-900 truncate">{activeMeta.title}</div>
                    <div className="text-[11px] text-slate-500 font-medium flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                      <span className="truncate">{activeMeta.subtitle}</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {activeMeta.canCall1on1 ? (
                    <>
                      <button
                        onClick={() => onStartCall(activeMeta.peerId, activeMeta.title, 'audio')}
                        className="px-2.5 py-1.5 text-xs font-semibold border border-slate-200 text-slate-700 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg flex items-center gap-1.5 cursor-pointer"
                      >
                        <Phone className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">Audio</span>
                      </button>
                      <button
                        onClick={() => onStartCall(activeMeta.peerId, activeMeta.title, 'video')}
                        className="px-2.5 py-1.5 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg flex items-center gap-1.5 cursor-pointer"
                      >
                        <Video className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">Video Call</span>
                      </button>
                    </>
                  ) : (
                    <span className="hidden sm:inline-flex items-center gap-1.5 text-[11px] font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200/80 px-2.5 py-1 rounded-lg">
                      <Building2 className="w-3.5 h-3.5" />
                      <span>{firmMembers.length + 1} Firm Members</span>
                    </span>
                  )}
                  <button
                    onClick={() => onArchiveConversation(activeConversation.id)}
                    className="p-2 text-slate-400 hover:text-amber-600 hover:bg-slate-100 rounded-lg cursor-pointer"
                    title="Archive / Unarchive Thread"
                  >
                    <Archive className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="flex-1 p-5 overflow-y-auto space-y-4 bg-slate-50/30">
                {activeConversation.messages.map((m) => {
                  const isMe = m.sender_id === currentUser.id;
                  return (
                    <div key={m.id} className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}>
                      <div className="flex items-end gap-2 max-w-lg">
                        {!isMe && (
                          <div className="w-6 h-6 rounded-full bg-slate-200 text-slate-600 text-[10px] font-bold flex items-center justify-center shrink-0">
                            {m.sender_name.charAt(0)}
                          </div>
                        )}
                        <div
                          className={`p-3.5 text-xs leading-relaxed ${
                            isMe
                              ? 'bg-blue-600 text-white rounded-2xl rounded-br-xs shadow-sm'
                              : 'bg-slate-100 text-slate-800 rounded-2xl rounded-bl-xs'
                          }`}
                        >
                          <div className="font-semibold text-[10px] mb-1 opacity-80">{m.sender_name}</div>
                          <p>{m.content}</p>
                          {m.attachment_doc_id && (
                            <a
                              href={api.getDownloadUrl(m.attachment_doc_id)}
                              target="_blank"
                              rel="noreferrer"
                              className={`mt-2 inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] font-semibold ${
                                isMe ? 'bg-blue-700 text-white hover:bg-blue-800' : 'bg-white text-blue-600 border border-slate-200 hover:bg-slate-50'
                              }`}
                            >
                              <Download className="w-3 h-3" />
                              <span>{m.attachment_title || 'Download Attachment'}</span>
                            </a>
                          )}
                        </div>
                      </div>
                      <span className="text-[9px] text-slate-400 mt-1 px-8 tabular-nums">
                        {new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>
                  );
                })}
              </div>

              <form onSubmit={handleSend} className="p-3 border-t border-slate-200 bg-white flex items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      const shareTarget = activeMeta.canCall1on1 ? activeMeta.peerId : undefined;
                      await onUploadFile(file, shareTarget, activeConversation.id);
                      e.target.value = '';
                    }
                  }}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="p-2 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 cursor-pointer"
                  title="Share Encrypted File"
                >
                  <Paperclip className="w-4 h-4" />
                </button>
                <input
                  type="text"
                  value={chatMessage}
                  onChange={(e) => setChatMessage(e.target.value)}
                  placeholder={
                    activeMeta.type === 'firm_group'
                      ? `Message ${activeMeta.title}...`
                      : `Message ${activeMeta.title}...`
                  }
                  className="flex-1 text-xs py-2.5 px-3 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-500"
                />
                <button
                  type="submit"
                  disabled={!chatMessage.trim()}
                  className="px-4 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Send</span>
                </button>
              </form>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-3">
              <div className="w-12 h-12 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center">
                {currentUser.role === 'customer' ? <Lock className="w-6 h-6" /> : <MessageSquare className="w-6 h-6" />}
              </div>
              <h3 className="text-sm font-bold text-slate-800">
                {currentUser.role === 'customer' ? 'Book an Appointment to Start Messaging' : 'No Conversation Selected'}
              </h3>
              <p className="text-xs text-slate-500 max-w-sm">
                {currentUser.role === 'customer'
                  ? 'Direct messaging unlocks automatically once you book a consultation with a verified advocate.'
                  : isFirmMember
                  ? 'Select a firm group room, start an individual colleague DM, or choose a client thread on the left.'
                  : 'Select a connected client thread on the left to message or initiate a live call.'}
              </p>
              {currentUser.role === 'customer' && (
                <button
                  onClick={onGoToDirectory}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold cursor-pointer"
                >
                  Browse Verified Advocates
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
