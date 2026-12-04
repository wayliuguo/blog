import {
  IsInt,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class CreateOrderDto {
  @IsString({ message: '用户名必须是字符串' })
  @MinLength(2, { message: '用户名至少 2 个字符' })
  @MaxLength(64)
  userName: string;

  @IsInt({ message: '商品 ID 必须是整数' })
  productId: number;

  @IsInt({ message: '购买数量必须是整数' })
  @Min(1, { message: '至少买 1 件' })
  @Max(10, { message: '单笔最多 10 件' })
  quantity: number;
}
