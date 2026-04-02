import bcrypt from 'bcrypt';
import { SignJWT } from 'jose';
import type { UserRepository } from '../../domain/user/UserRepository.js';

export interface AuthResult {
  token: string;
  user: { id: string; email: string };
}

const JWT_SECRET = new TextEncoder().encode(
  process.env.JWT_SECRET ?? 'dev-secret-changeme',
);

export class AuthService {
  constructor(private userRepo: UserRepository) {}

  async signup(email: string, password: string): Promise<AuthResult> {
    const existing = await this.userRepo.findByEmail(email);
    if (existing) throw new Error('Email already registered');
    const passwordHash = await bcrypt.hash(password, 10);
    const user = await this.userRepo.create({ email, passwordHash });
    const token = await this.signToken(user.id, user.email);
    return { token, user: { id: user.id, email: user.email } };
  }

  async signin(email: string, password: string): Promise<AuthResult> {
    const user = await this.userRepo.findByEmail(email);
    if (!user) throw new Error('Invalid credentials');
    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) throw new Error('Invalid credentials');
    const token = await this.signToken(user.id, user.email);
    return { token, user: { id: user.id, email: user.email } };
  }

  private async signToken(userId: string, email: string): Promise<string> {
    return new SignJWT({ email })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(userId)
      .setIssuedAt()
      .setExpirationTime('7d')
      .sign(JWT_SECRET);
  }
}
