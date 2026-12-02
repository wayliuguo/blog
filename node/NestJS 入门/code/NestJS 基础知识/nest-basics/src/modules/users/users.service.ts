import {
  Injectable,
  NotFoundException,
  OnApplicationShutdown,
  OnModuleInit,
} from '@nestjs/common';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';

// 基础篇不接数据库：内存里直接放数据，专注演示依赖注入、请求处理链与校验转换
// 数据库集成（TypeORM + 迁移）在「NestJS 专题」板块讲解
export interface UserRow {
  id: string;
  username: string;
  email: string;
  phone: string | null;
  age: number | null;
  status: number;
  balance: string;
  createdAt: Date;
}

@Injectable()
export class UsersService implements OnModuleInit, OnApplicationShutdown {
  private readonly store = new Map<string, UserRow>();
  private seq = 0;

  constructor() {
    const seeds: Array<Omit<UserRow, 'id'>> = [
      {
        username: '张三',
        email: 'zhangsan@example.com',
        phone: '13800000001',
        age: 28,
        status: 1,
        balance: '100.00',
        createdAt: new Date('2026-01-10T02:00:00.000Z'),
      },
      {
        username: '李四',
        email: 'lisi@example.com',
        phone: null,
        age: 35,
        status: 1,
        balance: '200.00',
        createdAt: new Date('2026-01-11T02:00:00.000Z'),
      },
      {
        username: '王五',
        email: 'wangwu@example.com',
        phone: '13800000003',
        age: null,
        status: 2,
        balance: '0.99',
        createdAt: new Date('2026-01-12T02:00:00.000Z'),
      },
    ];
    for (const seed of seeds)
      this.store.set(String(++this.seq), { ...seed, id: String(this.seq) });
  }

  onModuleInit(): void {
    console.log('[users] UsersService 已就绪（内存实现）');
  }

  onApplicationShutdown(): void {
    console.log('[users] 关闭');
  }

  findAll(page = 1, size = 10): { list: UserRow[]; total: number } {
    const rows = [...this.store.values()].sort(
      (a, b) => Number(a.id) - Number(b.id),
    );
    const start = (page - 1) * size;
    return { list: rows.slice(start, start + size), total: rows.length };
  }

  findOne(id: string): UserRow {
    const row = this.store.get(id);
    if (!row) throw new NotFoundException(`用户 ${id} 不存在`);
    return row;
  }

  create(dto: CreateUserDto): UserRow {
    const id = String(++this.seq);
    const row: UserRow = {
      id,
      username: dto.username,
      email: dto.email,
      phone: dto.phone ?? null,
      age: dto.age ?? null,
      status: dto.status ?? 1,
      balance: (dto.balance ?? 0).toFixed(2),
      createdAt: new Date(),
    };
    this.store.set(id, row);
    return row;
  }

  update(id: string, dto: UpdateUserDto): UserRow {
    const current = this.findOne(id);
    const next: UserRow = { ...current };
    if (dto.username !== undefined) next.username = dto.username;
    if (dto.phone !== undefined) next.phone = dto.phone;
    if (dto.age !== undefined) next.age = dto.age;
    if (dto.status !== undefined) next.status = dto.status;
    if (dto.balance !== undefined) next.balance = dto.balance.toFixed(2);
    this.store.set(id, next);
    return next;
  }

  remove(id: string): void {
    if (!this.store.delete(id)) {
      throw new NotFoundException(`用户 ${id} 不存在`);
    }
  }

  count(): number {
    return this.store.size;
  }
}
