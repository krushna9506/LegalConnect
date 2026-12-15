import { db } from '../db/database.js';

export async function logAudit(actor, action, resourceType, resourceId, details = '', firmId = null, ip = '127.0.0.1') {
  if (!actor) return;
  try {
    await db.run(
      `INSERT INTO audit_logs (id, actor_id, actor_name, action, resource_type, resource_id, firm_id, details, timestamp, ip)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      `aud_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      actor.id || 'system',
      actor.name || 'System',
      action,
      resourceType,
      String(resourceId || ''),
      firmId ?? actor.firm_id ?? null,
      details,
      new Date().toISOString(),
      ip
    );
  } catch {
    // Non-blocking audit logging
  }
}
