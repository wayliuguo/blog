-- ============================================================
-- visitor_gate 建库 + 建表 + 种子数据
-- 运行（Docker mysql-demo 容器，密码 root）：
--   docker cp sql/schema.sql mysql-demo:/tmp/vg.sql
--   docker exec mysql-demo sh -c "mysql -uroot -proot --default-character-set=utf8mb4 < /tmp/vg.sql"
-- ============================================================

CREATE DATABASE IF NOT EXISTS visitor_gate DEFAULT CHARSET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE visitor_gate;

-- 部门表：RBAC 数据权限的划分单位
CREATE TABLE IF NOT EXISTS departments (
  id         INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name       VARCHAR(64)  NOT NULL COMMENT '部门名称',
  created_at DATETIME(6)  NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  updated_at DATETIME(6)  NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id),
  UNIQUE KEY uq_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='部门表';

-- 用户表：三种角色 employee=员工 / admin=行政管理员 / guard=门卫
CREATE TABLE IF NOT EXISTS users (
  id            INT UNSIGNED NOT NULL AUTO_INCREMENT,
  username      VARCHAR(64)  NOT NULL COMMENT '登录名',
  password_hash VARCHAR(128) NOT NULL COMMENT 'bcrypt 哈希',
  real_name     VARCHAR(64)  NOT NULL COMMENT '真实姓名',
  role          VARCHAR(16)  NOT NULL COMMENT 'employee/admin/guard',
  department_id INT UNSIGNED NULL COMMENT '所属部门（门卫为 NULL）',
  created_at    DATETIME(6)  NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  updated_at    DATETIME(6)  NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id),
  UNIQUE KEY uq_username (username),
  KEY idx_department (department_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='用户表';

-- 访客档案表：与预约 1:N（一个访客可以多次到访）
CREATE TABLE IF NOT EXISTS visitors (
  id         INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name       VARCHAR(64)  NOT NULL COMMENT '访客姓名',
  phone      VARCHAR(20)  NOT NULL COMMENT '手机号',
  id_number  VARCHAR(32)  NULL COMMENT '证件号（脱敏存储）',
  photo_url  VARCHAR(512) NULL COMMENT '访客照片（上传接口返回的相对路径）',
  created_at DATETIME(6)  NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  updated_at DATETIME(6)  NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id),
  KEY idx_phone (phone)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='访客档案表';

-- 预约表：核心业务表，状态机见文章 01
-- status: pending待审批 / approved已通过 / rejected已驳回 / checked_in已核销 / expired已失效 / archived已归档
CREATE TABLE IF NOT EXISTS appointments (
  id            INT UNSIGNED NOT NULL AUTO_INCREMENT,
  visitor_id    INT UNSIGNED NOT NULL COMMENT '访客 ID',
  host_id       INT UNSIGNED NOT NULL COMMENT '接待员工（发起人）',
  department_id INT UNSIGNED NOT NULL COMMENT '到访部门（数据权限按它划分）',
  purpose       VARCHAR(255) NOT NULL COMMENT '来访事由',
  visit_start   DATETIME     NOT NULL COMMENT '到访开始时间',
  visit_end     DATETIME     NOT NULL COMMENT '到访结束时间',
  status        VARCHAR(16)  NOT NULL DEFAULT 'pending' COMMENT '状态机',
  version       INT          NOT NULL DEFAULT 1 COMMENT '乐观锁：防并发审批',
  approved_by   INT UNSIGNED NULL COMMENT '审批人',
  approved_at   DATETIME     NULL COMMENT '审批时间',
  checked_in_at DATETIME     NULL COMMENT '核销时间',
  reminded_at   DATETIME     NULL COMMENT '已发送到访提醒的时间（幂等标记）',
  created_at    DATETIME(6)  NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  updated_at    DATETIME(6)  NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id),
  KEY idx_department_status (department_id, status),
  KEY idx_host (host_id),
  KEY idx_visit_start (visit_start)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='访客预约表';

-- 核销记录表：门卫每次扫码核销落一条
CREATE TABLE IF NOT EXISTS checkin_records (
  id             INT UNSIGNED NOT NULL AUTO_INCREMENT,
  appointment_id INT UNSIGNED NOT NULL COMMENT '预约 ID',
  guard_id       INT UNSIGNED NOT NULL COMMENT '核销门卫',
  method         VARCHAR(16)  NOT NULL DEFAULT 'qrcode' COMMENT '核销方式',
  checked_at     DATETIME     NOT NULL COMMENT '核销时间',
  created_at     DATETIME(6)  NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id),
  UNIQUE KEY uq_appointment (appointment_id) COMMENT '一个预约只核销一次',
  KEY idx_guard (guard_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='核销记录表';

-- ============ 种子数据 ============
-- 密码统一 123456（bcrypt hash，cost=10）
INSERT INTO departments (name) VALUES ('技术部'), ('行政部'), ('市场部');

INSERT INTO users (username, password_hash, real_name, role, department_id) VALUES
 ('employee01', '$2a$10$VTVmfCaA70vMUHCUFvgYkOL53nv9aiz4xzYA4jIkpIT6j/ZKJ0.6C', '王员工', 'employee', 1),
 ('employee02', '$2a$10$VTVmfCaA70vMUHCUFvgYkOL53nv9aiz4xzYA4jIkpIT6j/ZKJ0.6C', '李员工', 'employee', 2),
 ('admin01',    '$2a$10$VTVmfCaA70vMUHCUFvgYkOL53nv9aiz4xzYA4jIkpIT6j/ZKJ0.6C', '张行政', 'admin',    2),
 ('guard01',    '$2a$10$VTVmfCaA70vMUHCUFvgYkOL53nv9aiz4xzYA4jIkpIT6j/ZKJ0.6C', '赵门卫', 'guard', NULL);

INSERT INTO visitors (name, phone, id_number) VALUES
 ('陈访客', '13800000001', '110101199001011234'),
 ('刘访客', '13800000002', '110101199002022345');
