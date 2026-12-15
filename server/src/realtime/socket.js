import { db } from '../db/database.js';
import { verifyToken, sanitizeUser } from '../utils/auth.js';
import { hasAppointmentConnection } from '../utils/permissions.js';
import { canAccessConversation, canSignalCall } from '../utils/access-control.js';
import { createNotification, setNotificationSocket } from '../services/notifications.js';

async function getCallForUser(roomId, userId) {
  if (typeof roomId !== 'string' || !roomId) return null;
  return db.get(
    `SELECT * FROM call_logs
     WHERE room_id = ? AND (caller_id = ? OR callee_id = ?)
     ORDER BY started_at DESC LIMIT 1`,
    roomId, userId, userId
  );
}

function getCallPeerId(call, userId) {
  return call?.caller_id === userId ? call.callee_id : call?.callee_id === userId ? call.caller_id : null;
}

export function setupSocketServer(io) {
  setNotificationSocket(io);

  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token || socket.handshake.query?.token;
      const decoded = verifyToken(token);
      if (!decoded || !decoded.userId) {
        return next(new Error('Unauthorized socket connection'));
      }
      const user = await db.get('SELECT * FROM users WHERE id = ?', decoded.userId);
      if (!user) return next(new Error('User not found'));
      socket.user = sanitizeUser(user);
      next();
    } catch {
      next(new Error('Authentication error'));
    }
  });

  io.on('connection', (socket) => {
    const user = socket.user;
    socket.join(`user:${user.id}`);
    if (user.firm_id) {
      socket.join(`firm:${user.firm_id}`);
    }

    socket.on('join:conversation', async (convId) => {
      if (typeof convId !== 'string' || !convId) return;
      const conversation = await db.get('SELECT * FROM conversations WHERE id = ?', convId);
      if (canAccessConversation(user, conversation)) {
        socket.join(`conv:${convId}`);
      }
    });

    socket.on('call:initiate', async (payload = {}) => {
      const { calleeId, callType = 'video', roomId } = payload;
      if (
        !['customer', 'lawyer'].includes(user.role) ||
        !calleeId ||
        calleeId === user.id ||
        typeof roomId !== 'string' ||
        !roomId ||
        !['audio', 'video'].includes(callType)
      ) return;
      const callee = await db.get('SELECT id, name, role FROM users WHERE id = ?', calleeId);
      if (!callee || !['customer', 'lawyer'].includes(callee.role)) return;
      const existingCall = await db.get('SELECT id FROM call_logs WHERE room_id = ? LIMIT 1', roomId);
      if (existingCall) {
        socket.emit('call:error', { error: 'This call room has already been used.' });
        return;
      }
      const connected = await hasAppointmentConnection(user.id, calleeId);
      if (!connected) {
        socket.emit('call:error', {
          error: 'An active appointment, case, or complaint connection is required before calling.'
        });
        return;
      }

      const finalRoom = roomId || `call_${Date.now()}`;
      await db.run(
        `INSERT INTO call_logs (id, room_id, caller_id, caller_name, callee_id, callee_name, call_type, status, started_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        `call_${Date.now()}`, finalRoom, user.id, user.name, calleeId, callee.name, callType, 'ringing', new Date().toISOString()
      );

      io.to(`user:${calleeId}`).emit('call:incoming', {
        roomId: finalRoom,
        callerId: user.id,
        callerName: user.name,
        callType
      });

      await createNotification(
        calleeId,
        'call',
        `Incoming ${callType === 'video' ? 'Video' : 'Audio'} Call`,
        `${user.name} is calling you.`,
        'messages'
      );
    });

    socket.on('call:accept', async (payload = {}) => {
      const call = typeof payload.roomId === 'string'
        ? await db.get(
          `SELECT * FROM call_logs WHERE room_id = ? AND callee_id = ? AND status = 'ringing'`,
          payload.roomId, user.id
        )
        : null;
      if (!call) return;
      await db.run(
        `UPDATE call_logs SET status = 'connected' WHERE room_id = ? AND callee_id = ? AND status = 'ringing'`,
        call.room_id, user.id
      );
      io.to(`user:${call.caller_id}`).emit('call:accepted', {
        roomId: call.room_id,
        calleeId: user.id,
        calleeName: user.name
      });
    });

    socket.on('call:reject', async (payload = {}) => {
      const call = typeof payload.roomId === 'string'
        ? await db.get(
          `SELECT * FROM call_logs WHERE room_id = ? AND callee_id = ? AND status = 'ringing'`,
          payload.roomId, user.id
        )
        : null;
      if (!call) return;
      await db.run(
        `UPDATE call_logs SET status = 'declined', ended_at = ? WHERE room_id = ? AND callee_id = ? AND status = 'ringing'`,
        new Date().toISOString(), call.room_id, user.id
      );
      io.to(`user:${call.caller_id}`).emit('call:rejected', {
        roomId: call.room_id,
        calleeId: user.id,
        calleeName: user.name
      });
    });

    socket.on('call:end', async (payload = {}) => {
      const call = await getCallForUser(payload.roomId, user.id);
      const peerId = getCallPeerId(call, user.id);
      if (!call || !peerId || !['ringing', 'connected'].includes(call.status)) return;
      await db.run(
        `UPDATE call_logs SET status = 'ended', ended_at = ? WHERE room_id = ? AND status IN ('ringing', 'connected')`,
        new Date().toISOString(), call.room_id
      );
      io.to(`user:${peerId}`).emit('call:ended', { roomId: call.room_id, by: user.id });
    });

    socket.on('webrtc:offer', async (payload = {}) => {
      const { targetUserId, offer, roomId } = payload;
      const call = await getCallForUser(roomId, user.id);
      if (
        call?.status === 'connected' &&
        call.caller_id === user.id &&
        canSignalCall(call, user.id, targetUserId)
      ) {
        io.to(`user:${targetUserId}`).emit('webrtc:offer', { fromUserId: user.id, offer, roomId });
      }
    });

    socket.on('webrtc:answer', async (payload = {}) => {
      const { targetUserId, answer, roomId } = payload;
      const call = await getCallForUser(roomId, user.id);
      if (
        call?.status === 'connected' &&
        call.callee_id === user.id &&
        canSignalCall(call, user.id, targetUserId)
      ) {
        io.to(`user:${targetUserId}`).emit('webrtc:answer', { fromUserId: user.id, answer, roomId });
      }
    });

    socket.on('webrtc:ice-candidate', async (payload = {}) => {
      const { targetUserId, candidate, roomId } = payload;
      const call = await getCallForUser(roomId, user.id);
      if (call?.status === 'connected' && canSignalCall(call, user.id, targetUserId)) {
        io.to(`user:${targetUserId}`).emit('webrtc:ice-candidate', { fromUserId: user.id, candidate, roomId });
      }
    });
  });
}
