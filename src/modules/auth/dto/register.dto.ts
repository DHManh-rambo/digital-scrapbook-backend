import { Transform } from 'class-transformer';
import { IsEmail, IsIn, IsISO8601, IsNotEmpty, IsOptional, IsString, Matches, MaxLength } from 'class-validator';

export class register_dto {
    @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
    @IsString()
    @IsNotEmpty()
    @MaxLength(100)
    name!: string;

    @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
    @IsEmail()
    @MaxLength(255)
    email!: string;

    // Vietnamese phone number, for example 0912345678 or +84912345678
    @IsOptional()
    @Matches(/^(\+84|0)\d{9}$/)
    phone?: string;

    // Format: YYYY-MM-DD
    @IsOptional()
    @Matches(/^\d{4}-\d{2}-\d{2}$/)
    @IsISO8601({ strict: true })
    date_of_birth?: string;

    @IsOptional()
    @IsIn(['male', 'female', 'other'])
    gender?: 'male' | 'female' | 'other';
}