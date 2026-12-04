import {
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class CreateProductDto {
  @IsString({ message: '商品名必须是字符串' })
  @MinLength(2, { message: '商品名至少 2 个字符' })
  @MaxLength(64)
  name: string;

  @IsNumber({ maxDecimalPlaces: 2 }, { message: '价格最多两位小数' })
  @Min(0.01, { message: '价格必须大于 0' })
  price: number;

  @IsInt({ message: '库存必须是整数' })
  @Min(0, { message: '库存不能为负数' })
  stock: number;
}

export class UpdateProductDto {
  @IsOptional()
  @IsString({ message: '商品名必须是字符串' })
  @MinLength(2, { message: '商品名至少 2 个字符' })
  @MaxLength(64)
  name?: string;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 }, { message: '价格最多两位小数' })
  @Min(0.01, { message: '价格必须大于 0' })
  price?: number;

  @IsOptional()
  @IsInt({ message: '库存必须是整数' })
  @Min(0, { message: '库存不能为负数' })
  stock?: number;
}
