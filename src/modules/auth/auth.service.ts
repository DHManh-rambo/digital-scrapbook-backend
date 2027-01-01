import { BadRequestException, ConflictException, ForbiddenException, HttpException, HttpStatus, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { compare, hash } from 'bcrypt';
import { IsNull, Repository } from 'typeorm';
import { user_entity } from '../users/entities/user.entity';
import { forgot_password_dto } from './dto/forgot_password.dto';
import { google_login_dto } from './dto/google_login.dto';
import { login_dto } from './dto/login.dto';
import { register_dto } from './dto/register.dto';
import { resend_otp_dto } from './dto/resend_otp.dto';
import { reset_password_dto } from './dto/reset_password.dto';
import { set_password_dto } from './dto/set_password.dto';
import { verify_otp_dto } from './dto/verify_otp.dto';
import { google_auth_service } from './services/google_auth.service';
import { otp_service } from './services/otp.service';
import { token_service } from './services/token.service';
import { refresh_token_dto } from './dto/refresh_token.dto';

const registration_token_lifetime_seconds = 10 * 60;
const password_hash_rounds = 12;

@Injectable()
export class AuthService {
    constructor(
        @InjectRepository(user_entity)
        private readonly user_repository: Repository<user_entity>,
        private readonly otp_manager: otp_service,
        private readonly token_manager: token_service,
        private readonly google_manager: google_auth_service,
        private readonly jwt_service: JwtService,
        private readonly config_service: ConfigService,
    ) { }

    async register(data: register_dto) {
        if (data.date_of_birth && new Date(data.date_of_birth) > new Date()) {
            throw new BadRequestException('Date of birth cannot be in the future');
        }

        const existing_user = await this.user_repository.findOne({ where: { email: data.email } });

        if (existing_user && existing_user.activated_at) {
            throw new ConflictException('Email is already used');
        }

        // Create a new user, or update a user who did not finish registration
        await this.user_repository.save({
            id: existing_user?.id,
            email: data.email,
            name: data.name,
            phone: data.phone ?? null,
            date_of_birth: data.date_of_birth ?? null,
            gender: data.gender ?? null,
            status: 'locked',
        });

        await this.otp_manager.create_and_send(data.email, 'register');

        return { message: 'A code was sent to your email' };
    }

    async resend_register_otp(data: resend_otp_dto) {
        const user = await this.user_repository.findOne({ where: { email: data.email } });

        if (user && !user.activated_at) {
            await this.otp_manager.create_and_send(data.email, 'register');
        }

        return { message: 'If this email is waiting for activation, a code was sent' };
    }

    async verify_register_otp(data: verify_otp_dto) {
        const user = await this.user_repository.findOne({
            where: { email: data.email, activated_at: IsNull() },
        });

        if (!user) {
            throw new BadRequestException('The code is wrong or expired');
        }

        await this.otp_manager.verify(data.email, 'register', data.code);

        // This token proves that the user passed the OTP step
        const registration_token = await this.jwt_service.signAsync(
            { user_id: user.id },
            {
                secret: this.config_service.getOrThrow<string>('JWT_SETUP_SECRET'),
                expiresIn: registration_token_lifetime_seconds,
            },
        );

        return { registration_token };
    }

    async set_password(data: set_password_dto) {
        if (data.password !== data.confirm_password) {
            throw new BadRequestException('Passwords do not match');
        }

        const user_id = await this.read_registration_token(data.registration_token);
        const password_hash = await hash(data.password, password_hash_rounds);

        // Only an account that is not activated can be updated here
        const update_result = await this.user_repository.update(
            { id: user_id, activated_at: IsNull() },
            { password_hash, status: 'active', activated_at: new Date() },
        );

        if (update_result.affected !== 1) {
            throw new BadRequestException('This account is already activated or does not exist');
        }

        const user = await this.user_repository.findOneByOrFail({ id: user_id });
        return this.token_manager.create_session(user);
    }

    async login(data: login_dto) {
        const user = await this.user_repository.findOne({ where: { email: data.email } });
        const wrong_message = 'Wrong email or password';

        if (!user || !user.password_hash) {
            throw new UnauthorizedException(wrong_message);
        }

        const is_password_correct = await compare(data.password, user.password_hash);

        if (!is_password_correct) {
            throw new UnauthorizedException(wrong_message);
        }

        if (user.status === 'locked') {
            throw new ForbiddenException('This account is locked');
        }

        return this.token_manager.create_session(user);
    }

    async forgot_password(data: forgot_password_dto) {
        const user = await this.user_repository.findOne({ where: { email: data.email } });

        if (user && user.password_hash && user.status === 'active') {
            try {
                await this.otp_manager.create_and_send(data.email, 'reset_password');
            } catch (error) {
                const is_too_soon = error instanceof HttpException && error.getStatus() === HttpStatus.TOO_MANY_REQUESTS;

                // Stay silent, so nobody can learn which emails have an account
                if (!is_too_soon) {
                    throw error;
                }
            }
        }

        return { message: 'If this email has an account, a code was sent' };
    }

    async reset_password(data: reset_password_dto) {
        if (data.password !== data.confirm_password) {
            throw new BadRequestException('Passwords do not match');
        }

        const user = await this.user_repository.findOne({ where: { email: data.email } });

        if (!user || !user.password_hash || user.status !== 'active') {
            throw new BadRequestException('The code is wrong or expired');
        }

        await this.otp_manager.verify(data.email, 'reset_password', data.code);

        const password_hash = await hash(data.password, password_hash_rounds);
        await this.user_repository.update({ id: user.id }, { password_hash });
        await this.token_manager.revoke_all_sessions(user.id);

        return { message: 'Password was changed' };
    }

    async google_login(data: google_login_dto) {
        const user = await this.google_manager.find_or_create_user(data.id_token);
        return this.token_manager.create_session(user);
    }

    private async read_registration_token(registration_token: string): Promise<string> {
        try {
            const payload = await this.jwt_service.verifyAsync<{ user_id: string }>(registration_token, {
                secret: this.config_service.getOrThrow<string>('JWT_SETUP_SECRET'),
            });
            return payload.user_id;
        } catch {
            throw new UnauthorizedException('Registration session expired, please register again');
        }
    }
    async refresh(data: refresh_token_dto) {
        return this.token_manager.refresh_session(data.refresh_token);
    }

    async logout(data: refresh_token_dto) {
        await this.token_manager.revoke_session(data.refresh_token);
        return { message: 'Logged out' };
    }
}