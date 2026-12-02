-- 2026-12-02 B 轮修正：V26 重算时把排序键写成了「日期」，丢了时分秒。
--
-- 后果：同一天注册的账号被 user_id 重新排序，编号与迁移 V25 的原始分配不一致
-- （实测 huachan 从 丙午-0014 变成 丙午-0011）。V26 已在 flyway 里跑过、不能改内容，
-- 这里按 `created_at` 完整时间戳重算一次，幂等。
--
-- 2026-12-02 手工重跑：账号展示 ID 改按**农历年**（春节为界）重算。
--
-- 幂等：可重复执行（先删唯一索引 → 整表重算 → 重建索引），结果一致。
-- 与 Java 侧 `LunarYear` 共用同一张春节表和同一套干支公式，改一处必须同步改另一处。
--
CREATE TEMP TABLE tmp_spring_festival (year int PRIMARY KEY, solar date);
INSERT INTO tmp_spring_festival (year, solar) VALUES
  (1980, DATE '1980-02-16'),
  (1981, DATE '1981-02-05'),
  (1982, DATE '1982-01-25'),
  (1983, DATE '1983-02-13'),
  (1984, DATE '1984-02-02'),
  (1985, DATE '1985-02-20'),
  (1986, DATE '1986-02-09'),
  (1987, DATE '1987-01-29'),
  (1988, DATE '1988-02-17'),
  (1989, DATE '1989-02-06'),
  (1990, DATE '1990-01-27'),
  (1991, DATE '1991-02-15'),
  (1992, DATE '1992-02-04'),
  (1993, DATE '1993-01-23'),
  (1994, DATE '1994-02-10'),
  (1995, DATE '1995-01-31'),
  (1996, DATE '1996-02-19'),
  (1997, DATE '1997-02-07'),
  (1998, DATE '1998-01-28'),
  (1999, DATE '1999-02-16'),
  (2000, DATE '2000-02-05'),
  (2001, DATE '2001-01-24'),
  (2002, DATE '2002-02-12'),
  (2003, DATE '2003-02-01'),
  (2004, DATE '2004-01-22'),
  (2005, DATE '2005-02-09'),
  (2006, DATE '2006-01-29'),
  (2007, DATE '2007-02-18'),
  (2008, DATE '2008-02-07'),
  (2009, DATE '2009-01-26'),
  (2010, DATE '2010-02-14'),
  (2011, DATE '2011-02-03'),
  (2012, DATE '2012-01-23'),
  (2013, DATE '2013-02-10'),
  (2014, DATE '2014-01-31'),
  (2015, DATE '2015-02-19'),
  (2016, DATE '2016-02-08'),
  (2017, DATE '2017-01-28'),
  (2018, DATE '2018-02-16'),
  (2019, DATE '2019-02-05'),
  (2020, DATE '2020-01-25'),
  (2021, DATE '2021-02-12'),
  (2022, DATE '2022-02-01'),
  (2023, DATE '2023-01-22'),
  (2024, DATE '2024-02-10'),
  (2025, DATE '2025-01-29'),
  (2026, DATE '2026-02-17'),
  (2027, DATE '2027-02-06'),
  (2028, DATE '2028-01-26'),
  (2029, DATE '2029-02-13'),
  (2030, DATE '2030-02-03'),
  (2031, DATE '2031-01-23'),
  (2032, DATE '2032-02-11'),
  (2033, DATE '2033-01-31'),
  (2034, DATE '2034-02-19'),
  (2035, DATE '2035-02-08'),
  (2036, DATE '2036-01-28'),
  (2037, DATE '2037-02-15'),
  (2038, DATE '2038-02-04'),
  (2039, DATE '2039-01-24'),
  (2040, DATE '2040-02-12'),
  (2041, DATE '2041-02-01'),
  (2042, DATE '2042-01-22'),
  (2043, DATE '2043-02-10'),
  (2044, DATE '2044-01-30'),
  (2045, DATE '2045-02-17'),
  (2046, DATE '2046-02-06'),
  (2047, DATE '2047-01-26'),
  (2048, DATE '2048-02-14'),
  (2049, DATE '2049-02-02'),
  (2050, DATE '2050-01-23'),
  (2051, DATE '2051-02-11'),
  (2052, DATE '2052-02-01'),
  (2053, DATE '2053-02-19'),
  (2054, DATE '2054-02-08'),
  (2055, DATE '2055-01-28'),
  (2056, DATE '2056-02-15'),
  (2057, DATE '2057-02-04'),
  (2058, DATE '2058-01-24'),
  (2059, DATE '2059-02-12'),
  (2060, DATE '2060-02-02'),
  (2061, DATE '2061-01-21'),
  (2062, DATE '2062-02-09'),
  (2063, DATE '2063-01-29'),
  (2064, DATE '2064-02-17'),
  (2065, DATE '2065-02-05'),
  (2066, DATE '2066-01-26'),
  (2067, DATE '2067-02-14'),
  (2068, DATE '2068-02-03'),
  (2069, DATE '2069-01-23'),
  (2070, DATE '2070-02-11'),
  (2071, DATE '2071-01-31'),
  (2072, DATE '2072-02-19'),
  (2073, DATE '2073-02-07'),
  (2074, DATE '2074-01-27'),
  (2075, DATE '2075-02-15'),
  (2076, DATE '2076-02-05'),
  (2077, DATE '2077-01-24'),
  (2078, DATE '2078-02-12'),
  (2079, DATE '2079-02-02'),
  (2080, DATE '2080-01-22'),
  (2081, DATE '2081-02-09'),
  (2082, DATE '2082-01-29'),
  (2083, DATE '2083-02-17'),
  (2084, DATE '2084-02-06'),
  (2085, DATE '2085-01-26'),
  (2086, DATE '2086-02-14'),
  (2087, DATE '2087-02-03'),
  (2088, DATE '2088-01-24'),
  (2089, DATE '2089-02-10'),
  (2090, DATE '2090-01-30'),
  (2091, DATE '2091-02-18'),
  (2092, DATE '2092-02-07'),
  (2093, DATE '2093-01-27'),
  (2094, DATE '2094-02-15'),
  (2095, DATE '2095-02-05'),
  (2096, DATE '2096-01-25'),
  (2097, DATE '2097-02-12'),
  (2098, DATE '2098-02-01'),
  (2099, DATE '2099-01-21');

DROP INDEX IF EXISTS uq_auth_users_public_id;

WITH base AS (
    SELECT u.user_id,
           u.created_at AS created_at,
           COALESCE(
               CASE WHEN s.solar IS NOT NULL
                         AND (u.created_at AT TIME ZONE 'UTC')::date < s.solar
                    THEN yy.year - 1
                    ELSE yy.year END,
               yy.year) AS lunar_year
    FROM auth_users u
    CROSS JOIN LATERAL (SELECT EXTRACT(YEAR FROM u.created_at AT TIME ZONE 'UTC')::int AS year) yy
    LEFT JOIN tmp_spring_festival s ON s.year = yy.year
), numbered AS (
    SELECT user_id,
           lunar_year,
           ROW_NUMBER() OVER (PARTITION BY lunar_year ORDER BY created_at, user_id) AS seq
    FROM base
)
UPDATE auth_users u
SET public_id = substr('甲乙丙丁戊己庚辛壬癸', ((n.lunar_year - 4) % 10 + 10) % 10 + 1, 1)
             || substr('子丑寅卯辰巳午未申酉戌亥', ((n.lunar_year - 4) % 12 + 12) % 12 + 1, 1)
             || '-' || lpad(n.seq::text, 4, '0')
FROM numbered n
WHERE u.user_id = n.user_id;

CREATE UNIQUE INDEX IF NOT EXISTS uq_auth_users_public_id ON auth_users (public_id);

DROP TABLE IF EXISTS tmp_spring_festival;
