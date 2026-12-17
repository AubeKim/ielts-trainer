# 从五份原件重建私人题库

日常使用只需导入交付的题库 ZIP。下面的步骤用于在本地复现数据，所有命令从 `IELTS-Trainer` 项目目录执行。生成目录放在项目以外。请勿将教材、OCR 缓存或私人题库放进 `public`、`dist` 或对外发布。

## 在 Mac 上运行

首次配置需要 Python 3.11 或以上、Node 24 和可用的 `swiftc`。安装依赖需要可用的软件包来源。依赖备齐后，提取、核对和打包均可离线完成。

```sh
python3 -m venv ../rebuild-python
PY="../rebuild-python/bin/python"
"$PY" -m pip install -r scripts/python-requirements.txt
npm ci
"$PY" scripts/rebuild.py --out ../private-rebuild
```

已有 Python 环境和项目依赖时只需运行最后一条，并将 `PY` 指向对应的 Python。程序依次核对原件、识别必要页面、应用四科校订规则、生成写作评分描述、解码全部题图、打包和调用应用的实际校验与判分代码。默认串行处理，每批 24 页。中断后重复同一命令会复用已完成的页面。

- `../private-rebuild/IELTS-Academic-18-21.zip` 是可导入的成品。
- `report.json` 记录数量、各科校验值、20 张图片的像素尺寸与摘要、评分描述摘要、音频缺口和测试结果。`sources-report.json` 记录原件页数、校验值和本次 OCR 用量。
- `pdf/` 与 `content/` 分别存放私有缓存和 65 个结构化数据文件。只有本地 `pdf/sources.json` 路径清单需要保存原件位置。成品不含原 PDF、本机路径或听力录音。16 套有 64 份听力文字稿，录音需另行导入。
- 程序只在空目录或自己初始化过的输出目录中运行。已有不同的成品时会停止。若要从头重做，请选择新的 `--out`。

## 指定原件与缓存

默认只匹配当前用户下载目录里的原始文件名。可用 `--downloads` 指定其他目录。也可用 `--source 18=文件路径` 逐份指定，或用 `--sources` 传入 JSON 对象。相对路径从清单所在目录算起。脚本同时验证 PDF 页数和 SHA-256，防止把这些规则用在另一个版本上。

| 清单键 | 原件 | 页数 | 识别方式 |
| --- | --- | ---: | --- |
| `18` | Cambridge IELTS Academic 18 | 147 | OCR 113 页 |
| `19` | Cambridge IELTS Academic 19 | 138 | OCR 114 页 |
| `20` | Cambridge IELTS Academic 20 | 183 | 文字层 |
| `21` | Cambridge IELTS Academic 21 | 146 | OCR 111 页 |
| `other` | IELTS Writing Band Descriptors，2023 年 5 月版 | 9 | 文字层 |

仅识别三册扫描本中被题面、答案、文字稿和写作规则引用的页面。第 18 册部分奇数页在 Vision 中的纵坐标倒置，写作核验在独立暂存区纠正行序。完整的章节校订见[阅读](reading/README.md)和[听力](listening/README.md)。

```sh
# 只准备原件和页面缓存
"$PY" scripts/extract_sources.py --out ../private-rebuild --ocr vision

# 仅读取一份已有的完整 OCR 缓存，与交付 ZIP 逐项比较
"$PY" scripts/rebuild.py --out ../private-check \
  --cache ../private-rebuild/pdf --ocr cache \
  --compare "../题库/剑桥雅思18-21-个人题库.zip"
```

`--cache` 始终只读，需与输出目录分开。默认 `--ocr auto` 优先使用完整缓存，缺少时在 Mac 上调用 Vision。指定 `--ocr vision` 或 `--ocr tesseract` 可固定一种引擎。`--ocr both` 会先后独立构建两份题库，逐项和逐字节比对后只保留一份成品。

## 可选的 Tesseract 复核

使用本地英文模型时，将 `--tessdata` 指向含有 `eng.traineddata` 的文件夹。使用不同语言模型或系统版本可能改变 OCR 分行。核对不通过时，检查原件、缓存、模型和依赖版本，或使用已匹配的另一种引擎。

```sh
"$PY" -m pip install tesserocr==2.13.0
"$PY" scripts/rebuild.py --out ../private-dual --ocr both --tessdata ../tools
```

## 本次复跑证据

实测环境为 Apple Silicon、Python 3.14.3、PyMuPDF 2.2、Pillow 13.0.0、libwebp 1.6.0 和 Node 24.14.0。Tesseract 5.5.4 使用的英文模型摘要见[阅读重建说明](reading/README.md)。

| 复跑路径 | 实测结果 |
| --- | --- |
| 早期三科双缓存，自动匹配 | 当时的 49 份 JSON 与三科版相同 |
| 本次四科双缓存，自动匹配 | 65 份含口语的结构化数据已重建，合并解析后与新版题库逐字节相同 |
| 全新 Vision 缓存 | 新识别 338 页，逐页文字与旧缓存一致，另读 192 页文字层 |
| 双引擎断点续跑 | Tesseract 复用 329 页、补识别 9 页。两个引擎分别重建，成品相同 |

上述成品按各自验收时的目标版本核对。16 套共 640 道听力、640 道阅读、32 道写作，含 16 张写作题图、4 张听力地图、3 张写作表格和 80 个评分描述单元。1,280 道客观题的参考答案全部回放通过。另测试了错误版本 PDF、缺少或损坏资源、评分描述被改动、校验文件不符和输出目录冲突，均被拦截。

- ZIP 的 SHA-256 为 `521f07a6700938add4d82a0ba0f6a426817b223fa87b6bb0b38fd852fc674147`。
- 包含全部图片与评分描述的规范化 JSON 摘要为 `c31e093a1050a809686d8976c7f73c0a7ce1f629e0dcfaab23fb92d79208e802`。更换压缩库可能影响 ZIP 字节，使用 `--compare` 可单独核对结构化内容。

## Linux 与 Mac 的图像一致性

本次交接的云端已在 5 份相同 PDF 和两套各 338 页 OCR 缓存上复核。Linux x86_64 与 Mac ARM64 产生的结构化内容仅 C21-T3 第一题图像的 WebP 编码存在差异。两张图尺寸均为 1501 × 1140。程序仅在重新生成的图像散列完全命中已核验的 Linux 版本时读取 `--cache` 下的 `figures/C21-T3-W1.webp`，再检查缓存图散列、尺寸和最终整库散列。未知图像、缓存被改、题干或答案变动都会导致检查失败。私有图像不入 Git。云端的具体命令见 [接续说明](../CLOUD_HANDOFF.md)。

当前重建包含 16 套口语与读听写解析，共 65 份结构化内容文件（含评分描述）。H/work/content 还含另行制作的原创卷。
