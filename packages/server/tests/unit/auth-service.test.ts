import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AuthService } from '../../src/application/auth/AuthService.js';
import type { UserRepository, User } from '../../src/domain/user/UserRepository.js';

// Mock bcrypt to keep tests fast (no real hashing)
vi.mock('bcrypt', () => ({
  default: {
    hash: vi.fn().mockResolvedValue('hashed-password'),
    compare: vi.fn(),
  },
}));

import bcrypt from 'bcrypt';

const TEST_USER: User = {
  id: '11111111-1111-1111-1111-111111111111',
  email: 'alice@example.com',
  passwordHash: 'hashed-password',
  createdAt: new Date(),
};

function makeRepo(overrides: Partial<UserRepository> = {}): UserRepository {
  return {
    findByEmail: vi.fn().mockResolvedValue(null),
    findById: vi.fn().mockResolvedValue(null),
    create: vi.fn().mockResolvedValue(TEST_USER),
    ...overrides,
  };
}

describe('AuthService.signup', () => {
  it('returns a token and user on success', async () => {
    const service = new AuthService(makeRepo());
    const result = await service.signup('alice@example.com', 'password123');

    expect(result.token).toBeTruthy();
    expect(result.user).toEqual({ id: TEST_USER.id, email: TEST_USER.email });
  });

  it('throws when email is already registered', async () => {
    const repo = makeRepo({ findByEmail: vi.fn().mockResolvedValue(TEST_USER) });
    const service = new AuthService(repo);

    await expect(service.signup('alice@example.com', 'password123')).rejects.toThrow(
      'Email already registered',
    );
  });
});

describe('AuthService.signin', () => {
  beforeEach(() => {
    vi.mocked(bcrypt.compare).mockResolvedValue(true as never);
  });

  it('returns a token and user with correct credentials', async () => {
    const repo = makeRepo({ findByEmail: vi.fn().mockResolvedValue(TEST_USER) });
    const service = new AuthService(repo);

    const result = await service.signin('alice@example.com', 'password123');

    expect(result.token).toBeTruthy();
    expect(result.user).toEqual({ id: TEST_USER.id, email: TEST_USER.email });
  });

  it('throws when email is not found', async () => {
    const service = new AuthService(makeRepo());

    await expect(service.signin('nobody@example.com', 'password123')).rejects.toThrow(
      'Invalid credentials',
    );
  });

  it('throws when password is wrong', async () => {
    vi.mocked(bcrypt.compare).mockResolvedValue(false as never);
    const repo = makeRepo({ findByEmail: vi.fn().mockResolvedValue(TEST_USER) });
    const service = new AuthService(repo);

    await expect(service.signin('alice@example.com', 'wrong')).rejects.toThrow(
      'Invalid credentials',
    );
  });
});
