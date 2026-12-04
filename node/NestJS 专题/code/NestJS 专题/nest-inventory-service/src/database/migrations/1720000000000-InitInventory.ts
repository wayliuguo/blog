import { MigrationInterface, QueryRunner } from 'typeorm';

export class InitInventory1720000000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE products (
        id INT AUTO_INCREMENT PRIMARY KEY,
        name VARCHAR(64) NOT NULL,
        price DECIMAL(10,2) NOT NULL,
        stock INT NOT NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);
    // 演示数据：低库存巡检的阈值是 20，机械键盘故意压到 12 触发告警
    await queryRunner.query(`
      INSERT INTO products (name, price, stock) VALUES
        ('机械键盘', '299.00', 12),
        ('无线鼠标', '99.50', 120),
        ('显示器支架', '159.00', 45)
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE products');
  }
}
