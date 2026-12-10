# 鲲鹏像素水印素材

北冥官网背景水印用的鲲鹏剪影（B 极简小翼版，2026-12-10 定稿）。

## 文件

| 文件 | 用途 |
|---|---|
| `kunpeng-hollow-96/160/240.png` | **水印主图**，空心轮廓，一色透明底。96 用于小角标，240 用于背景大图 |
| `kunpeng-solid-96/160/240.png` | 实心版，需要更实的存在感时用（淡到 9% 以下容易糊成灰斑，慎用） |
| `kunpeng-tile-256.png` | 256×256 平铺小砖，铺平铺层用 |
| `kunpeng-overview.png` | 深浅两套颜色 + 平铺的效果总览，纯参考，不进构建 |
| `preview-tile.png` | 平铺在纸底/深底上的效果样例，纯参考 |

## 用法要点

- 全部是**单色 + Alpha**，颜色写在像素里：浅色主题 `#2B2F33`，深色主题 `#F7F5F0`。要换色相（比如 public 赭石、community 黛青），按主题走 CSS `filter` 或另导一版。
- 浓淡靠 `opacity` 压到 **7%–10%**。实心版低于 9% 会失去形状，空心版可以更低。
- 放大必须 `image-rendering: pixelated`（或 `crisp-edges`），否则边缘会被平滑成一圈模糊。
- 尺寸按原比例：240 那版是 240×91，别拉伸。

```css
.bm-wm-kunpeng {
  background: url('./kunpeng-hollow-240.png') center / contain no-repeat;
  image-rendering: pixelated;
  opacity: .075;
  pointer-events: none;
}
```

## 来源

由 gpt-image-2.6（北冥网关）生成造型后，二值化取剪影、腐蚀描边得到空心轮廓，再按三档尺寸导出。生成脚本在 `~/AppData/Local/hermes/cache/scratch/kp-ref/kp_extract.py`。
