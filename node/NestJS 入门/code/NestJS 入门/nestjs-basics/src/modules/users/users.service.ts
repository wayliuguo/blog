import {
  Injectable,
  NotFoundException,
  OnApplicationShutdown,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from './entities/user.entity';
import { RedisService } from '../../shared/redis/redis.service';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';

export interface UserView {
  id: string;
  username: string;
  email: string;
  phone: string | null;
  age: number | null;
  status: number;
  balance: string;
  createdAt: Date;
}

function toView(user: User): UserView {
  return {
    id: user.id,
    username: user.username,
    email: user.email,
    phone: user.phone,
    age: user.age,
    status: user.status,
    balance: user.balance,
    createdAt: user.createdAt,
  };
}

@Injectable()
export class UsersService implements OnApplicationShutdown {
  private static readonly TTL = 60;

  constructor(
    @InjectRepository(User) private readonly repo: Repository<User>,
    private readonly redis: RedisService,
  ) {}

  onModuleInit(): void {
    console.log('[users] 真实 Repository 已就绪');
  }

  onApplicationShutdown(): void {
    console.log('[users] 关闭');
  }

  // Cache Aside：缓存命中直接返回；miss 才查 MySQL，并把结果写回 Redis
  async findAll(page = 1, size = 10) {
    const key = `user:list:${page}:${size}`;
    const result = await this.redis.getOrLoad<{
      list: UserView[];
      total: number;
    }>(key, UsersService.TTL, async () => {
      const [rows, total] = await this.repo.findAndCount({
        order: { id: 'ASC' },
        skip: (page - 1) * size,
        take: size,
      });
      return { list: rows.map(toView), total };
    });
    return { ...(result.data ?? { list: [], total: 0 }), hit: result.hit };
  }

  async findOne(id: string) {
    const key = `user:${id}`;
    const result = await this.redis.getOrLoad<UserView>(
      key,
      UsersService.TTL,
      async () => {
        const user = await this.repo.findOneBy({ id });
        return user ? toView(user) : null;
      },
    );
    if (!result.data) throw new NotFoundException(`用户 ${id} 不存在`);
    return { data: result.data, hit: result.hit };
  }

  async create(dto: CreateUserDto): Promise<UserView> {
    const result = await this.repo.insert({
      username: dto.username,
      email: dto.email,
      phone: dto.phone ?? null,
      age: dto.age ?? null,
      status: dto.status ?? 1,
      balance: (dto.balance ?? 0).toFixed(2),
    });
    const id = String(result.identifiers[0].id);
    await this.invalidate(id);
    return this.getByIdOrFail(id);
  }

  async update(id: string, dto: UpdateUserDto): Promise<UserView> {
    const current = await this.getByIdOrFail(id);
    const patch: Partial<User> = {};
    if (dto.username !== undefined) patch.username = dto.username;
    if (dto.phone !== undefined) patch.phone = dto.phone;
    if (dto.age !== undefined) patch.age = dto.age;
    if (dto.status !== undefined) patch.status = dto.status;
    if (dto.balance !== undefined) patch.balance = dto.balance.toFixed(2);
    if (Object.keys(patch).length === 0) return current;
    await this.repo.update(id, patch);
    await this.invalidate(id);
    return this.getByIdOrFail(id);
  }

  async remove(id: string): Promise<void> {
    const result = await this.repo.delete(id);
    if (!result.affected) throw new NotFoundException(`用户 ${id} 不存在`);
    await this.invalidate(id);
  }

  private async getByIdOrFail(id: string): Promise<UserView> {
    const user = await this.repo.findOneBy({ id });
    if (!user) throw new NotFoundException(`用户 ${id} 不存在`);
    return toView(user);
  }

  private async invalidate(id: string) {
    await this.redis.delByPrefix('user:list:');
    await this.redis.del(`user:${id}`);
  }
}
