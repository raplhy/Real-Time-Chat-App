import jwt from 'jsonwebtoken';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { User } from '../src/models/User';
import { seedDatabase } from '../src/services/seedService';
import { AVATAR_COLORS } from '../src/types/contracts';

const SECRET = process.env.JWT_SECRET as string;

async function registerJane() {
  return request(app).post('/api/auth/register').send({
    username: 'Jane_Dev',
    email: 'JANE@Example.com',
    password: 'Password123',
  });
}

const app = createApp();

describe('Task 2: Auth REST API', () => {
  beforeEach(async () => {
    await seedDatabase();
  });

  describe('POST /api/auth/register', () => {
    it('returns 201 with token and clean UserDTO and cost-12 hash', async () => {
      const res = await registerJane();
      expect(res.status).toBe(201);
      expect(res.body.token).toBeTruthy();
      expect(Object.keys(res.body.user).sort()).toEqual(
        ['avatarColor', 'email', 'id', 'isDemo', 'username'].sort()
      );
      expect(res.body.user).toMatchObject({
        username: 'Jane_Dev',
        email: 'jane@example.com',
        isDemo: false,
      });
      expect(AVATAR_COLORS).toContain(res.body.user.avatarColor);
      const raw = await User.findById(res.body.user.id).select('+passwordHash').lean();
      expect(raw?.passwordHash).toMatch(/^\$2[ab]\$12\$/);
    });

    it('rejects case-insensitive duplicate username and duplicate email with 409', async () => {
      await registerJane();
      const dupName = await request(app).post('/api/auth/register').send({
        username: 'jane_dev',
        email: 'other@example.com',
        password: 'Password123',
      });
      expect(dupName.status).toBe(409);
      expect(dupName.body.error.code).toBe('CONFLICT');
      const dupEmail = await request(app).post('/api/auth/register').send({
        username: 'someone_else',
        email: 'jane@example.com',
        password: 'Password123',
      });
      expect(dupEmail.status).toBe(409);
      expect(dupEmail.body.error.code).toBe('CONFLICT');
    });

    it('rejects invalid username, email and password with 400 and details', async () => {
      const res = await request(app).post('/api/auth/register').send({
        username: 'a!',
        email: 'not-an-email',
        password: 'short',
      });
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(res.body.error.details.username).toBeDefined();
      expect(res.body.error.details.email).toBeDefined();
      expect(res.body.error.details.password).toBeDefined();
    });
  });

  describe('POST /api/auth/login', () => {
    it('logs in with valid credentials', async () => {
      await registerJane();
      const res = await request(app)
        .post('/api/auth/login')
        .send({ email: 'jane@example.com', password: 'Password123' });
      expect(res.status).toBe(200);
      expect(res.body.token).toBeTruthy();
      expect(res.body.user.username).toBe('Jane_Dev');
    });

    it('returns generic 401 for wrong password and unknown email', async () => {
      await registerJane();
      const wrong = await request(app)
        .post('/api/auth/login')
        .send({ email: 'jane@example.com', password: 'WrongPassword1' });
      const unknown = await request(app)
        .post('/api/auth/login')
        .send({ email: 'nobody@example.com', password: 'Password123' });
      for (const res of [wrong, unknown]) {
        expect(res.status).toBe(401);
        expect(res.body.error.code).toBe('AUTH_INVALID');
        expect(res.body.error.message).toBe('Invalid email or password');
      }
    });

    it('returns 400 for invalid body', async () => {
      const res = await request(app).post('/api/auth/login').send({ email: 'x', password: '1' });
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });
  });

  describe('POST /api/auth/demo', () => {
    it('logs in alex and maya with seeded colors', async () => {
      const alex = await request(app).post('/api/auth/demo').send({ account: 'alex' });
      expect(alex.status).toBe(200);
      expect(alex.body.user).toMatchObject({ username: 'Alex', avatarColor: '#0D9488', isDemo: true });
      const maya = await request(app).post('/api/auth/demo').send({ account: 'maya' });
      expect(maya.status).toBe(200);
      expect(maya.body.user).toMatchObject({ username: 'Maya', avatarColor: '#2563EB', isDemo: true });
    });

    it('rejects unknown persona with 400', async () => {
      const res = await request(app).post('/api/auth/demo').send({ account: 'bob' });
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('returns 403 AUTH_INVALID when demo login is disabled', async () => {
      const original = process.env.ENABLE_DEMO_LOGIN;
      process.env.ENABLE_DEMO_LOGIN = 'false';
      try {
        const res = await request(app).post('/api/auth/demo').send({ account: 'alex' });
        expect(res.status).toBe(403);
        expect(res.body.error.code).toBe('AUTH_INVALID');
        expect(res.body.error.message).toBe('Demo login is disabled');
      } finally {
        if (original === undefined) delete process.env.ENABLE_DEMO_LOGIN;
        else process.env.ENABLE_DEMO_LOGIN = original;
      }
    });
  });

  describe('GET /api/auth/me', () => {
    it('returns user for valid bearer token', async () => {
      const reg = await registerJane();
      const res = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${reg.body.token}`);
      expect(res.status).toBe(200);
      expect(res.body.user.id).toBe(reg.body.user.id);
    });

    it('returns 401 AUTH_REQUIRED without header', async () => {
      const res = await request(app).get('/api/auth/me');
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('AUTH_REQUIRED');
    });

    it('returns 401 AUTH_EXPIRED for expired token', async () => {
      const reg = await registerJane();
      const token = jwt.sign({ sub: reg.body.user.id }, SECRET, {
        algorithm: 'HS256',
        expiresIn: -10,
      });
      const res = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`);
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('AUTH_EXPIRED');
    });

    it('returns 401 AUTH_INVALID for malformed and tampered tokens', async () => {
      const reg = await registerJane();
      const malformed = await request(app)
        .get('/api/auth/me')
        .set('Authorization', 'Bearer not.a.jwt');
      expect(malformed.status).toBe(401);
      expect(malformed.body.error.code).toBe('AUTH_INVALID');
      const tampered = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${reg.body.token}x`);
      expect(tampered.status).toBe(401);
      expect(tampered.body.error.code).toBe('AUTH_INVALID');
    });

    it('returns 401 AUTH_INVALID for valid token of a deleted user', async () => {
      const reg = await registerJane();
      await User.deleteOne({ _id: reg.body.user.id });
      const res = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${reg.body.token}`);
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('AUTH_INVALID');
    });
  });

  describe('error envelope', () => {
    it('returns 400 VALIDATION_ERROR for malformed JSON without leaking stack', async () => {
      const res = await request(app)
        .post('/api/auth/login')
        .set('Content-Type', 'application/json')
        .send('{bad');
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(JSON.stringify(res.body)).not.toMatch(/stack|at .*\.js|node_modules/);
    });

    it('returns 404 NOT_FOUND envelope for unknown api route', async () => {
      const res = await request(app).get('/api/unknown');
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('NOT_FOUND');
      expect(typeof res.body.error.message).toBe('string');
    });
  });
});
