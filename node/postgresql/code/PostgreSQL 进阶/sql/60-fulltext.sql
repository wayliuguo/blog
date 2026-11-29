-- =====================================================================
-- 60-fulltext.sql —— 全文检索与模糊搜索
-- 运行：docker exec -i pg-demo psql -U postgres -d pg_demo -v ON_ERROR_STOP=1 -f - < 60-fulltext.sql
-- 说明：内置分词器不认中文（中文要 zhparser 扩展，生产上更多直接上 ES）。
--       本脚本演示两条路：英文用 tsvector，中文模糊用 pg_trgm。
-- =====================================================================

-- ① 英文全文检索：生成列 + GIN 索引
ALTER TABLE products ADD COLUMN search tsvector
    GENERATED ALWAYS AS (to_tsvector('english', description_en)) STORED;

CREATE INDEX idx_products_search ON products USING GIN (search);

-- @@ 全文匹配操作符：& 与 / | 或
SELECT name, description_en FROM products
WHERE search @@ to_tsquery('english', 'wireless & mouse');
-- 预期命中：无线鼠标

SELECT name FROM products
WHERE search @@ to_tsquery('english', 'usb | fast');
-- 预期命中：USB-C 充电线、扩展坞、桌面音箱（"usb powered"）

-- ② pg_trgm：三元组模糊匹配，给 ILIKE '%关键词%' 提速（中文可用）
-- ⚠️ 前提：数据库 locale 必须能识别中文字符（C locale 下中文不算"字母"，
--    三元组切不出来 → 相似度/加速全部失效）。
--    Linux/Docker 用 zh_CN.UTF-8；Windows 用 ICU：initdb --locale-provider=icu --icu-locale=zh-Hans-CN
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX idx_products_name_trgm ON products USING GIN (name gin_trgm_ops);

EXPLAIN SELECT * FROM products WHERE name ILIKE '%支架%';
-- 注意：本演示表只有 10 行，优化器仍选 Seq Scan（全表扫 10 行比索引快，正确决策）；
-- 表到万级行以上，同样查询变成 Bitmap Index Scan on idx_products_name_trgm

SELECT name, similarity(name, '显示器支架') AS sim
FROM products
WHERE name % '显示器支架'          -- % 操作符：trgm 相似度检索（阈值 pg_trgm.similarity_threshold，默认 0.3）
ORDER BY sim DESC;
-- 预期：显示器支架 1.0；"笔记本支架"与输入只共享一个三元组，相似度低于 0.3 被过滤——
-- 想召回更多结果就调低阈值：SET pg_trgm.similarity_threshold = 0.2

-- ③ 决策模型
-- 英文内容站内搜 → tsvector + GIN（零成本，PG 自带）
-- 中文模糊搜索（商品名、地址、姓名）→ pg_trgm + GIN，够用且不引入新组件（注意 locale 前提）
-- 中文分词、相关度排序要求高 → zhparser / ES
