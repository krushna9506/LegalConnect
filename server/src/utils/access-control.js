export function canAccessTask(user, task, hasCaseAccess, action = 'read') {
  if (!user || !task) return false;
  if (user.role === 'admin') return true;

  const isVisibleToClient = Boolean(task.is_client_visible);
  if (task.case_id) {
    if (!hasCaseAccess) return false;
    if (user.role === 'lawyer') return true;
    return user.role === 'customer' &&
      isVisibleToClient &&
      (action === 'read' || task.created_by_id === user.id);
  }

  if (user.role === 'customer') {
    return task.created_by_id === user.id &&
      (action !== 'read' || isVisibleToClient);
  }
  if (user.role !== 'lawyer') return false;

  return task.created_by_id === user.id ||
    task.assigned_to_id === user.id ||
    (user.practice_type === 'firm' && Boolean(user.firm_id) && task.firm_id === user.firm_id);
}

export function canAssignTaskTo(user, assignee, assigneeCanAccessCase = true) {
  if (!user) return false;
  if (user.role === 'admin') return true;
  if (!assignee) return true;
  if (assignee.id === user.id) return user.role === 'customer' || user.role === 'lawyer';

  return user.role === 'lawyer' &&
    user.practice_type === 'firm' &&
    Boolean(user.firm_id) &&
    assignee.role === 'lawyer' &&
    assignee.firm_id === user.firm_id &&
    assigneeCanAccessCase;
}

export function canManageCase(user) {
  return user?.role === 'lawyer' || user?.role === 'admin';
}

export function canAccessConversation(user, conversation) {
  if (!user || !conversation) return false;
  if (user.role === 'admin') return true;
  const channelType = conversation.channel_type || 'client_lawyer';

  if (channelType === 'firm_group') {
    return user.role === 'lawyer' &&
      user.practice_type === 'firm' &&
      Boolean(user.firm_id) &&
      conversation.firm_id === user.firm_id;
  }
  if (channelType === 'firm_dm') {
    return user.role === 'lawyer' &&
      user.practice_type === 'firm' &&
      Boolean(user.firm_id) &&
      conversation.firm_id === user.firm_id &&
      (conversation.customer_id === user.id || conversation.lawyer_id === user.id);
  }
  if (user.role === 'customer') return conversation.customer_id === user.id;
  if (user.role === 'lawyer') {
    if (conversation.lawyer_id === user.id) return true;
    return user.practice_type === 'firm' &&
      Boolean(user.firm_id) &&
      conversation.firm_id === user.firm_id;
  }
  return false;
}

export function canSignalCall(call, userId, peerId) {
  return Boolean(
    call &&
    userId &&
    peerId &&
    userId !== peerId &&
    ((call.caller_id === userId && call.callee_id === peerId) ||
      (call.callee_id === userId && call.caller_id === peerId))
  );
}
