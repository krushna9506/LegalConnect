import assert from 'node:assert/strict';
import test from 'node:test';
import { canAccessWorkspace } from '../src/roleAccess.ts';

const client = { role: 'customer', practice_type: null, firm_id: null };
const soloLawyer = { role: 'lawyer', practice_type: 'independent', firm_id: null };
const firmLawyer = { role: 'lawyer', practice_type: 'firm', firm_id: 'firm-1' };
const unlinkedFirmLawyer = { role: 'lawyer', practice_type: 'firm', firm_id: null };
const admin = { role: 'admin', practice_type: null, firm_id: null };

test('only lawyers and admin can open the standalone task board', () => {
  assert.equal(canAccessWorkspace(soloLawyer, 'tasks'), true);
  assert.equal(canAccessWorkspace(firmLawyer, 'tasks'), true);
  assert.equal(canAccessWorkspace(client, 'tasks'), false);
  assert.equal(canAccessWorkspace(admin, 'tasks'), true);
});

test('firm workspace requires a firm-linked lawyer or platform admin', () => {
  assert.equal(canAccessWorkspace(firmLawyer, 'firm'), true);
  assert.equal(canAccessWorkspace(soloLawyer, 'firm'), false);
  assert.equal(canAccessWorkspace(unlinkedFirmLawyer, 'firm'), false);
  assert.equal(canAccessWorkspace(client, 'firm'), false);
  assert.equal(canAccessWorkspace(admin, 'firm'), true);
});

test('admin can access all workspaces independently while clients and lawyers stay role-scoped', () => {
  assert.equal(canAccessWorkspace(admin, 'verifications'), true);
  assert.equal(canAccessWorkspace(client, 'verifications'), false);
  assert.equal(canAccessWorkspace(soloLawyer, 'verifications'), false);
  assert.equal(canAccessWorkspace(client, 'contacts'), true);
  assert.equal(canAccessWorkspace(soloLawyer, 'contacts'), true);
  assert.equal(canAccessWorkspace(admin, 'contacts'), true);
  assert.equal(canAccessWorkspace(admin, 'cases'), true);
  assert.equal(canAccessWorkspace(client, 'research'), false);
  assert.equal(canAccessWorkspace(soloLawyer, 'research'), true);
});
