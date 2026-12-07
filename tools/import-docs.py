#!/usr/bin/env python3
"""把 Beiming-Docs 仓库的 markdown 原稿导入官网指南库。

上一轮是从 docs.beiming.games 抓渲染后的 HTML 再清洗，结果正文开头挂着
`URL: https://...`、标题重复一遍、百分号编码没解。这里改成直接用 GitHub
仓库里的源文件 —— 原生态，不经过 HTML 这一层。

用法：
    python tools/import-docs.py --repo <克隆后的 Beiming-Docs 根目录> \
        --public <前端 public 目录> --out <输出目录>

产出：
    <out>/articles.json   每篇的 slug / 标题 / 正文 / 分类
    <out>/pairs.json      源文件路径 → 库里 slug 的对应关系
    <out>/update.sql      直接写 guide_snapshot 的 SQL

顺序口径与文档站的 withSidebar 一致：按文件名前缀数字排序（1.1、1.2、2.411…）。
分类层级沿用仓库的四个一级文件夹；`2.4-玩家指南` 作为「原版群组服」下的子分类。
"""
import argparse
import json
import os
import re
import shutil

TOP = {
    "1-基本信息": ("cat-guide-basics", "guide-basics"),
    "2-原版群组服": ("cat-guide-vanilla", "guide-vanilla"),
    "3-整合包服务器": ("cat-guide-modpack", "guide-modpack"),
    "4-关于北冥": ("cat-guide-about", "guide-about"),
}
SUBKEY = "2-原版群组服/2.4-玩家指南"

# 这几篇的源文件没有数字前缀，slug 只能手工钉死
MANUAL_SLUG = {
    "3-整合包服务器/3.4-愚者TheFool/愚者服服规.md": "guide-modpack-3-4-1-fool-rules",
    "3-整合包服务器/3.4-愚者TheFool/愚者服游玩指南.md": "guide-modpack-3-4-2-fool-guide",
    "3-整合包服务器/3.5-终焉决斗（以及DLC）/重盐掘斗游玩指南.md": "guide-modpack-3-5-final-duel",
    "3-整合包服务器/3.7-方可梦/如何进服.md": "guide-modpack-3-7-cobblemon",
}


def collect(root_dir):
    out = []
    for root, dirs, fs in os.walk(root_dir):
        dirs[:] = [d for d in dirs if d not in ("node_modules", ".vitepress", ".git", "public")]
        for f in fs:
            if f.endswith(".md"):
                rel = os.path.relpath(os.path.join(root, f), root_dir).replace("\\", "/")
                if rel != "index.md":
                    out.append(rel)
    return out


def num_tuple(s):
    m = re.match(r"^(\d+(?:\.\d+)*)", s)
    return tuple(int(x) for x in m.group(1).split(".")) if m else None


def sort_key(rel):
    parts = rel.split("/")
    return ([num_tuple(d) or (999,) for d in parts[:-1]], num_tuple(parts[-1]) or (999,))


def make_slug(rel, used):
    parts = rel.split("/")
    parent = "/".join(parts[:-1])
    # 2026-12-07：`2.4-玩家指南` 是「2-原版群组服」的子目录，slug 前缀必须跟父目录一致。
    # 以前这里单独用 guide-vanilla-players，导致同一篇文章在库里出现两个 slug、两份正文。
    prefix = TOP[parts[0]][1]
    n = num_tuple(parts[-1])
    if n:
        slug = f"{prefix}-{'-'.join(str(x) for x in n)}"
    else:
        dn = num_tuple(parts[-2]) if len(parts) > 2 else None
        base = f"{prefix}-{'-'.join(str(x) for x in dn)}" if dn else f"{prefix}-x"
        slug, i = base, 1
        while slug in used:
            i += 1
            slug = f"{base}-{i}"
    if slug in used:
        # 同编号重复（源里同一篇存了两处）：交回调用方按重复处理，
        # 不再拼 "-2" 造出第二个 slug —— 那样导入完又是一份新副本。
        return None
    used.add(slug)
    return slug


def make_summary(body, limit=110):
    for line in body.split("\n"):
        t = line.strip()
        if not t or t.startswith(("#", "!", ">", "|", ":::", "-", "*", "```")):
            continue
        t = re.sub(r"\[([^\]]*)\]\([^)]*\)", r"\1", t)
        t = re.sub(r"[*_`~]", "", t)
        t = re.sub(r"<[^>]+>", "", t).strip()
        if len(t) >= 12:
            return t[:limit]
    return ""


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--repo", required=True, help="Beiming-Docs 克隆目录")
    ap.add_argument("--public", required=True, help="前端 public 目录")
    ap.add_argument("--out", required=True, help="产出目录")
    args = ap.parse_args()

    docs = os.path.join(args.repo, "docs")
    os.makedirs(args.out, exist_ok=True)

    files = sorted(collect(docs), key=sort_key)
    used = set()
    slug_map = {}
    dropped = []
    for rel in files:
        manual = MANUAL_SLUG.get(rel)
        slug = manual or make_slug(rel, used)
        if slug is None:
            dropped.append(rel)
            continue
        if manual:
            used.add(manual)
        slug_map[rel] = slug
    if dropped:
        print(f"源里 {len(dropped)} 个文件与前面同编号重复，已跳过（同一篇被存了两处）：")
        for rel in dropped:
            print("  -", rel)
        files = [rel for rel in files if rel in slug_map]

    src2slug = dict(slug_map)
    src2slug_nosuffix = {re.sub(r"\.md$", "", s): v for s, v in src2slug.items()}

    # 图片一并搬到前端静态目录，保持正文里的 /img/ 引用改成新前缀
    img_src = os.path.join(docs, "public", "img")
    img_dst = os.path.join(args.public, "guide-img", "docs")
    if os.path.isdir(img_src):
        os.makedirs(img_dst, exist_ok=True)
        for f in os.listdir(img_src):
            p = os.path.join(img_src, f)
            if os.path.isfile(p):
                shutil.copy2(p, os.path.join(img_dst, f))

    def rewire(text):
        text = re.sub(r"\(/img/([^)\s]+)\)", r"(/guide-img/docs/\1)", text)
        text = re.sub(r"\(https?://docs\.beiming\.games/img/([^)\s]+)\)", r"(/guide-img/docs/\1)", text)

        def link_sub(m):
            label, href = m.group(1), m.group(2)
            if href.startswith(("http://", "https://", "#", "mailto:")):
                return m.group(0)
            h = href.lstrip("/")
            if h.startswith("docs/"):
                h = h[5:]
            # 原稿的站内链接大多不带 .md，两种键都试一遍
            for cand in (h, re.sub(r"\.(md|html)$", "", h), re.sub(r"\.(md|html)$", "", h) + ".md"):
                slug = src2slug.get(cand) or src2slug_nosuffix.get(cand)
                if slug:
                    return f"[{label}](/guides/{slug})"
            return m.group(0)

        return re.sub(r"\[([^\]]*)\]\(([^)\s]+)\)", link_sub, text)

    articles = []
    for rel in files:
        raw = open(os.path.join(docs, rel), encoding="utf-8").read()
        parts = rel.split("/")
        parent = "/".join(parts[:-1])
        # 2026-12-07：子目录不再单独建分类。库里那个扁平的「玩家指南」是重复导入的产物
        # （已归档、11 篇副本已删），这批文章统一归到「2-原版群组服」，和正式那份同类。
        cat_id, cat_name = TOP[parts[0]][0], parts[0]

        m = re.search(r"^\s*#\s+(.+?)\s*$", raw, re.M)
        title = m.group(1) if m else os.path.splitext(parts[-1])[0]
        title = re.sub(r"[*_`]", "", re.sub(r"<[^>]+>", "", title)).strip()
        body = (raw[:m.start()] + raw[m.end():]) if m else raw
        body = re.sub(r"\n{3,}", "\n\n", rewire(body.strip()))

        articles.append({
            "src": rel, "slug": slug_map[rel], "title": title, "body": body,
            "summary": make_summary(body), "categoryId": cat_id, "categoryName": cat_name,
            "order": list(num_tuple(parts[-1]) or (999,)),
        })

    json.dump(articles, open(os.path.join(args.out, "articles.json"), "w", encoding="utf-8"),
              ensure_ascii=False, indent=2)
    print(f"{len(articles)} 篇 -> {args.out}")


if __name__ == "__main__":
    main()
