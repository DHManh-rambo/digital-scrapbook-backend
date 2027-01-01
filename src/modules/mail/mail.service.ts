import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createTransport, Transporter } from 'nodemailer';

@Injectable()
export class mail_service {
    private readonly transporter: Transporter;

    constructor(private readonly config_service: ConfigService) {
        const smtp_port = Number(this.config_service.getOrThrow<string>('SMTP_PORT'));

        this.transporter = createTransport({
            host: this.config_service.getOrThrow<string>('SMTP_HOST'),
            port: smtp_port,
            secure: smtp_port === 465,
            auth: {
                user: this.config_service.getOrThrow<string>('SMTP_USER'),
                pass: this.config_service.getOrThrow<string>('SMTP_PASSWORD'),
            },
        });
    }

    async send_otp_email(email: string, code: string): Promise<void> {
        await this.transporter.sendMail({
            from: this.config_service.getOrThrow<string>('SMTP_USER'),
            to: email,
            subject: 'Mã OTP Digital Scrapbook',
            text: `Mã OTP của bạn là ${code}. Mã có hiệu lực trong 5 phút.`,
        });
    }
}