import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSystemConfiguration, normalizeEnabledSystems, toggleBusinessSystem } from '../src/services/systems/systemSelection.ts';

test('permite seleccionar cada sistema independientemente', () => {
  for (const system of ['pos', 'customerManagement', 'inventory', 'crm', 'planning']) {
    assert.deepEqual(toggleBusinessSystem([], system), [system]);
  }
});

test('limita la selección a dos sistemas y evita POS más inventario separado', () => {
  assert.deepEqual(toggleBusinessSystem(['pos', 'crm'], 'planning'), ['pos', 'crm']);
  assert.deepEqual(toggleBusinessSystem(['pos'], 'inventory'), ['pos']);
  assert.deepEqual(toggleBusinessSystem(['inventory'], 'pos'), ['pos']);
});

test('normaliza duplicados, opciones desconocidas y conflictos conservando el límite', () => {
  assert.deepEqual(normalizeEnabledSystems(['pos', 'pos', 'inventory', 'unknown', 'crm']), ['pos', 'crm']);
});

test('POS incluye inventario sin habilitar un sistema independiente', () => {
  assert.deepEqual(buildSystemConfiguration(['pos']).pos, { enabled: true, inventoryIncluded: true });
  assert.deepEqual(buildSystemConfiguration(['pos']).inventory, { enabled: false });
});
