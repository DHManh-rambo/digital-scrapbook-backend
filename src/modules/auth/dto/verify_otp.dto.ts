import { Transform } from 'class-transformer';
import { IsEmail, Matches } from 'class-validator';

export class verify_otp_dto {
    @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
    @IsEmail()
    email!: string;

    @Matches(/^\d{6}$/)
    code!: string;
}