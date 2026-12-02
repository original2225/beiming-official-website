# 后端缺口清单 · 2026-12-03 内容与运营模块整轮

前端已做到「有接口就接、没接口不造假」，下列是前端做不动、需要后端补的部分。
按「影响多大」排序，前 5 条是本轮真实卡点。

## 一、影响功能的硬缺口

| # | 模块 | 缺什么 | 前端现状 |
|---|---|---|---|
| 1 | 邀请码 | 用户侧无接口：`GET /auth/me/invitations`（我的码、额度、有效期、状态）、`.../usage-records`（使用记录） | **未做页面**。只有注册错误文案改成「停用/过期/用尽，向发码人要新码」 |
| 2 | 白名单审核 | `approve/reject/request-supplement` 只放行 `ADMIN/OWNER`，`HELPER` 能进审核页但无法操作 | 界面按角色禁用按钮并提示，不渲染必然 403 的操作 |
| 3 | 考试阅卷 | `manual-review` 同样只放行 `ADMIN/OWNER` | 同上；HELPER 只能看卷 |
| 4 | 白名单队列 | 一次只接受一个 `status` | 前端并发查 3 个状态、客户端分页，每状态上限 100 条；队列超 300 会漏 |
| 5 | 社区置顶 | 板块/帖子响应都没有 `pinned` / `isPinned` | 置顶分组逻辑已写，但永远不会触发 |

## 二、字段漂移（前端已用 adapter 兜住，但类型该修）

1. `content` 的 `category` 实际是对象 `{categoryId,name,...}`，前端类型写的是 string；`summary` / `tags` / `authorDisplayName` 前端类型没有。
2. `activity`、`calendar` 实际是 `startAt/endAt`，前端类型写的是 `startTime/endTime`（旧骨架显示 `undefined - undefined` 就是这个）。
3. `activity` 没有 `registrationOpen` 布尔，只有 `registrationOpenAt/registrationCloseAt`。
4. `community` 帖子作者是 `author.displayNameSnapshot`、`commentCount`、`lastCommentAt`，与既有 `PostSummary` 类型不符。
   → 三处都用 adapter（`components/content/format.ts`、`pages/community/communityAdapters.ts`）归一，**建议后端或类型定义二选一改掉，别长期两层**。

## 三、体验类缺口

- `GET /calendar/month` 只认 `month=YYYY-MM`；传 year+month 直接 400/40001。
- 日历手工日程（`sourceType=MANUAL`）无独立详情页；跨天日程只在开始日打点。
- `content` / `changelog` / `activity` 都没有「上一篇/下一篇」接口，前端只能取 100 条列表定位，超出不显示。
- 活动列表只有 `keyword` / `sort`，无类型或状态筛选。
- 公告分类接口不带条目数，筛选按钮无法显示计数。
- 板块列表不返回「最新一帖标题」，前端逐板块请求 `recentPosts[0]`（N+1）。
- `lastPostAt` 字段在实体、迁移、回读里都有，但**模块内没有任何写入点**，实际永远为空。
- 社区无统计接口（今日发帖），页尾只显示总帖数。
- 帖子详情无「我是否已点赞」，初始一律显示「点赞」。
- `createComment` 返回 `PENDING_REVIEW`，但公开列表只显示 `APPROVED` → 用户评论后看不见，只提示「审核通过后显示」。
- `community.ts` 未封装 `/me/comments/{id}/like` 与楼层级举报。
- 发帖两步：`POST /me/posts` 只建 `DRAFT`，必须再调 `/submit`；前端已串起来。

## 四、数据问题（不是代码）

- `probe-board` 板块（"Probe Board persistence probe"）是早期持久化探测留下的真实数据，出现在 `/community` 首页。**要清就删这条板块记录**，不是前端 bug。
