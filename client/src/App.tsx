import React, { useState, useEffect, useCallback } from 'react';
import { api, getAuthToken, setAuthToken } from './services/api';
import type {
  User, LawyerProfile, Appointment, LegalCase, DocumentItem,
  Conversation, VerificationItem, TaskItem, NotificationItem, ComplaintItem, ForumComplaintItem, AiResearchSession
} from './services/api';
import { useSocket } from './hooks/useSocket';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { DashboardWorkspace } from './views/DashboardWorkspace';
import { DirectoryWorkspace } from './views/DirectoryWorkspace';
import { MessagesWorkspace } from './views/MessagesWorkspace';
import { CasesWorkspace } from './views/CasesWorkspace';
import { DocumentsWorkspace } from './views/DocumentsWorkspace';
import { CalendarWorkspace } from './views/CalendarWorkspace';
import { InvoicesWorkspace } from './views/InvoicesWorkspace';
import { VerificationsWorkspace } from './views/VerificationsWorkspace';
import { FirmWorkspace } from './views/FirmWorkspace';
import { TasksWorkspace } from './views/TasksWorkspace';
import { ComplaintsWorkspace } from './views/ComplaintsWorkspace';
import { LegalResearchWorkspace } from './views/LegalResearchWorkspace';
import { AuthPage } from './views/AuthPage';
import { BookingModal } from './components/BookingModal';
import { CallModal } from './components/CallModal';
import type { ActiveCallSession } from './components/CallModal';
import { canAccessWorkspace } from './roleAccess';

export const App: React.FC = () => {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [authChecking, setAuthChecking] = useState(true);

  const [currentTab, setCurrentTab] = useState<string>('dashboard');
  const [searchQuery, setSearchQuery] = useState('');

  const [lawyers, setLawyers] = useState<LawyerProfile[]>([]);
  const [connectedClients, setConnectedClients] = useState<Array<{ id: string; name: string; email: string; phone?: string }>>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [cases, setCases] = useState<LegalCase[]>([]);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [payments, setPayments] = useState<any[]>([]);
  const [verifications, setVerifications] = useState<VerificationItem[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [complaints, setComplaints] = useState<ComplaintItem[]>([]);
  const [forumComplaints, setForumComplaints] = useState<ForumComplaintItem[]>([]);
  const [aiSessions, setAiSessions] = useState<AiResearchSession[]>([]);

  const [selectedLawyerForBooking, setSelectedLawyerForBooking] = useState<LawyerProfile | null>(null);
  const [messagePeerId, setMessagePeerId] = useState<string | null>(null);
  const [targetCaseId, setTargetCaseId] = useState<string | null>(null);
  const [activeCall, setActiveCall] = useState<ActiveCallSession | null>(null);

  const socketRef = useSocket({
    currentUser,
    setConversations,
    setNotifications,
    setTasks,
    setCases,
    setDocuments,
    setAppointments,
    setComplaints,
    setForumComplaints,
    setAiSessions,
    setConnectedClients,
    setLawyers,
    setActiveCall
  });

  // Always refresh verified lawyers/firms whenever a client opens the Find a Lawyer tab
  useEffect(() => {
    if (currentUser?.role === 'customer' && currentTab === 'contacts') {
      api.getLawyers().then((res) => {
        if (res.lawyers) setLawyers(res.lawyers);
      });
    }
  }, [currentUser?.role, currentTab]);

  const loadAllData = useCallback(async (userOverride?: User) => {
    const activeUser = userOverride || currentUser;
    if (!activeUser) return;
    try {
      const [
        lawyersRes, clientsRes, aptRes, caseRes, taskRes, docRes, convRes, payRes, notifRes, verRes, cmpRes, forumRes, aiRes
      ] = await Promise.all([
        activeUser.role !== 'lawyer' ? api.getLawyers() : Promise.resolve({ lawyers: [] }),
        activeUser.role === 'lawyer' ? api.getConnectedClients() : Promise.resolve({ clients: [] }),
        activeUser.role !== 'admin' ? api.getAppointments() : Promise.resolve({ appointments: [] }),
        activeUser.role !== 'admin' ? api.getCases() : Promise.resolve({ cases: [] }),
        activeUser.role !== 'admin' ? api.getTasks() : Promise.resolve({ tasks: [] }),
        activeUser.role !== 'admin' ? api.getDocuments() : Promise.resolve({ documents: [] }),
        activeUser.role !== 'admin' ? api.getConversations() : Promise.resolve({ conversations: [] }),
        activeUser.role !== 'admin' ? api.getPayments() : Promise.resolve({ payments: [] }),
        api.getNotifications(),
        activeUser.role === 'admin' ? api.getAdminVerifications() : Promise.resolve({ verifications: [] }),
        api.getComplaints(),
        api.getPublicForumComplaints(),
        activeUser.role === 'lawyer' ? api.getAiResearchSessions() : Promise.resolve({ sessions: [] })
      ]);

      if (lawyersRes.lawyers) setLawyers(lawyersRes.lawyers);
      if (clientsRes.clients) setConnectedClients(clientsRes.clients);
      if (aptRes.appointments) setAppointments(aptRes.appointments);
      if (caseRes.cases) setCases(caseRes.cases);
      if (taskRes.tasks) setTasks(taskRes.tasks);
      if (docRes.documents) setDocuments(docRes.documents);
      if (convRes.conversations) setConversations(convRes.conversations);
      if (payRes.payments) setPayments(payRes.payments);
      if (notifRes.notifications) setNotifications(notifRes.notifications);
      if (verRes.verifications) setVerifications(verRes.verifications);
      if (cmpRes.complaints) setComplaints(cmpRes.complaints);
      if (forumRes.forum) setForumComplaints(forumRes.forum);
      if (aiRes.sessions) setAiSessions(aiRes.sessions);
    } catch (err) {
      console.error(err);
    }
  }, [currentUser]);

  useEffect(() => {
    async function restoreSession() {
      const token = getAuthToken();
      if (!token) {
        setAuthChecking(false);
        return;
      }
      try {
        const res = await api.getMe();
        if (res.user) {
          setCurrentUser(res.user);
          if (res.user.practice_type === 'firm') setCurrentTab('firm');
          else if (res.user.role === 'admin') setCurrentTab('verifications');
          else setCurrentTab('dashboard');
          await loadAllData(res.user);
        } else {
          setAuthToken(null);
        }
      } catch {
        setAuthToken(null);
      } finally {
        setAuthChecking(false);
      }
    }
    restoreSession();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleAuthSuccess = async (user: User) => {
    setCurrentUser(user);
    if (user.practice_type === 'firm') setCurrentTab('firm');
    else if (user.role === 'admin') setCurrentTab('verifications');
    else setCurrentTab('dashboard');
    await loadAllData(user);
  };

  const handleLogout = () => {
    setAuthToken(null);
    if (socketRef.current) {
      socketRef.current.disconnect();
      socketRef.current = null;
    }
    setCurrentUser(null);
    setConversations([]);
    setCases([]);
    setTasks([]);
    setDocuments([]);
    setAppointments([]);
    setConnectedClients([]);
    setNotifications([]);
    setComplaints([]);
    setForumComplaints([]);
    setAiSessions([]);
  };

  const handleSendMessage = async (convId: string, content: string, attachmentDocId?: string, attachmentTitle?: string) => {
    await api.sendMessage(convId, content, attachmentDocId, attachmentTitle);
    const convRes = await api.getConversations();
    if (convRes.conversations) setConversations(convRes.conversations);
  };

  const handleStartConversation = async (peerId: string, initialMessage?: string) => {
    const isLawyer = currentUser?.role === 'lawyer';
    const res = await api.createConversation(
      isLawyer ? '' : peerId,
      initialMessage,
      isLawyer ? peerId : undefined
    );
    if (res.error) {
      alert(res.error);
      return undefined;
    }
    const convRes = await api.getConversations();
    if (convRes.conversations) setConversations(convRes.conversations);
    return res.conversation?.id;
  };

  const handleArchiveConversation = async (convId: string) => {
    await api.archiveConversation(convId);
    const convRes = await api.getConversations();
    if (convRes.conversations) setConversations(convRes.conversations);
  };

  const handleUploadFile = async (file: File, shareWithUserId?: string, convId?: string) => {
    const res = await api.uploadFile(file, {
      title: file.name,
      share_with_lawyer_id: shareWithUserId
    });
    if (res.document) {
      const docRes = await api.getDocuments();
      if (docRes.documents) setDocuments(docRes.documents);
      if (convId) {
        await handleSendMessage(convId, `Shared encrypted file: ${res.document.title}`, res.document.id, res.document.title);
      }
    } else if (res.error) {
      alert(res.error);
    }
  };

  const handleAddCaseNote = async (caseId: string, title: string, note: string, isInternal?: boolean) => {
    await api.addCaseNote(caseId, { title, note, is_internal: isInternal });
    const caseRes = await api.getCases();
    if (caseRes.cases) setCases(caseRes.cases);
  };

  const handleCreateCase = async (data: {
    title: string;
    category: string;
    lawyer_id?: string;
    customer_id?: string;
    customer_name?: string;
    is_external_client?: boolean;
    client_email?: string;
    client_phone?: string;
    client_address?: string;
    client_notes?: string;
  }) => {
    const res = await api.createCase(data);
    if (res.error) {
      alert(res.error);
      return;
    }
    const caseRes = await api.getCases();
    if (caseRes.cases) setCases(caseRes.cases);
  };

  const handleCancelAppointment = async (id: string) => {
    if (!window.confirm('Cancel this consultation?')) return;
    await api.cancelAppointment(id);
    const aptRes = await api.getAppointments();
    if (aptRes.appointments) setAppointments(aptRes.appointments);
  };

  const handleVerificationDecision = async (id: string, decision: 'approved' | 'rejected') => {
    await api.submitVerificationDecision(id, decision);
    const [verRes, lawRes] = await Promise.all([api.getAdminVerifications(), api.getLawyers()]);
    if (verRes.verifications) setVerifications(verRes.verifications);
    if (lawRes.lawyers) setLawyers(lawRes.lawyers);
  };

  const handleLawyerVerificationSubmit = async () => {
    const barReg = prompt('Enter State Bar Council Registration #:', 'KAR/5512/2021');
    if (!barReg) return;
    const council = prompt('Enter State Bar Council name:', 'Karnataka Bar Council');
    if (!council) return;

    await api.submitVerification({
      bar_registration: barReg,
      state_bar_council: council,
      enrollment_certificate_key: `${barReg.replace(/[^a-zA-Z0-9]/g, '_')}_CERT.pdf`
    });
    alert('Credentials submitted to Bar Council Verification Queue!');
    await loadAllData();
  };

  const handleBookingSuccess = async () => {
    setSelectedLawyerForBooking(null);
    await loadAllData();
    setCurrentTab('calendar');
  };

  const handleStartCall = (peerId: string, peerName: string, callType: 'video' | 'audio') => {
    if (!socketRef.current) return;
    const roomId = `call_${Date.now()}`;
    setActiveCall({
      roomId,
      peerId,
      peerName,
      callType,
      direction: 'outgoing',
      status: 'ringing'
    });
    socketRef.current.emit('call:initiate', { calleeId: peerId, calleeName: peerName, callType, roomId });
  };

  if (authChecking) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center text-xs font-semibold text-gray-500">
        Verifying LegalConnect session...
      </div>
    );
  }

  if (!currentUser) {
    return <AuthPage onAuthSuccess={handleAuthSuccess} />;
  }

  return (
    <div className="flex h-dvh min-h-0 overflow-hidden bg-[#F8FAFC] text-gray-800 font-sans">
      <Sidebar
        currentTab={currentTab}
        setCurrentTab={setCurrentTab}
        currentUser={currentUser}
        unreadCount={conversations.length}
        pendingVerifCount={verifications.filter((v) => v.status === 'under_review').length}
        onLogout={handleLogout}
      />

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <TopBar
          currentUser={currentUser}
          searchQuery={searchQuery}
          setSearchQuery={setSearchQuery}
          onNewActionClick={() => setCurrentTab('contacts')}
          onLogout={handleLogout}
          notifications={notifications}
          onMarkAllRead={async () => {
            await api.markAllNotificationsRead();
            setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
          }}
          onNotificationClick={async (n) => {
            await api.markNotificationRead(n.id);
            setNotifications((prev) => prev.map((x) => (x.id === n.id ? { ...x, is_read: true } : x)));
            if (n.link_tab) {
              if (!canAccessWorkspace(currentUser, n.link_tab)) return;
              setCurrentTab(n.link_tab);
            }
          }}
          newActionLabel="+ Book Call"
        />

        {currentUser.role === 'lawyer' && currentUser.status === 'unverified' && (
          <div className="bg-amber-500 text-white px-6 py-2.5 text-xs font-semibold flex items-center justify-between shadow-xs">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-white animate-pulse"></span>
              <span>Your advocate profile is unverified. Bar Council verification is pending approval.</span>
            </div>
            <button
              onClick={handleLawyerVerificationSubmit}
              className="bg-white text-amber-900 px-3 py-1 rounded text-[11px] font-bold hover:bg-amber-50 transition-colors cursor-pointer"
            >
              Submit / Update Credentials
            </button>
          </div>
        )}

        <main className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-[calc(5rem+env(safe-area-inset-bottom))] lg:pb-0">
          {currentTab === 'dashboard' && canAccessWorkspace(currentUser, 'dashboard') && (
            <DashboardWorkspace
              currentUser={currentUser}
              appointments={appointments}
              cases={cases}
              lawyers={lawyers}
              connectedClients={connectedClients}
              documents={documents}
              verifications={verifications}
              onNavigateTab={(tab) => setCurrentTab(tab)}
              onStartCall={handleStartCall}
            />
          )}

          {currentTab === 'contacts' && canAccessWorkspace(currentUser, 'contacts') && (
            <DirectoryWorkspace
              currentUser={currentUser}
              lawyers={lawyers}
              connectedClients={connectedClients}
              appointments={appointments}
              cases={cases}
              globalSearchQuery={searchQuery}
              onBookCall={(l) => setSelectedLawyerForBooking(l)}
              onGoToMessages={(peerId) => {
                setMessagePeerId(peerId);
                setCurrentTab('messages');
              }}
              onGoToCases={() => setCurrentTab('cases')}
              onStartCall={handleStartCall}
            />
          )}

          {currentTab === 'messages' && canAccessWorkspace(currentUser, 'messages') && (
            <MessagesWorkspace
              currentUser={currentUser}
              conversations={conversations}
              lawyers={lawyers}
              connectedClients={connectedClients}
              appointments={appointments}
              cases={cases}
              initialPeerId={messagePeerId}
              onConsumeInitialPeer={() => setMessagePeerId(null)}
              onSendMessage={handleSendMessage}
              onStartConversation={handleStartConversation}
              onArchiveConversation={handleArchiveConversation}
              onUploadFile={handleUploadFile}
              onStartCall={handleStartCall}
              onGoToDirectory={() => setCurrentTab('contacts')}
              onRefreshConversations={async () => {
                const convRes = await api.getConversations();
                if (convRes.conversations) setConversations(convRes.conversations);
              }}
            />
          )}

          {currentTab === 'cases' && canAccessWorkspace(currentUser, 'cases') && (
            <CasesWorkspace
              currentUser={currentUser}
              cases={cases}
              tasks={tasks}
              lawyers={lawyers}
              connectedClients={connectedClients}
              appointments={appointments}
              globalSearchQuery={searchQuery}
              initialCaseId={targetCaseId}
              onConsumeInitialCase={() => setTargetCaseId(null)}
              onCreateCase={handleCreateCase}
              onAddCaseNote={handleAddCaseNote}
              onRefreshCasesAndTasks={async () => {
                const [caseRes, taskRes] = await Promise.all([api.getCases(), api.getTasks()]);
                if (caseRes.cases) setCases(caseRes.cases);
                if (taskRes.tasks) setTasks(taskRes.tasks);
              }}
              onGoToDirectory={() => setCurrentTab('contacts')}
            />
          )}

          {currentTab === 'tasks' && canAccessWorkspace(currentUser, 'tasks') && (
            <TasksWorkspace
              currentUser={currentUser}
              cases={cases}
              tasks={tasks}
              onRefreshTasks={async () => {
                const res = await api.getTasks();
                if (res.tasks) setTasks(res.tasks);
              }}
            />
          )}

          {currentTab === 'documents' && canAccessWorkspace(currentUser, 'documents') && (
            <DocumentsWorkspace
              currentUser={currentUser}
              documents={documents}
              lawyers={lawyers}
              globalSearchQuery={searchQuery}
              onUploadFile={handleUploadFile}
              onRefreshDocuments={async () => {
                const docRes = await api.getDocuments();
                if (docRes.documents) setDocuments(docRes.documents);
              }}
            />
          )}

          {currentTab === 'calendar' && canAccessWorkspace(currentUser, 'calendar') && (
            <CalendarWorkspace
              currentUser={currentUser}
              appointments={appointments}
              lawyers={lawyers}
              globalSearchQuery={searchQuery}
              onBookCall={(l) => setSelectedLawyerForBooking(l)}
              onBrowseLawyers={() => setCurrentTab('contacts')}
              onCancelAppointment={handleCancelAppointment}
              onStartCall={handleStartCall}
              onRefreshAppointments={loadAllData}
            />
          )}

          {currentTab === 'firm' && canAccessWorkspace(currentUser, 'firm') && (
            <FirmWorkspace
              currentUser={currentUser}
              cases={cases}
              documents={documents}
              tasks={tasks}
              onRefreshData={() => loadAllData()}
            />
          )}

          {currentTab === 'invoices' && canAccessWorkspace(currentUser, 'invoices') && (
            <InvoicesWorkspace payments={payments} />
          )}

          {currentTab === 'verifications' && canAccessWorkspace(currentUser, 'verifications') && (
            <VerificationsWorkspace
              verifications={verifications}
              onDecision={handleVerificationDecision}
            />
          )}

          {currentTab === 'complaints' && canAccessWorkspace(currentUser, 'complaints') && (
            <ComplaintsWorkspace
              currentUser={currentUser}
              complaints={complaints}
              forumComplaints={forumComplaints}
              globalSearchQuery={searchQuery}
              onRefresh={() => loadAllData()}
              onOpenMessages={(peerId) => {
                setMessagePeerId(peerId);
                setCurrentTab('messages');
              }}
              onOpenCase={(caseId) => {
                if (caseId) setTargetCaseId(caseId);
                setCurrentTab('cases');
              }}
            />
          )}

          {currentTab === 'research' && canAccessWorkspace(currentUser, 'research') && (
            <LegalResearchWorkspace
              currentUser={currentUser}
              sessions={aiSessions}
              cases={cases}
              globalSearchQuery={searchQuery}
              onRefreshResearch={async () => {
                const res = await api.getAiResearchSessions();
                if (res.sessions) setAiSessions(res.sessions);
              }}
              onRefreshCasesAndTasks={async () => {
                const [caseRes, taskRes] = await Promise.all([api.getCases(), api.getTasks()]);
                if (caseRes.cases) setCases(caseRes.cases);
                if (taskRes.tasks) setTasks(taskRes.tasks);
              }}
            />
          )}
        </main>
      </div>

      {selectedLawyerForBooking && (
        <BookingModal
          lawyer={selectedLawyerForBooking}
          availableSlots={[]}
          currentUser={currentUser}
          onClose={() => setSelectedLawyerForBooking(null)}
          onSuccess={handleBookingSuccess}
        />
      )}

      {activeCall && (
        <CallModal
          call={activeCall}
          socket={socketRef.current}
          onAccept={() => {
            socketRef.current?.emit('call:accept', { callerId: activeCall.peerId, roomId: activeCall.roomId });
            setActiveCall((prev) => (prev ? { ...prev, status: 'connected' } : null));
          }}
          onReject={() => {
            socketRef.current?.emit('call:reject', { callerId: activeCall.peerId, roomId: activeCall.roomId });
            setActiveCall(null);
          }}
          onEnd={() => {
            socketRef.current?.emit('call:end', { peerId: activeCall.peerId, roomId: activeCall.roomId });
            setActiveCall(null);
          }}
        />
      )}
    </div>
  );
};

export default App;
