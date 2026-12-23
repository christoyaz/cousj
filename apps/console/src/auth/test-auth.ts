// A whole AuthContextValue for page tests: every call is a vi.fn() that a test overrides where it matters.
import { vi } from 'vitest';
import type { AuthContextValue } from './AuthProvider';

export function fakeAuth(over: Partial<AuthContextValue> = {}): AuthContextValue {
  return {
    signIn: vi.fn(() => Promise.resolve(true)),
    completeSignIn: vi.fn(() => Promise.resolve('signed_in' as const)),
    startStaffSession: vi.fn(() => Promise.resolve('ready' as const)),
    beginMfa: vi.fn(() => Promise.resolve({ kind: 'failed' as const })),
    verifyMfa: vi.fn(() => Promise.resolve('verified' as const)),
    endLocal: vi.fn(() => Promise.resolve()),
    endReason: null,
    staff: null,
    startedAt: null,
    ...over,
  };
}
