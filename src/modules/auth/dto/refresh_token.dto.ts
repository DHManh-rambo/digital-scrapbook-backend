import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

// Used for both refresh and logout
export class refresh_token_dto {
    @IsString()
    @IsNotEmpty()
    @MaxLength(200)
    refresh_token!: string;
}