import 'dotenv/config';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import { OAuth2Client } from 'google-auth-library';
import { createHash } from 'crypto';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { mail_service } from '../src/modules/mail/mail.service';

const base_database_name = process.env.DB_NAME || 'digital_scrapbook';
const default_test_database_name = base_database_name.endsWith('_e2e')
    ? base_database_name
    : `${base_database_name}_e2e`;
const test_database_name = process.env.TEST_DB_NAME || default_test_database_name;

if (!test_database_name.endsWith('_e2e')) {
    throw new Error(`Test database name must end with "_e2e", received "${test_database_name}"`);
}

// Set DB_NAME before loading AppModule or data_source
process.env.DB_NAME = test_database_name;

type google_token_payload = {
    sub: string;
    email: string;
    email_verified: boolean;
    name?: string;
    picture?: string;
    hd?: string;
};

type sent_otp_record = {
    email: string;
    code: string;
};

function assert_safe_test_database(database_name: unknown): void {
    if (typeof database_name !== 'string' || !database_name.endsWith('_e2e')) {
        throw new Error(`Refusing to modify unsafe database "${String(database_name)}". Expected suffix "_e2e".`);
    }
}

describe('Auth E2E', () => {
    let app: INestApplication;
    let data_source: DataSource;
    let jwt_service: JwtService;
    let config_service: ConfigService;
    let sent_otps: sent_otp_record[] = [];
    let verify_id_token_spy: jest.SpyInstance;

    const mock_mail_service = {
        send_otp_email: jest.fn(async (email: string, code: string): Promise<void> => {
            sent_otps.push({ email, code });
        }),
    };

    const get_latest_otp_code = (email: string): string => {
        const normalized_email = email.trim().toLowerCase();
        const matching_otps = sent_otps.filter((item) => item.email === normalized_email);
        const latest_otp = matching_otps[matching_otps.length - 1];
        if (!latest_otp) {
            throw new Error(`No OTP email was sent to ${normalized_email}`);
        }
        return latest_otp.code;
    };

    const check_current_database = async (target_data_source: DataSource): Promise<void> => {
        const rows = (await target_data_source.query('SELECT DATABASE() AS database_name')) as Array<{
            database_name: string | null;
        }>;
        assert_safe_test_database(rows[0]?.database_name);
    };

    const clear_database = async (): Promise<void> => {
        await check_current_database(data_source);
        await data_source.query('DELETE FROM refresh_tokens');
        await data_source.query('DELETE FROM auth_providers');
        await data_source.query('DELETE FROM otp_codes');
        await data_source.query('DELETE FROM users');
    };

    const set_otp_created_at_seconds_ago = async (email: string, seconds_ago: number): Promise<void> => {
        await check_current_database(data_source);
        await data_source.query(
            'UPDATE otp_codes SET created_at = DATE_SUB(UTC_TIMESTAMP(), INTERVAL ? SECOND) WHERE email = ?',
            [seconds_ago, email.trim().toLowerCase()],
        );
    };

    const set_otp_expired = async (email: string): Promise<void> => {
        await check_current_database(data_source);
        await data_source.query(
            'UPDATE otp_codes SET expires_at = DATE_SUB(UTC_TIMESTAMP(), INTERVAL 10 SECOND) WHERE email = ?',
            [email.trim().toLowerCase()],
        );
    };

    const mock_google_token = (payload: google_token_payload): void => {
        verify_id_token_spy.mockResolvedValueOnce({
            getPayload: () => payload,
        });
    };

    const register_and_get_otp = async (
        overrides: Record<string, unknown> = {},
    ): Promise<{ email: string; code: string; response: request.Response }> => {
        const email = typeof overrides.email === 'string' ? overrides.email : 'user@example.com';
        const response = await request(app.getHttpServer())
            .post('/auth/register')
            .send({
                name: 'Test User',
                email,
                ...overrides,
            });
        const code = response.status === 201 ? get_latest_otp_code(email) : '';
        return { email, code, response };
    };

    const register_verify_and_get_token = async (email = 'user@example.com'): Promise<string> => {
        const { code } = await register_and_get_otp({ email });
        const verify_response = await request(app.getHttpServer())
            .post('/auth/register/verify-otp')
            .send({ email, code })
            .expect(200);
        return verify_response.body.registration_token as string;
    };

    const create_active_user = async (
        email = 'active@example.com',
        password = 'Password1',
    ): Promise<{ email: string; password: string; access_token: string; refresh_token: string }> => {
        const registration_token = await register_verify_and_get_token(email);
        const set_password_response = await request(app.getHttpServer())
            .post('/auth/register/set-password')
            .send({
                registration_token,
                password,
                confirm_password: password,
            })
            .expect(200);

        return {
            email,
            password,
            access_token: set_password_response.body.access_token as string,
            refresh_token: set_password_response.body.refresh_token as string,
        };
    };

    beforeAll(async () => {
        // Ensure test database exists using the configured MySQL user
        const admin_data_source = new DataSource({
            type: 'mysql',
            host: process.env.DB_HOST || 'localhost',
            port: parseInt(process.env.DB_PORT ?? '3306', 10),
            username: process.env.DB_USER || 'scrapbook',
            password: process.env.DB_PASSWORD || 'scrapbook',
            charset: 'utf8mb4_unicode_ci',
            timezone: 'Z',
        });

        await admin_data_source.initialize();
        try {
            await admin_data_source.query(
                `CREATE DATABASE IF NOT EXISTS \`${test_database_name}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
            );
        } finally {
            await admin_data_source.destroy();
        }

        // Run migrations on the test database before booting the app
        const migration_data_source = new DataSource({
            type: 'mysql',
            host: process.env.DB_HOST || 'localhost',
            port: parseInt(process.env.DB_PORT ?? '3306', 10),
            username: process.env.DB_USER || 'scrapbook',
            password: process.env.DB_PASSWORD || 'scrapbook',
            database: test_database_name,
            charset: 'utf8mb4_unicode_ci',
            timezone: 'Z',
            synchronize: false,
            migrations: ['src/database/migrations/*.{ts,js}'],
        });
        await migration_data_source.initialize();
        try {
            await check_current_database(migration_data_source);
            await migration_data_source.runMigrations();
        } finally {
            await migration_data_source.destroy();
        }

        // Boot NestJS app with mocked mail_service and Google OAuth2Client
        verify_id_token_spy = jest
            .spyOn(OAuth2Client.prototype, 'verifyIdToken')
            .mockRejectedValue(new Error('Unexpected Google call in test'));

        const { AppModule } = await import('../src/app.module');
        const module_fixture: TestingModule = await Test.createTestingModule({
            imports: [AppModule],
        })
            .overrideProvider(mail_service)
            .useValue(mock_mail_service)
            .compile();

        app = module_fixture.createNestApplication();
        app.useGlobalPipes(
            new ValidationPipe({
                whitelist: true,
                forbidNonWhitelisted: true,
                transform: true,
            }),
        );
        await app.init();

        data_source = app.get(DataSource);
        jwt_service = app.get(JwtService);
        config_service = app.get(ConfigService);

        await check_current_database(data_source);
    });

    beforeEach(async () => {
        sent_otps = [];
        mock_mail_service.send_otp_email.mockClear();
        verify_id_token_spy.mockReset();
        verify_id_token_spy.mockRejectedValue(new Error('Unexpected Google call in test'));
        await clear_database();
    });

    afterAll(async () => {
        if (verify_id_token_spy) {
            verify_id_token_spy.mockRestore();
        }
        if (app) {
            await app.close();
        }
    });

    describe('Registration (DK)', () => {
        it('DK01 returns 201, sends OTP, and creates a locked user for valid name and email', async () => {
            const response = await request(app.getHttpServer())
                .post('/auth/register')
                .send({
                    name: 'Nguyen Van A',
                    email: 'dk01@example.com',
                })
                .expect(201);

            expect(response.body.message).toBeDefined();
            expect(mock_mail_service.send_otp_email).toHaveBeenCalledTimes(1);
            expect(get_latest_otp_code('dk01@example.com')).toMatch(/^\d{6}$/);

            const users = (await data_source.query('SELECT email, status, activated_at FROM users WHERE email = ?', [
                'dk01@example.com',
            ])) as Array<{ email: string; status: string; activated_at: Date | null }>;
            expect(users).toHaveLength(1);
            expect(users[0].status).toBe('locked');
            expect(users[0].activated_at).toBeNull();
        });

        it('DK02 returns 400 when name is empty', async () => {
            await request(app.getHttpServer())
                .post('/auth/register')
                .send({
                    name: '   ',
                    email: 'dk02@example.com',
                })
                .expect(400);

            expect(mock_mail_service.send_otp_email).not.toHaveBeenCalled();
        });

        it('DK03 returns 400 when email is invalid', async () => {
            await request(app.getHttpServer())
                .post('/auth/register')
                .send({
                    name: 'Test User',
                    email: 'not-an-email',
                })
                .expect(400);

            expect(mock_mail_service.send_otp_email).not.toHaveBeenCalled();
        });

        it('DK04 returns 400 for invalid phone, date of birth (including future date), or gender', async () => {
            await request(app.getHttpServer())
                .post('/auth/register')
                .send({ name: 'Test User', email: 'dk04a@example.com', phone: '12345' })
                .expect(400);

            await request(app.getHttpServer())
                .post('/auth/register')
                .send({ name: 'Test User', email: 'dk04b@example.com', date_of_birth: '2020-99-99' })
                .expect(400);

            const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
            await request(app.getHttpServer())
                .post('/auth/register')
                .send({ name: 'Test User', email: 'dk04c@example.com', date_of_birth: tomorrow })
                .expect(400);

            await request(app.getHttpServer())
                .post('/auth/register')
                .send({ name: 'Test User', email: 'dk04d@example.com', gender: 'unknown' })
                .expect(400);
        });

        it('DK05 returns 400 when sending extra role=admin property', async () => {
            await request(app.getHttpServer())
                .post('/auth/register')
                .send({
                    name: 'Test User',
                    email: 'dk05@example.com',
                    role: 'admin',
                })
                .expect(400);
        });

        it('DK06 returns 409 when email is already activated', async () => {
            await create_active_user('dk06@example.com');

            await request(app.getHttpServer())
                .post('/auth/register')
                .send({
                    name: 'Another Name',
                    email: 'dk06@example.com',
                })
                .expect(409);
        });

        it('DK07 returns 201 and updates unactivated user without creating duplicates after 60 seconds', async () => {
            await register_and_get_otp({ name: 'Old Name', email: 'dk07@example.com' });
            await set_otp_created_at_seconds_ago('dk07@example.com', 61);

            await request(app.getHttpServer())
                .post('/auth/register')
                .send({
                    name: 'New Name',
                    email: 'dk07@example.com',
                })
                .expect(201);

            const users = (await data_source.query('SELECT name, status FROM users WHERE email = ?', [
                'dk07@example.com',
            ])) as Array<{ name: string; status: string }>;
            expect(users).toHaveLength(1);
            expect(users[0].name).toBe('New Name');
            expect(users[0].status).toBe('locked');
        });
    });

    describe('OTP verification and resend (OTP)', () => {
        it('OTP01 returns 200 with registration_token and keeps account locked for correct code', async () => {
            const { email, code } = await register_and_get_otp({ email: 'otp01@example.com' });

            const response = await request(app.getHttpServer())
                .post('/auth/register/verify-otp')
                .send({ email, code })
                .expect(200);

            expect(typeof response.body.registration_token).toBe('string');

            const users = (await data_source.query('SELECT status, activated_at FROM users WHERE email = ?', [
                email,
            ])) as Array<{ status: string; activated_at: Date | null }>;
            expect(users[0].status).toBe('locked');
            expect(users[0].activated_at).toBeNull();
        });

        it('OTP02 returns 400 for wrong OTP code', async () => {
            const { email, code } = await register_and_get_otp({ email: 'otp02@example.com' });
            const wrong_code = code === '000000' ? '111111' : '000000';

            await request(app.getHttpServer())
                .post('/auth/register/verify-otp')
                .send({ email, code: wrong_code })
                .expect(400);
        });

        it('OTP03 returns 400 when OTP code is expired', async () => {
            const { email, code } = await register_and_get_otp({ email: 'otp03@example.com' });
            await set_otp_expired(email);

            await request(app.getHttpServer())
                .post('/auth/register/verify-otp')
                .send({ email, code })
                .expect(400);
        });

        it('OTP04 returns 400 after 5 wrong attempts even when submitting the correct code', async () => {
            const { email, code } = await register_and_get_otp({ email: 'otp04@example.com' });
            const wrong_code = code === '000000' ? '111111' : '000000';

            for (let attempt = 0; attempt < 5; attempt += 1) {
                await request(app.getHttpServer())
                    .post('/auth/register/verify-otp')
                    .send({ email, code: wrong_code })
                    .expect(400);
            }

            await request(app.getHttpServer())
                .post('/auth/register/verify-otp')
                .send({ email, code })
                .expect(400);
        });

        it('OTP05 returns 400 when reusing an already verified OTP code', async () => {
            const { email, code } = await register_and_get_otp({ email: 'otp05@example.com' });

            await request(app.getHttpServer())
                .post('/auth/register/verify-otp')
                .send({ email, code })
                .expect(200);

            await request(app.getHttpServer())
                .post('/auth/register/verify-otp')
                .send({ email, code })
                .expect(400);
        });

        it('OTP06 returns 429 when resending OTP before 60 seconds', async () => {
            const { email } = await register_and_get_otp({ email: 'otp06@example.com' });

            await request(app.getHttpServer())
                .post('/auth/otp/resend')
                .send({ email })
                .expect(429);
        });

        it('OTP07 returns 400 when using the old OTP code after resending', async () => {
            const { email, code: old_code } = await register_and_get_otp({ email: 'otp07@example.com' });
            await set_otp_created_at_seconds_ago(email, 61);

            await request(app.getHttpServer())
                .post('/auth/otp/resend')
                .send({ email })
                .expect(200);

            await request(app.getHttpServer())
                .post('/auth/register/verify-otp')
                .send({ email, code: old_code })
                .expect(400);
        });
    });

    describe('Set password (MK)', () => {
        it('MK01 returns 200, activates the account, and returns tokens for valid password', async () => {
            const email = 'mk01@example.com';
            const registration_token = await register_verify_and_get_token(email);

            const response = await request(app.getHttpServer())
                .post('/auth/register/set-password')
                .send({
                    registration_token,
                    password: 'Password1',
                    confirm_password: 'Password1',
                })
                .expect(200);

            expect(typeof response.body.access_token).toBe('string');
            expect(typeof response.body.refresh_token).toBe('string');

            const users = (await data_source.query('SELECT status, activated_at FROM users WHERE email = ?', [
                email,
            ])) as Array<{ status: string; activated_at: Date | null }>;
            expect(users[0].status).toBe('active');
            expect(users[0].activated_at).not.toBeNull();
        });

        it('MK02 returns 400 when password lacks length, uppercase, lowercase, or digit', async () => {
            const registration_token = await register_verify_and_get_token('mk02@example.com');
            const invalid_passwords = ['Short1', 'lowercase1', 'UPPERCASE1', 'NoDigitsHere'];

            for (const password of invalid_passwords) {
                await request(app.getHttpServer())
                    .post('/auth/register/set-password')
                    .send({
                        registration_token,
                        password,
                        confirm_password: password,
                    })
                    .expect(400);
            }
        });

        it('MK03 returns 400 when passwords do not match', async () => {
            const registration_token = await register_verify_and_get_token('mk03@example.com');

            await request(app.getHttpServer())
                .post('/auth/register/set-password')
                .send({
                    registration_token,
                    password: 'Password1',
                    confirm_password: 'Password2',
                })
                .expect(400);
        });

        it('MK04 returns 401 for an invalid or expired registration token', async () => {
            await request(app.getHttpServer())
                .post('/auth/register/set-password')
                .send({
                    registration_token: 'invalid.registration.token',
                    password: 'Password1',
                    confirm_password: 'Password1',
                })
                .expect(401);

            const setup_secret = config_service.getOrThrow<string>('JWT_SETUP_SECRET');
            const expired_token = await jwt_service.signAsync(
                { user_id: '1' },
                { secret: setup_secret, expiresIn: -10 },
            );

            await request(app.getHttpServer())
                .post('/auth/register/set-password')
                .send({
                    registration_token: expired_token,
                    password: 'Password1',
                    confirm_password: 'Password1',
                })
                .expect(401);
        });

        it('MK05 returns 400 when reusing registration token after activation', async () => {
            const registration_token = await register_verify_and_get_token('mk05@example.com');

            await request(app.getHttpServer())
                .post('/auth/register/set-password')
                .send({
                    registration_token,
                    password: 'Password1',
                    confirm_password: 'Password1',
                })
                .expect(200);

            await request(app.getHttpServer())
                .post('/auth/register/set-password')
                .send({
                    registration_token,
                    password: 'Password2',
                    confirm_password: 'Password2',
                })
                .expect(400);
        });
    });

    describe('Login (DN)', () => {
        it('DN01 returns 200 with tokens for valid email and password', async () => {
            const user = await create_active_user('dn01@example.com', 'Password1');

            const response = await request(app.getHttpServer())
                .post('/auth/login')
                .send({
                    email: user.email,
                    password: user.password,
                })
                .expect(200);

            expect(typeof response.body.access_token).toBe('string');
            expect(typeof response.body.refresh_token).toBe('string');
        });

        it('DN02 returns 401 for wrong password', async () => {
            const user = await create_active_user('dn02@example.com', 'Password1');

            await request(app.getHttpServer())
                .post('/auth/login')
                .send({
                    email: user.email,
                    password: 'WrongPassword1',
                })
                .expect(401);
        });

        it('DN03 returns 401 for non-existent email', async () => {
            await request(app.getHttpServer())
                .post('/auth/login')
                .send({
                    email: 'missing@example.com',
                    password: 'Password1',
                })
                .expect(401);
        });

        it('DN04 returns 401 when account is not activated', async () => {
            await register_and_get_otp({ email: 'dn04@example.com' });

            await request(app.getHttpServer())
                .post('/auth/login')
                .send({
                    email: 'dn04@example.com',
                    password: 'Password1',
                })
                .expect(401);
        });

        it('DN05 returns 403 when activated account is locked', async () => {
            const user = await create_active_user('dn05@example.com', 'Password1');
            await check_current_database(data_source);
            await data_source.query('UPDATE users SET status = ? WHERE email = ?', ['locked', user.email]);

            await request(app.getHttpServer())
                .post('/auth/login')
                .send({
                    email: user.email,
                    password: user.password,
                })
                .expect(403);
        });
    });

    describe('Google login (GG)', () => {
        it('GG01 returns 200 and creates a user and provider link for a new Google email', async () => {
            mock_google_token({
                sub: 'google-uid-001',
                email: 'gg01@gmail.com',
                email_verified: true,
                name: 'Google User',
                picture: 'https://example.com/avatar.png',
            });

            const response = await request(app.getHttpServer())
                .post('/auth/google')
                .send({ id_token: 'valid-google-token' })
                .expect(200);

            expect(typeof response.body.access_token).toBe('string');
            expect(typeof response.body.refresh_token).toBe('string');

            const users = (await data_source.query('SELECT id, email, status FROM users WHERE email = ?', [
                'gg01@gmail.com',
            ])) as Array<{ id: string; email: string; status: string }>;
            expect(users).toHaveLength(1);
            expect(users[0].status).toBe('active');

            const providers = (await data_source.query(
                'SELECT user_id, provider, provider_uid FROM auth_providers WHERE provider_uid = ?',
                ['google-uid-001'],
            )) as Array<{ user_id: string; provider: string; provider_uid: string }>;
            expect(providers).toHaveLength(1);
            expect(providers[0].provider).toBe('google');
            expect(String(providers[0].user_id)).toBe(String(users[0].id));
        });

        it('GG02 returns 200 without duplicating user or provider link on repeat login', async () => {
            const payload: google_token_payload = {
                sub: 'google-uid-002',
                email: 'gg02@gmail.com',
                email_verified: true,
                name: 'Google User 2',
            };
            mock_google_token(payload);
            await request(app.getHttpServer()).post('/auth/google').send({ id_token: 'token-1' }).expect(200);

            mock_google_token(payload);
            await request(app.getHttpServer()).post('/auth/google').send({ id_token: 'token-2' }).expect(200);

            const users = (await data_source.query('SELECT id FROM users WHERE email = ?', [
                'gg02@gmail.com',
            ])) as Array<{ id: string }>;
            const providers = (await data_source.query(
                'SELECT id FROM auth_providers WHERE provider_uid = ?',
                ['google-uid-002'],
            )) as Array<{ id: string }>;

            expect(users).toHaveLength(1);
            expect(providers).toHaveLength(1);
        });

        it('GG03 returns 401 for an invalid Google token', async () => {
            verify_id_token_spy.mockRejectedValueOnce(new Error('Invalid token'));

            await request(app.getHttpServer())
                .post('/auth/google')
                .send({ id_token: 'invalid-google-token' })
                .expect(401);
        });

        it('GG04 returns 403 when Google account belongs to a locked user', async () => {
            const payload: google_token_payload = {
                sub: 'google-uid-004',
                email: 'gg04@gmail.com',
                email_verified: true,
                name: 'Locked Google User',
            };
            mock_google_token(payload);
            await request(app.getHttpServer()).post('/auth/google').send({ id_token: 'token-1' }).expect(200);

            await check_current_database(data_source);
            await data_source.query('UPDATE users SET status = ? WHERE email = ?', ['locked', 'gg04@gmail.com']);

            mock_google_token(payload);
            await request(app.getHttpServer()).post('/auth/google').send({ id_token: 'token-2' }).expect(403);
        });
    });

    describe('Forgot and reset password (QMK)', () => {
        it('QMK01 returns 200 and sends OTP when email belongs to an active account', async () => {
            const user = await create_active_user('qmk01@example.com');
            mock_mail_service.send_otp_email.mockClear();

            await request(app.getHttpServer())
                .post('/auth/password/forgot')
                .send({ email: user.email })
                .expect(200);

            expect(mock_mail_service.send_otp_email).toHaveBeenCalledTimes(1);
            expect(get_latest_otp_code(user.email)).toMatch(/^\d{6}$/);
        });

        it('QMK02 returns 200 and does not send OTP when email does not exist', async () => {
            await request(app.getHttpServer())
                .post('/auth/password/forgot')
                .send({ email: 'nobody@example.com' })
                .expect(200);

            expect(mock_mail_service.send_otp_email).not.toHaveBeenCalled();
        });

        it('QMK03 resets password and revokes old refresh token when OTP is valid', async () => {
            const user = await create_active_user('qmk03@example.com', 'OldPassword1');
            await request(app.getHttpServer())
                .post('/auth/password/forgot')
                .send({ email: user.email })
                .expect(200);

            const code = get_latest_otp_code(user.email);
            await request(app.getHttpServer())
                .post('/auth/password/reset')
                .send({
                    email: user.email,
                    code,
                    password: 'NewPassword1',
                    confirm_password: 'NewPassword1',
                })
                .expect(200);

            const old_refresh_token_hash = createHash('sha256').update(user.refresh_token).digest('hex');
            const token_rows = (await data_source.query(
                'SELECT revoked_at FROM refresh_tokens WHERE token_hash = ?',
                [old_refresh_token_hash],
            )) as Array<{ revoked_at: Date | null }>;

            expect(token_rows).toHaveLength(1);
            expect(token_rows[0].revoked_at).not.toBeNull();
        });

        it('QMK04 returns 400 when reset OTP is wrong or expired', async () => {
            const user = await create_active_user('qmk04@example.com', 'OldPassword1');
            await request(app.getHttpServer())
                .post('/auth/password/forgot')
                .send({ email: user.email })
                .expect(200);

            const code = get_latest_otp_code(user.email);
            const wrong_code = code === '000000' ? '111111' : '000000';

            await request(app.getHttpServer())
                .post('/auth/password/reset')
                .send({
                    email: user.email,
                    code: wrong_code,
                    password: 'NewPassword1',
                    confirm_password: 'NewPassword1',
                })
                .expect(400);

            await set_otp_expired(user.email);

            await request(app.getHttpServer())
                .post('/auth/password/reset')
                .send({
                    email: user.email,
                    code,
                    password: 'NewPassword1',
                    confirm_password: 'NewPassword1',
                })
                .expect(400);
        });

        it('QMK05 returns 401 when logging in with the old password after reset', async () => {
            const user = await create_active_user('qmk05@example.com', 'OldPassword1');
            await request(app.getHttpServer())
                .post('/auth/password/forgot')
                .send({ email: user.email })
                .expect(200);

            const code = get_latest_otp_code(user.email);
            await request(app.getHttpServer())
                .post('/auth/password/reset')
                .send({
                    email: user.email,
                    code,
                    password: 'NewPassword1',
                    confirm_password: 'NewPassword1',
                })
                .expect(200);

            await request(app.getHttpServer())
                .post('/auth/login')
                .send({
                    email: user.email,
                    password: 'OldPassword1',
                })
                .expect(401);
        });
    });
});
