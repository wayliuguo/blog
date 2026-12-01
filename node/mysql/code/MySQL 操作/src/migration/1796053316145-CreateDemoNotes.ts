import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * migration:generate 生成的迁移（已人工审查裁剪）：
 * generate 对比「全部注册实体」与「库结构」，业务五表是既有表（以库为准，
 * 实体未声明 unsigned/索引等差异会被一并列出），本迁移只保留新表 demo_notes
 * 的建表部分，其余对业务表的改写已手工删除——generate 的产物永远要先审查再执行。
 */
export class CreateDemoNotes1796053316145 implements MigrationInterface {
    name = 'CreateDemoNotes1796053316145'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE TABLE \`demo_notes\` (\`id\` int UNSIGNED NOT NULL AUTO_INCREMENT, \`title\` varchar(128) NOT NULL, \`created_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), PRIMARY KEY (\`id\`)) ENGINE=InnoDB COMMENT="迁移演示表"`
        )
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE \`demo_notes\``)
    }
}
