-- =====================================================================
-- 00-schema.sql —— 演示库：电商小场景（用户 / 商品 / 订单 / 组织架构 / 异步任务）
-- 运行：docker exec -i pg-demo psql -U postgres -d pg_demo -v ON_ERROR_STOP=1 -f - < 00-schema.sql
-- =====================================================================

DROP TABLE IF EXISTS orders CASCADE;
DROP TABLE IF EXISTS products CASCADE;
DROP TABLE IF EXISTS users CASCADE;
DROP TABLE IF EXISTS employees CASCADE;
DROP TABLE IF EXISTS jobs CASCADE;

CREATE TABLE users (
    id     SERIAL PRIMARY KEY,
    name   TEXT NOT NULL,
    email  TEXT NOT NULL UNIQUE,
    level  INT  NOT NULL DEFAULT 1
);

CREATE TABLE products (
    id             SERIAL PRIMARY KEY,
    name           TEXT NOT NULL,
    category       TEXT NOT NULL,
    price          NUMERIC(10,2) NOT NULL,
    stock          INT  NOT NULL DEFAULT 0,
    description    TEXT NOT NULL DEFAULT '',
    description_en TEXT NOT NULL DEFAULT '',      -- 全文检索演示用（内置分词器只认英文）
    tags           TEXT[] NOT NULL DEFAULT '{}',
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE orders (
    id         SERIAL PRIMARY KEY,
    user_id    INT NOT NULL REFERENCES users(id),
    product_id INT NOT NULL REFERENCES products(id),
    qty        INT NOT NULL,
    amount     NUMERIC(10,2) NOT NULL,
    status     TEXT NOT NULL DEFAULT 'paid',      -- paid / pending / refunded
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 组织架构（递归 CTE 用）
CREATE TABLE employees (
    id         SERIAL PRIMARY KEY,
    name       TEXT NOT NULL,
    manager_id INT REFERENCES employees(id)
);

-- 异步任务队列（SKIP LOCKED 用）
CREATE TABLE jobs (
    id         SERIAL PRIMARY KEY,
    payload    JSONB NOT NULL,
    status     TEXT NOT NULL DEFAULT 'pending',   -- pending / running / done
    locked_by  TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_orders_user ON orders(user_id);
CREATE INDEX idx_orders_prod ON orders(product_id);
CREATE INDEX idx_orders_time ON orders(created_at);

-- ---------------------------------------------------------------------
-- 种子数据
-- ---------------------------------------------------------------------
INSERT INTO users (name, email, level) VALUES
    ('alice', 'alice@demo.com', 3),
    ('bob',   'bob@demo.com',   1),
    ('carol', 'carol@demo.com', 2),
    ('dave',  'dave@demo.com',  1),
    ('erin',  'erin@demo.com',  2);

INSERT INTO products (name, category, price, stock, description, description_en, tags) VALUES
    ('USB-C 充电线', '配件',  29.90, 500, '1 米编织线，支持 60W 快充',   '1m braided cable, 60W fast charging', ARRAY['快充','编织']),
    ('机械键盘',     '外设', 399.00, 120, '87 键热插拔，RGB 背光',       '87-key hot-swap mechanical keyboard', ARRAY['键盘','RGB']),
    ('无线鼠标',     '外设', 199.00, 300, '2.4G 加蓝牙双模',             '2.4G and bluetooth wireless mouse',   ARRAY['鼠标','无线']),
    ('显示器支架',   '配件', 149.00, 200, '单臂全动升降',                'single-arm monitor mount',            ARRAY['支架','桌面']),
    ('扩展坞',       '配件', 269.00, 150, '11 合 1，双 HDMI 输出',       '11-in-1 usb-c hub, dual hdmi',        ARRAY['扩展坞','TypeC']),
    ('降噪耳机',     '音频', 899.00,  80, '主动降噪，40 小时续航',       'active noise cancelling headphones',  ARRAY['耳机','降噪']),
    ('桌面音箱',     '音频', 459.00,  60, '2.0 声道，USB 供电',          '2.0 desktop speakers, usb powered',   ARRAY['音箱','桌面']),
    ('笔记本支架',   '配件',  99.00, 400, '铝合金折叠',                  'aluminum folding laptop stand',       ARRAY['支架','桌面']),
    ('摄像头',       '外设', 259.00,  90, '1080P，自动对焦',             '1080p webcam with autofocus',         ARRAY['摄像头','会议']),
    ('麦克风',       '音频', 329.00,  70, '电容麦，即插即用',            'condenser microphone plug and play',  ARRAY['麦克风','直播']);

-- 订单：让「买了又买」「按天报表」能出结果（alice 买过 2、3、5）
INSERT INTO orders (user_id, product_id, qty, amount, status, created_at) VALUES
    (1, 2, 1, 399.00, 'paid', now() - interval '5 days'),
    (1, 3, 1, 199.00, 'paid', now() - interval '5 days'),
    (2, 2, 1, 399.00, 'paid', now() - interval '4 days'),
    (2, 9, 1, 259.00, 'paid', now() - interval '4 days'),
    (3, 6, 1, 899.00, 'paid', now() - interval '3 days'),
    (3, 10, 1, 329.00, 'paid', now() - interval '3 days'),
    (4, 2, 2, 798.00, 'paid', now() - interval '2 days'),
    (4, 4, 1, 149.00, 'paid', now() - interval '2 days'),
    (5, 3, 1, 199.00, 'paid', now() - interval '1 days'),
    (5, 8, 1,  99.00, 'paid', now() - interval '1 days'),
    (1, 5, 1, 269.00, 'paid', now() - interval '10 days'),
    (2, 5, 1, 269.00, 'paid', now() - interval '9 days'),
    (3, 2, 1, 399.00, 'paid', now() - interval '8 days'),
    (4, 3, 1, 199.00, 'paid', now() - interval '7 days');

-- 组织架构：CEO → 两个总监 → 各带一个组
INSERT INTO employees (name, manager_id) VALUES
    ('CEO',      NULL),
    ('技术总监', 1),
    ('产品总监', 1),
    ('后端组',   2),
    ('前端组',   2),
    ('设计组',   3),
    ('运营组',   3);

INSERT INTO jobs (payload) VALUES
    ('{"type": "send_email", "to": "alice@demo.com"}'),
    ('{"type": "send_sms",   "to": "13800000000"}'),
    ('{"type": "gen_report", "date": "2026-11-28"}'),
    ('{"type": "send_email", "to": "bob@demo.com"}'),
    ('{"type": "resize_img", "id": 42}');
