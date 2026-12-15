import { sqlite } from '../db/database.js';
import { verifyToken, sanitizeUser } from '../utils/auth.js';
import { hasAppointmentConnection } from '../utils/permissions.js';
import { createNotification, setNotificationSocket } from '../services/notifications.js';

export function setupSocketServer(io) {
  setNotificationSocket(io);

  io.use((socket, next) => {
    const token = socket.handshake.auth?.token || socket.handshake.query?.token;
    const decoded = verifyToken(token);
    if (!decoded || !decoded.userId) {
      return next(new Error('Unauthorized socket connection'));
    }
    const user = sqlite.prepare('SELECT * FROM users WHERE id = ?').get(decoded.userId);
    if (!user) return next(new Error('User not found'));
    socket.user = sanitizeUser(user);
    next();
  });

  io.on('connection', (socket) => {
    const user = socket.user;
    socket.join(`user:${user.id}`);
    if (user.firm_id) {
      socket.join(`firm:${user.firm_id}`);
    }

    socket.on('join:conversation', (convId) => {
      if (convId) socket.join(`conv:${convId}`);
    });

    socket.on('call:initiate', ({ calleeId, calleeName, callType = 'video', roomId }) => {
      if (!calleeId) return;
      if (!hasAppointmentConnection(user.id, calleeId)) {
        socket.emit('call:error', {
          error: 'An active consultation appointment or case connection is required before calling.'
        });
        return;
      }

      const finalRoom = roomId || `call_${Date.now()}`;
      sqlite.prepare(`
        INSERT INTO call_logs (id, room_id, caller_id, caller_name, callee_id, callee_name, call_type, status, started_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(`call_${Date.now()}`, finalRoom, user.id, user.name, calleeId, calleeName || 'User', callType, 'ringing', new Date().toISOString());

      io.to(`user:${calleeId}`).emit('call:incoming', {
        roomId: finalRoom,
        callerId: user.id,
        callerName: user.name,
        callType
      });

      createNotification(
        calleeId,
        'call',
        `Incoming ${callType === 'video' ? 'Video' : 'Audio'} Call`,
        `${user.name} is calling you.`,
        'messages'
      );
    });

    socket.on('call:accept', ({ callerId, roomId }) => {
      sqlite.prepare(`UPDATE call_logs SET status = 'connected' WHERE room_id = ?`).run(roomId);
      io.to(`user:${callerId}`).emit('call:accepted', {
        roomId,
        calleeId: user.id,
        calleeName: user.name
      });
    });

    socket.on('call:reject', ({ callerId, roomId }) => {
      sqlite.prepare(`UPDATE call_logs SET status = 'declined', ended_at = ? WHERE room_id = ?`).run(new Date().toISOString(), roomId);
      io.to(`user:${callerId}`).emit('call:rejected', {
        roomId,
        calleeId: user.id,
        calleeName: user.name
      });
    });

    socket.on('call:end', ({ peerId, roomId }) => {
      sqlite.prepare(`UPDATE call_logs SET status = 'ended', ended_at = ? WHERE room_id = ?`).run(new Date().toISOString(), roomId);
      if (peerId) {
        io.to(`user:${peerId}`).emit('call:ended', { roomId, by: user.id });
      }
    });

    socket.on('webrtc:offer', ({ targetUserId, offer, roomId }) => {
      io.to(`user:${targetUserId}`).emit('webrtc:offer', { fromUserId: user.id, offer, roomId });
    });

    socket.on('webrtc:answer', ({ targetUserId, answer, roomId }) => {
      io.to(`user:${targetUserId}`).emit('webrtc:answer', { fromUserId: user.id, answer, roomId });
    });

    socket.on('webrtc:ice-candidate', ({ targetUserId, candidate, roomId }) => {
      io.to(`user:${targetUserId}`).emit('webrtc:ice-candidate', { fromUserId: user.id, candidate, roomId });
    });
  });
}
