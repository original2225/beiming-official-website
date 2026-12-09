#!/usr/bin/env python3
"""⚠️ 已弃用（2026-12-09）：指南唯一真源已改为官网后台，见 AGENTS.md「指南维护」。
   再跑本脚本会按 slug 把源文件里的 title/summary/body PATCH 回线上，覆盖后台做的修订。
   备份请用 tools/export-guides.sh，不要从源仓库导回。

指南增量同步：把 import-docs.py 产出的 articles.json 同步进 CMS。

为什么需要它：import-docs.py 只生成 JSON，推送要靠人逐篇走四步
（create → submit-review → approve → publish）。四步会把每篇都打回审核流，
源文件改一个字就得重来 37 次。这个脚本按 slug 比对，只处理真正变了的篇目：

    库里没有        → 完整四步（新文章必须过审才能发）
    有且正文有变    → 只 PATCH title/summary/body，保持现有状态不动
    有且一致        → 跳过
    已 DELETED      → 跳过并报出来（删掉的不能因为源里还有就复活）

默认 dry-run，只打印计划；加 --apply 才真写。

用法：
    python tools/sync-docs.py --articles <out>/articles.json
    python tools/sync-docs.py --articles <out>/articles.json --apply --reason "同步文档源"
"""
import argparse
import hashlib
import json
import re
import sys
import urllib.error
import urllib.request
import uuid

BASE = "http://127.0.0.1:18080/api/v1"
ADMIN = ("admin", "Password12345")

# 这些状态的正文可以直接改，不会被审核流挡住
EDITABLE = {"PUBLISHED", "APPROVED", "PENDING_REVIEW", "NEEDS_CHANGES", "DRAFT"}
SKIP_STATUS = {"DELETED"}


def call(method, path, body=None, token=None):
    data = json.dumps(body).encode("utf-8") if body is not None else None
    req = urllib.request.Request(BASE + path, data=data, method=method)
    req.add_header("Content-Type", "application/json; charset=utf-8")
    if token:
        req.add_header("Authorization", "Bearer " + token)
    try:
        with urllib.request.urlopen(req) as resp:
            return resp.status, json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        raw = exc.read().decode("utf-8", "replace")
        try:
            return exc.code, json.loads(raw)
        except ValueError:
            return exc.code, {"raw": raw}


def dig(text):
    """正文指纹：只比内容，不比换行风格。"""
    if text is None:
        return ""
    return hashlib.sha256(text.replace("\r\n", "\n").strip().encode("utf-8")).hexdigest()[:16]


def key():
    return str(uuid.uuid4())


def login():
    st, body = call("POST", "/auth/login", {"username": ADMIN[0], "password": ADMIN[1]})
    if st != 200:
        sys.exit(f"登录失败：{st} {body}")
    data = body.get("data") or {}
    token = data.get("accessToken") or data.get("token")
    if not token:
        sys.exit("登录响应里没有 token")
    return token


def fetch_existing(token):
    # pageSize 上限是 100，传 300 会直接 400 invalid page
    st, body = call("GET", "/guides/admin/articles?page=1&pageSize=100", token=token)
    if st != 200:
        sys.exit(f"拉取文章列表失败：{st} {body.get('message')}")
    data = body.get("data") or {}
    items = list(data.get("items") or [])
    total = data.get("total") or len(items)
    page = 1
    while len(items) < total:
        page += 1
        st, body = call("GET", f"/guides/admin/articles?page={page}&pageSize=100", token=token)
        if st != 200:
            break
        chunk = (body.get("data") or {}).get("items") or []
        if not chunk:
            break
        items.extend(chunk)
    return items


def match_slug(slug, by_slug, all_slugs):
    """源只有数字段（guide-basics-1-3），库里是语义化 slug（guide-basics-1-3-java）。

    库里那些 slug 已经对外暴露，改了就断链，所以只能反过来兼容：
    精确命中优先，否则找「以 <源slug>- 开头」的候选，取后缀最短的那个（最贴近数字段）。
    """
    if slug in by_slug:
        return by_slug[slug]
    prefix = slug + "-"
    cands = [s for s in all_slugs if s.startswith(prefix)]
    if not cands:
        return []
    best = min(cands, key=len)
    return by_slug[best]


def plan(articles, existing):
    by_slug = {}
    for item in existing:
        by_slug.setdefault(item.get("slug"), []).append(item)
    all_slugs = list(by_slug)

    # 第一趟：先把 源slug → 库里文章 的对应关系建全，后面比较正文要用它做链接改写。
    matched = {}
    src_to_guide = {}
    for art in articles:
        slug = art.get("slug")
        hits = match_slug(slug, by_slug, all_slugs)
        matched[slug] = hits
        live = [h for h in hits if h.get("status") not in SKIP_STATUS]
        if live:
            src_to_guide[slug] = live[0].get("guideId")

    rows = []
    for art in articles:
        slug = art.get("slug")
        # 源里存在空壳篇目（只有 frontmatter / 标题，正文和摘要都空）。
        # 拿空正文去 PATCH 会把手上有内容的文章清空——宁可报出来让人手工补，也不能自动覆盖。
        if not (art.get("body") or "").strip():
            rows.append({"slug": slug, "action": "SKIP_EMPTY", "title": art.get("title")})
            continue
        hits = matched[slug]
        live = [h for h in hits if h.get("status") not in SKIP_STATUS]
        if not hits:
            rows.append({"slug": slug, "action": "CREATE", "title": art.get("title")})
            continue
        if not live:
            rows.append({"slug": slug, "action": "SKIP_DELETED", "title": art.get("title"),
                         "guideId": hits[0].get("guideId")})
            continue
        cur = live[0]
        status = cur.get("status")
        same_body = dig(cur.get("body")) == dig(rewire_body(art.get("body"), src_to_guide))
        same_title = (cur.get("title") or "").strip() == (art.get("title") or "").strip()
        same_summary = (cur.get("summary") or "").strip() == (art.get("summary") or "").strip()
        if same_body and same_title and same_summary:
            rows.append({"slug": slug, "action": "SKIP_SAME", "title": art.get("title"),
                         "guideId": cur.get("guideId"), "status": status})
        elif status not in EDITABLE:
            rows.append({"slug": slug, "action": "SKIP_LOCKED", "title": art.get("title"),
                         "guideId": cur.get("guideId"), "status": status})
        else:
            changed = [n for n, same in (("title", same_title), ("summary", same_summary), ("body", same_body)) if not same]
            rows.append({"slug": slug, "action": "UPDATE", "title": art.get("title"),
                         "guideId": cur.get("guideId"), "dbSlug": cur.get("slug"),
                         "status": status, "fields": changed})
    return rows, src_to_guide


def rewire_body(body, src_to_guide):
    """把正文里的 /guides/<源slug> 换成库里的 guideId。

    前端 /guides/:id 路由收的是 guideId（双前缀，形如 guide-guide-basics-1-6-xxx），
    写 slug 页面照样渲染、只是内容不是那一篇——比 404 更难发现。
    所以这里一律换成 guideId，不是 slug。
    """
    if not body:
        return body

    def sub(match):
        target = match.group(1)
        guide_id = src_to_guide.get(target)
        return f"/guides/{guide_id}" if guide_id else match.group(0)

    return re.sub(r"/guides/([A-Za-z0-9\-]+)", sub, body)


def fetch_categories(token):
    st, body = call("GET", "/guides/admin/categories", token=token)
    if st != 200:
        return {}
    items = (body.get("data") or {}).get("items") or (body.get("data") or {}).get("categories") or []
    return {i.get("name"): i.get("categoryId") for i in items if i.get("name") and i.get("categoryId")}


def apply_row(row, art, token, reason, cat_default, src_to_guide):
    slug = row["slug"]
    if row["action"] == "CREATE":
        st, body = call("POST", "/guides/admin/articles", {
            "type": art.get("type") or "PLAY_GUIDE",
            "slug": slug,
            "title": art.get("title"),
            "summary": art.get("summary"),
            "body": rewire_body(art.get("body"), src_to_guide),
            "categoryId": cat_default,
            "reason": reason,
            "idempotencyKey": key(),
        }, token)
        if st not in (200, 201):
            return f"CREATE 失败 {st} {body.get('code')} {body.get('message')}"
        gid = (body.get("data") or {}).get("guideId")
        for step in ("submit-review", "approve", "publish"):
            st2, body2 = call("PATCH", f"/guides/admin/articles/{gid}/{step}",
                              {"reason": reason, "idempotencyKey": key()}, token)
            if st2 not in (200, 204):
                return f"{slug} {step} 失败 {st2} {body2.get('code')} {body2.get('message')}"
        return f"新建并发 {gid}"

    if row["action"] == "UPDATE":
        payload = {"reason": reason, "idempotencyKey": key()}
        if "title" in row["fields"]:
            payload["title"] = art.get("title")
        if "summary" in row["fields"]:
            payload["summary"] = art.get("summary")
        if "body" in row["fields"]:
            payload["body"] = rewire_body(art.get("body"), src_to_guide)
        st, body = call("PATCH", f"/guides/admin/articles/{row['guideId']}", payload, token)
        if st not in (200, 204):
            return f"UPDATE 失败 {st} {body.get('code')} {body.get('message')}"
        return f"更新 {','.join(row['fields'])}（状态保持 {row['status']}）"
    return "未处理"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--articles", required=True, help="import-docs.py 产出的 articles.json")
    ap.add_argument("--apply", action="store_true", help="真写；不加只打印计划")
    ap.add_argument("--reason", default="同步文档源")
    ap.add_argument("--category", default="cat-basics", help="新建文章缺 categoryId 时的兜底分类")
    args = ap.parse_args()

    with open(args.articles, encoding="utf-8") as handle:
        articles = json.load(handle)

    token = login()
    existing = fetch_existing(token)
    rows, src_to_guide = plan(articles, existing)

    counts = {}
    for row in rows:
        counts[row["action"]] = counts.get(row["action"], 0) + 1
    print(f"源 {len(articles)} 篇 / 库里 {len(existing)} 篇 → " + "  ".join(f"{k}={v}" for k, v in sorted(counts.items())))
    for row in rows:
        if row["action"] != "SKIP_SAME":
            extra = ""
            if row.get("fields"):
                extra = " [" + ",".join(row["fields"]) + "]"
            print(f"  {row['action']:<13} {row['slug']}  {(row.get('title') or '')[:20]}{extra}")

    if not args.apply:
        print("\n(dry-run，加 --apply 才写)")
        return

    by_slug = {a.get("slug"): a for a in articles}
    done = 0
    cats = fetch_categories(token)
    for row in rows:
        if row["action"] not in ("CREATE", "UPDATE"):
            continue
        art = by_slug[row["slug"]]
        # 源里的 categoryId 是生成脚本自己的命名（cat-basics），库里是（cat-guide-basics）。
        # 只能按分类名对：源的 categoryName 就是文档目录名（1-基本信息 / 2-原版群组服…）。
        cat_id = cats.get(art.get("categoryName"))
        if not cat_id and row["action"] == "CREATE":
            # 以前这里是 `or args.category` 静默兜底（默认 cat-basics），分类名一对不上，
            # 新文章就全被塞进「1-基本信息」，而且没有任何提示。改成跳过并报出来。
            print(f"  ! {row['slug']}：库里没有分类「{art.get('categoryName')}」，跳过（先建分类再跑）")
            continue
        if not cat_id:
            cat_id = args.category
        result = apply_row(row, art, token, args.reason, cat_id, src_to_guide)
        print(f"  → {row['slug']}: {result}")
        if "失败" not in result:
            done += 1
    print(f"\n完成 {done} 篇")


if __name__ == "__main__":
    main()
