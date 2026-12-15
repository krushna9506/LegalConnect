import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canAccessConversation,
  canAccessTask,
  canAssignTaskTo,
  canManageCase,
  canSignalCall
} from '../src/utils/access-control.js';

const client = { id: 'client-1', role: 'customer', firm_id: null };
const soloLawyer = { id: 'lawyer-1', role: 'lawyer', practice_type: 'independent', firm_id: null };
const otherSoloLawyer = { id: 'lawyer-2', role: 'lawyer', practice_type: 'independent', firm_id: null };
const firmLawyer = { id: 'firm-lawyer-1', role: 'lawyer', practice_type: 'firm', firm_id: 'firm-1', firm_role: 'Senior Associate' };
const firmAdmin = { id: 'firm-partner-1', role: 'lawyer', practice_type: 'firm', firm_id: 'firm-1', firm_role: 'Managing Partner' };
const otherFirmLawyer = { id: 'firm-lawyer-3', role: 'lawyer', practice_type: 'firm', firm_id: 'firm-2' };
const admin = { id: 'admin-1', role: 'admin', firm_id: null };

test('clients only read visible case tasks and only mutate their own visible tasks', () => {
  const task = { case_id: 'case-1', created_by_id: client.id, is_client_visible: 1 };
  assert.equal(canAccessTask(client, task, true, 'read'), true);
  assert.equal(canAccessTask(client, task, true, 'write'), true);
  assert.equal(canAccessTask(client, { ...task, created_by_id: soloLawyer.id }, true, 'write'), false);
  assert.equal(canAccessTask(client, { ...task, is_client_visible: 0 }, true, 'read'), false);
  assert.equal(canAccessTask(client, task, false, 'read'), false);
});

test('lawyers can manage tasks only in accessible cases or their firm/personal scope; platform admin is blocked', () => {
  const caseTask = { case_id: 'case-1', created_by_id: client.id, is_client_visible: 0 };
  assert.equal(canAccessTask(soloLawyer, caseTask, true, 'read'), true);
  assert.equal(canAccessTask(soloLawyer, caseTask, false, 'write'), false);
  assert.equal(canAccessTask(admin, caseTask, true, 'read'), false);
  assert.equal(canAccessTask(soloLawyer, { created_by_id: soloLawyer.id }, false, 'write'), true);
  assert.equal(canAccessTask(soloLawyer, { created_by_id: otherSoloLawyer.id }, false, 'write'), false);
  assert.equal(canAccessTask(firmLawyer, { firm_id: 'firm-1' }, false, 'write'), true);
  assert.equal(canAccessTask(otherFirmLawyer, { firm_id: 'firm-1' }, false, 'write'), false);
});

test('task assignees are self or lawyers in the same firm with case access', () => {
  assert.equal(canAssignTaskTo(soloLawyer, soloLawyer, true), true);
  assert.equal(canAssignTaskTo(soloLawyer, otherSoloLawyer, true), false);
  assert.equal(canAssignTaskTo(firmAdmin, firmLawyer, true), true);
  assert.equal(canAssignTaskTo(firmLawyer, otherFirmLawyer, true), false);
  assert.equal(canAssignTaskTo(firmAdmin, firmLawyer, false), false);
  assert.equal(canAssignTaskTo(client, soloLawyer, true), false);
  assert.equal(canAssignTaskTo(admin, soloLawyer, true), false);
});

test('only lawyers can manage case fields; platform admin is blocked', () => {
  assert.equal(canManageCase(soloLawyer), true);
  assert.equal(canManageCase(firmAdmin), true);
  assert.equal(canManageCase(client), false);
  assert.equal(canManageCase(admin), false);
  assert.equal(canManageCase(null), false);
});

test('personal chats are strictly participant-only; neither platform admin nor firm admin can read others personal chats', () => {
  const soloChat = {
    channel_type: 'client_lawyer',
    customer_id: client.id,
    lawyer_id: soloLawyer.id,
    firm_id: null
  };
  assert.equal(canAccessConversation(client, soloChat), true);
  assert.equal(canAccessConversation(soloLawyer, soloChat), true);
  assert.equal(canAccessConversation(otherSoloLawyer, soloChat), false);
  assert.equal(canAccessConversation(admin, soloChat), false);

  const associateClientChat = {
    channel_type: 'client_lawyer',
    customer_id: client.id,
    lawyer_id: firmLawyer.id,
    firm_id: 'firm-1'
  };
  assert.equal(canAccessConversation(firmLawyer, associateClientChat), true);
  assert.equal(canAccessConversation(client, associateClientChat), true);
  assert.equal(canAccessConversation(firmAdmin, associateClientChat), false);
  assert.equal(canAccessConversation(admin, associateClientChat), false);

  const firmDm = {
    channel_type: 'firm_dm',
    customer_id: firmLawyer.id,
    lawyer_id: otherFirmLawyer.id,
    firm_id: 'firm-1'
  };
  assert.equal(canAccessConversation(firmAdmin, firmDm), false);

  const firmGroup = { channel_type: 'firm_group', firm_id: 'firm-1' };
  assert.equal(canAccessConversation(firmLawyer, firmGroup), true);
  assert.equal(canAccessConversation(firmAdmin, firmGroup), true);
  assert.equal(canAccessConversation(client, firmGroup), false);
  assert.equal(canAccessConversation(otherFirmLawyer, firmGroup), false);
  assert.equal(canAccessConversation(admin, firmGroup), false);
});

test('call signaling is limited to the two call participants', () => {
  const call = { caller_id: client.id, callee_id: soloLawyer.id };
  assert.equal(canSignalCall(call, client.id, soloLawyer.id), true);
  assert.equal(canSignalCall(call, soloLawyer.id, client.id), true);
  assert.equal(canSignalCall(call, otherSoloLawyer.id, client.id), false);
  assert.equal(canSignalCall(call, client.id, otherSoloLawyer.id), false);
});
