import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity('refresh_tokens')
export class refresh_token_entity {
    @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
    id!: string;

    @Column({ type: 'bigint', unsigned: true })
    user_id!: string;

    @Column({ type: 'varchar', length: 255, unique: true })
    token_hash!: string;

    @Column({ type: 'datetime' })
    expires_at!: Date;

    @Column({ type: 'datetime', nullable: true })
    revoked_at!: Date | null;

    @Column({ type: 'datetime' })
    created_at!: Date;
}