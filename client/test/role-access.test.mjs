import assert from 'node:assert/strict';
import test from 'node:test';
import { canAccessWorkspace } from '../src/roleAccess.ts';

const client = { role: 'customer', practice_type: null, firm_id: null };
const soloLawyer = { role: 'lawyer', practice_type: 'independent', firm_id: null };
const firmLawyer = { role: 'lawyer', practice_type: 'firm', firm_id: 'firm-1' };
const unlinkedFirmLawyer = { role: 'lawyer', practice_type: 'firm', firm_id: null };
const admin = { role: 'admin', practice_type: null, firm_id: null };

test('only lawyers can open the standalone task board', () => {
  assert.equal(canAccessWorkspace(soloLawyer, 'tasks'), true);
  assert.equal(canAccessWorkspace(firmLawyer, 'tasks'), true);
  assert.equal(canAccessWorkspace(client, 'tasks'), false);
  assert.equal(canAccessWorkspace(admin, 'tasks'), false);
});

test('firm workspace requires a lawyer linked to a firm', () => {
  assert.equal(canAccessWorkspace(firmLawyer, 'firm'), true);
  assert.equal(canAccessWorkspace(soloLawyer, 'firm'), false);
  assert.equal(canAccessWorkspace(unlinkedFirmLawyer, 'firm'), false);
  assert.equal(canAccessWorkspace(client, 'firm'), false);
  assert.equal(canAccessWorkspace(admin, 'firm'), false);
});

test('platform admin is blocked from private messages, cases, docs, and client/lawyer workspaces', () => {
  assert.equal(canAccessWorkspace(admin, 'verifications'), true);
  assert.equal(canAccessWorkspace(admin, 'complaints'), true);
  assert.equal(canAccessWorkspace(client, 'verifications'), false);
  assert.equal(canAccessWorkspace(soloLawyer, 'verifications'), false);
  assert.equal(canAccessWorkspace(client, 'contacts'), true);
  assert.equal(canAccessWorkspace(soloLawyer, 'contacts'), true);
  assert.equal(canAccessWorkspace(admin, 'contacts'), false);
  assert.equal(canAccessWorkspace(admin, 'cases'), false);
  assert.equal(canAccessWorkspace(admin, 'messages'), false);
  assert.equal(canAccessWorkspace(admin, 'documents'), false);
  assert.equal(canAccessWorkspace(client, 'research'), false);
  assert.equal(canAccessWorkspace(soloLawyer, 'research'), true);
});
