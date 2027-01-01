import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

@Entity('users')
export class user_entity {
    @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
    id!: string;

    @Column({ type: 'varchar', length: 255, unique: true })
    email!: string;

    @Column({ type: 'varchar', length: 255, nullable: true })
    password_hash!: string | null;

    @Column({ type: 'varchar', length: 100 })
    name!: string;

    @Column({ type: 'varchar', length: 20, nullable: true })
    phone!: string | null;

    @Column({ type: 'date', nullable: true })
    date_of_birth!: string | null;

    @Column({ type: 'enum', enum: ['male', 'female', 'other'], nullable: true })
    gender!: 'male' | 'female' | 'other' | null;

    @Column({ type: 'varchar', length: 500, nullable: true })
    avatar_url!: string | null;

    @Column({ type: 'varchar', length: 255, nullable: true })
    avatar_public_id!: string | null;

    @Column({ type: 'enum', enum: ['user', 'admin'], default: 'user' })
    role!: 'user' | 'admin';

    @Column({ type: 'enum', enum: ['active', 'locked'], default: 'locked' })
    status!: 'active' | 'locked';

    @Column({ type: 'datetime', nullable: true })
    activated_at!: Date | null;

    @Column({ type: 'varchar', length: 10, default: 'vi' })
    language!: string;

    @Column({ type: 'enum', enum: ['light', 'dark', 'system'], default: 'system' })
    theme!: 'light' | 'dark' | 'system';

    @Column({ type: 'json', nullable: true })
    settings!: Record<string, unknown> | null;

    @CreateDateColumn({ type: 'datetime' })
    created_at!: Date;

    @UpdateDateColumn({ type: 'datetime' })
    updated_at!: Date;
}