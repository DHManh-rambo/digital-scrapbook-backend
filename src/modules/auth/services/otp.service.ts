import { BadRequestException, HttpException, HttpStatus, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { createHmac, randomInt, timingSafeEqual } from 'crypto';
import { IsNull, LessThan, Repository } from 'typeorm';
import { mail_service } from '../../mail/mail.service';
import { otp_code_entity, otp_purpose } from '../entities/otp_code.entity';

const otp_lifetime_ms = 5 * 60 * 1000;
const otp_resend_wait_ms = 60 * 1000;
const otp_max_attempts = 5;

@Injectable()
export class otp_service {
    constructor(
        @InjectRepository(otp_code_entity)
        private readonly otp_repository: Repository<otp_code_entity>,
        private readonly mail_sender: mail_service,
        private readonly config_service: ConfigService,
    ) { }

    async create_and_send(email: string, purpose: otp_purpose): Promise<void> {
        const latest_otp = await this.otp_repository.findOne({
            where: { email, purpose },
            order: { id: 'DESC' },
        });
        const now = new Date();

        if (latest_otp && now.getTime() - latest_otp.created_at.getTime() < otp_resend_wait_ms) {
            throw new HttpException('Please wait 60 seconds before asking for a new code', HttpStatus.TOO_MANY_REQUESTS);
        }

        // Old codes stop working
        await this.otp_repository.update({ email, purpose, used_at: IsNull() }, { used_at: now });

        const code = randomInt(0, 1000000).toString().padStart(6, '0');
        const new_otp = await this.otp_repository.save({
            email,
            purpose,
            code_hash: this.hash_code(code),
            expires_at: new Date(now.getTime() + otp_lifetime_ms),
            created_at: now,
        });

        try {
            await this.mail_sender.send_otp_email(email, code);
        } catch {
            // Remove the code so the user can try again immediately
            await this.otp_repository.delete({ id: new_otp.id });
            throw new ServiceUnavailableException('Cannot send email, please try again');
        }
    }

    async verify(email: string, purpose: otp_purpose, code: string): Promise<void> {
        const invalid_message = 'The code is wrong or expired';
        const otp = await this.otp_repository.findOne({
            where: { email, purpose, used_at: IsNull() },
            order: { id: 'DESC' },
        });

        if (!otp || otp.expires_at.getTime() < Date.now()) {
            throw new BadRequestException(invalid_message);
        }

        // Count this try first, so many requests at once cannot pass the limit
        const attempt_result = await this.otp_repository.increment(
            { id: otp.id, attempts: LessThan(otp_max_attempts) },
            'attempts',
            1,
        );

        if (attempt_result.affected !== 1) {
            throw new BadRequestException('Too many tries, please ask for a new code');
        }

        const is_correct = timingSafeEqual(Buffer.from(this.hash_code(code)), Buffer.from(otp.code_hash));

        if (!is_correct) {
            throw new BadRequestException(invalid_message);
        }

        // A code can be used only once
        const use_result = await this.otp_repository.update({ id: otp.id, used_at: IsNull() }, { used_at: new Date() });

        if (use_result.affected !== 1) {
            throw new BadRequestException(invalid_message);
        }
    }

    private hash_code(code: string): string {
        const secret = this.config_service.getOrThrow<string>('OTP_HASH_SECRET');
        return createHmac('sha256', secret).update(code).digest('hex');
    }
}