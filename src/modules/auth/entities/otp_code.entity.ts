import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

export type otp_purpose = 'register' | 'reset_password' | 'change_password';

@Entity('otp_codes')
export class otp_code_entity {
    @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
    id!: string;

    @Column({ type: 'varchar', length: 255 })
    email!: string;

    @Column({ type: 'varchar', length: 255 })
    code_hash!: string;

    @Column({ type: 'tinyint', unsigned: true, default: 0 })
    attempts!: number;

    @Column({ type: 'enum', enum: ['register', 'reset_password', 'change_password'] })
    purpose!: otp_purpose;

    @Column({ type: 'datetime' })
    expires_at!: Date;

    @Column({ type: 'datetime', nullable: true })
    used_at!: Date | null;

    @Column({ type: 'datetime' })
    created_at!: Date;
}