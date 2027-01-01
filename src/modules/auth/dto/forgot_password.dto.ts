import { Transform } from 'class-transformer';
import { IsEmail } from 'class-validator';

export class forgot_password_dto {
    @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
    @IsEmail()
    email!: string;
}