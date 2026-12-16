import { useEffect, useRef } from 'react';
import { io, Socket } from 'socket.io-client';
import { api, BACKEND_URL, getAuthToken } from '../services/api';
import type {
  User, Conversation, NotificationItem, TaskItem, LegalCase, DocumentItem, Appointment, ComplaintItem, ForumComplaintItem, AiResearchSession
} from '../services/api';
import type { ActiveCallSession } from '../components/CallModal';

interface UseSocketOptions {
  currentUser: User | null;
  setConversations: React.Dispatch<React.SetStateAction<Conversation[]>>;
  setNotifications: React.Dispatch<React.SetStateAction<NotificationItem[]>>;
  setTasks: React.Dispatch<React.SetStateAction<TaskItem[]>>;
  setCases: React.Dispatch<React.SetStateAction<LegalCase[]>>;
  setDocuments: React.Dispatch<React.SetStateAction<DocumentItem[]>>;
  setAppointments: React.Dispatch<React.SetStateAction<Appointment[]>>;
  setComplaints: React.Dispatch<React.SetStateAction<ComplaintItem[]>>;
  setForumComplaints: React.Dispatch<React.SetStateAction<ForumComplaintItem[]>>;
  setAiSessions: React.Dispatch<React.SetStateAction<AiResearchSession[]>>;
  setConnectedClients: React.Dispatch<React.SetStateAction<Array<{ id: string; name: string; email: string; phone?: string }>>>;
  setLawyers?: React.Dispatch<React.SetStateAction<any[]>>;
  setActiveCall: React.Dispatch<React.SetStateAction<ActiveCallSession | null>>;
}

export function useSocket({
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
}: UseSocketOptions) {
  const socketRef = useRef<Socket | null>(null);

  useEffect(() => {
    if (!currentUser) {
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
      }
      return;
    }

    const token = getAuthToken();
    if (!token) return;

    const socket = io(BACKEND_URL || '/', {
      auth: { token },
      transports: ['websocket', 'polling']
    });
    socketRef.current = socket;

    socket.on('message:new', () => {
      api.getConversations().then((res) => {
        if (res.conversations) setConversations(res.conversations);
      });
    });

    socket.on('conversation:updated', () => {
      api.getConversations().then((res) => {
        if (res.conversations) setConversations(res.conversations);
      });
    });

    socket.on('notification:new', (notif: NotificationItem) => {
      setNotifications((prev) => [notif, ...prev]);
    });

    socket.on('task:updated', () => {
      api.getTasks().then((res) => {
        if (res.tasks) setTasks(res.tasks);
      });
    });

    socket.on('firm:updated', () => {
      api.getCases().then((res) => {
        if (res.cases) setCases(res.cases);
      });
    });

    socket.on('document:uploaded', () => {
      api.getDocuments().then((res) => {
        if (res.documents) setDocuments(res.documents);
      });
    });

    socket.on('appointment:updated', () => {
      api.getAppointments().then((res) => {
        if (res.appointments) setAppointments(res.appointments);
      });
      if (currentUser.role === 'lawyer') {
        api.getConnectedClients().then((res) => {
          if (res.clients) setConnectedClients(res.clients);
        });
      }
    });

    socket.on('complaint:updated', () => {
      api.getComplaints().then((res) => {
        if (res.complaints) setComplaints(res.complaints);
      });
      api.getPublicForumComplaints().then((res) => {
        if (res.forum) setForumComplaints(res.forum);
      });
    });

    socket.on('ai_research:updated', () => {
      if (currentUser.role === 'lawyer') {
        api.getAiResearchSessions().then((res) => {
          if (res.sessions) setAiSessions(res.sessions);
        });
      }
    });

    socket.on('lawyers:updated', () => {
      if (setLawyers && currentUser.role !== 'lawyer') {
        api.getLawyers().then((res) => {
          if (res.lawyers) setLawyers(res.lawyers);
        });
      }
    });

    socket.on('call:incoming', ({ roomId, callerId, callerName, callType }) => {
      setActiveCall({
        roomId,
        peerId: callerId,
        peerName: callerName,
        callType: callType || 'video',
        direction: 'incoming',
        status: 'ringing'
      });
    });

    socket.on('call:accepted', ({ roomId }) => {
      setActiveCall((prev) => (prev && prev.roomId === roomId ? { ...prev, status: 'connected' } : prev));
    });

    socket.on('call:rejected', ({ roomId }) => {
      setActiveCall((prev) => (prev && prev.roomId === roomId ? null : prev));
      alert('Call was declined.');
    });

    socket.on('call:ended', ({ roomId }) => {
      setActiveCall((prev) => (prev && prev.roomId === roomId ? null : prev));
    });

    socket.on('call:error', ({ error }) => {
      setActiveCall(null);
      alert(error || 'Unable to initiate call.');
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [currentUser, setConversations, setNotifications, setTasks, setCases, setDocuments, setAppointments, setComplaints, setForumComplaints, setAiSessions, setConnectedClients, setLawyers, setActiveCall]);

  return socketRef;
}
