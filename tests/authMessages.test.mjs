import test from 'node:test';
import assert from 'node:assert/strict';
import { getAuthErrorMessage, isValidEmail, maskEmail, validateNewPassword } from '../src/lib/firebase/authMessages.ts';

test('auth form validation normalizes email and enforces the shared password policy', () => {
  assert.equal(isValidEmail(' person@example.mx '), true);
  assert.equal(isValidEmail('invalid-email'), false);
  assert.equal(validateNewPassword('short1'), 'Usa al menos 8 caracteres.');
  assert.equal(validateNewPassword('onlyletters'), 'Combina al menos una letra y un número.');
  assert.equal(validateNewPassword('secure123'), undefined);
});

test('authentication error copy does not reveal account existence or provider details', () => {
  const missing = getAuthErrorMessage({ code: 'auth/user-not-found' }, 'login');
  const invalidPassword = getAuthErrorMessage({ code: 'auth/wrong-password' }, 'login');
  assert.equal(missing, invalidPassword);
  assert.doesNotMatch(getAuthErrorMessage({ code: 'auth/user-disabled' }, 'login'), /disabled|auth\//i);
  assert.doesNotMatch(getAuthErrorMessage({ code: 'auth/email-already-in-use' }, 'register'), /auth\/|registered/i);
});

test('email masking preserves only a small, useful part of the address', () => {
  assert.equal(maskEmail('maria@example.mx'), 'm•••@example.mx');
  assert.equal(maskEmail('invalid'), '');
});
