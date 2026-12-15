import { db } from '../db/database.js';

let ioInstance = null;

export function setNotificationSocket(io) {
  ioInstance = io;
}

export function getIO() {
  return ioInstance;
}

export async function createNotification(userId, type, title, body, linkTab = 'contacts') {
  if (!userId) return null;
  const notif = {
    id: `notif_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
    user_id: userId,
    type,
    title,
    body,
    link_tab: linkTab,
    is_read: 0,
    created_at: new Date().toISOString()
  };
  await db.run(
    `INSERT INTO notifications (id, user_id, type, title, body, link_tab, is_read, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    notif.id, notif.user_id, notif.type, notif.title, notif.body, notif.link_tab, 0, notif.created_at
  );

  if (ioInstance) {
    ioInstance.to(`user:${userId}`).emit('notification:new', { ...notif, is_read: false });
  }
  return notif;
}
