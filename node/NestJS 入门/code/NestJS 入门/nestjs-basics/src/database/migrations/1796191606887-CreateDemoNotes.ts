import { MigrationInterface, QueryRunner } from 'typeorm';

// 真实迁移：应用启动时 migrationsRun=true 自动执行，CLI 也能手动 run/revert
export class CreateDemoNotes1796191606887 implements MigrationInterface {
  name = 'CreateDemoNotes1796191606887';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'CREATE TABLE IF NOT EXISTS `demo_notes` (`id` int UNSIGNED NOT NULL AUTO_INCREMENT, `title` varchar(128) NOT NULL, `created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), PRIMARY KEY (`id`)) ENGINE=InnoDB COMMENT="迁移演示表"',
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE IF EXISTS `demo_notes`');
  }
}
