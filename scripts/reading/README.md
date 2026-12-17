# 阅读题库的本地重建与核对

本目录对应用户提供的 4 本学术类 PDF。16 套试卷含 48 篇文章、136 个题组、640 道题。每套按 13、13、14 题分成三篇。完整题库已包含阅读数据，日常练习无需重做识别。

## 在项目目录中运行

把教材路径清单、OCR 缓存和生成的题库放在站点目录之外。下例使用项目旁边的私有目录。将 `$CACHE/sources.json` 设为 JSON 对象，键为字符串 `18`、`19`、`20`、`21`，值为各 PDF 的绝对路径。也可用 `--sources` 指定其他路径清单。

```sh
CACHE="../private/pdf"
CONTENT="../private/content"
TESSDATA="../private/tools"
python3 scripts/reading/extract.py --cache "$CACHE" --out "$CONTENT"
python3 scripts/reading/audit.py --out "$CONTENT"
python3 scripts/reading/test_audit.py --out "$CONTENT"
node --experimental-strip-types scripts/reading/verify.mjs "$CONTENT"
```

- 提取需要 Python 3.11 或以上和 PyMuPDF。测试环境为 Python 3.14.3、PyMuPDF 2.2、MuPDF 1.28.6。核对脚本 `audit.py` 和 `test_audit.py` 只依赖 Python 标准库。运行 `verify.mjs` 前先安装项目的 Node 依赖，测试使用 Node 24.14。最后一个参数也可以是已导出的完整私有 ZIP 或 JSON 题库。
- C20 直接读取文字层。单独提取第一套可在构建命令后加 `--book 20 --test 1`。加入 `--book 20 --dump 94 102` 可以只看某些源页的行号。正文行号和 PDF 页码都从 1 开始。
- 另外三册需先准备本地 OCR 缓存。默认 `--engine auto` 会逐页检查 Tesseract 结果，若文本或分行不同则尝试 Apple Vision。同样可指定 `--engine tesseract` 或 `--engine vision`。每套通过核对后只写入相应目录下的 `reading.json`。已有的同名文件会被更新。
- 保留匹配的本地缓存可避免重复识别。更换 OCR 引擎版本、缩放比例或语言模型可能改变分行。若两份缓存都不匹配，脚本会报出页码并停止，避免把校订套用到错误位置。每份 PDF 和每篇成品都有独立的 SHA-256 校验值。

### 首次生成 OCR 缓存

任选以下一种方式，已有缓存可跳过。Tesseract 方式测试使用 Pillow 13.0.0、tesserocr 2.13.0、Tesseract 5.5.4 和 Leptonica 1.87.0。`$TESSDATA` 是含 `eng.traineddata` 的目录。本次英文模型的 SHA-256 为 `7d4322bd2a7749724879683fc3912cb542f19906c83bcc1a52132556427170b2`。

```sh
python3 scripts/tesseract_ocr.py "$CACHE" "$TESSDATA"
python3 scripts/reading/extract.py --cache "$CACHE" --out "$CONTENT" --tessdata "$TESSDATA"
```

第二条命令会额外独立识别答案页的每个答题行。若模型位于缓存目录旁的 `tools/eng.traineddata`，自动模式会直接使用。没有模型时保留整页识别与已核对的逐题抄录。

macOS 也可使用 Vision。将三个 PDF 变量指向对应原件。

```sh
swiftc scripts/vision.swift -o "$CACHE/vision"
"$CACHE/vision" "$PDF18" "$CACHE/18" 3.35
"$CACHE/vision" "$PDF19" "$CACHE/19" 3.35
"$CACHE/vision" "$PDF21" "$CACHE/21" 3.35
python3 scripts/reading/extract.py --cache "$CACHE" --out "$CONTENT" --engine vision
```

## 验证范围

- `c18.py` 至 `c21.py` 记录页面、行区间、版式、题型和校订。`scanlines.json` 将两套扫描识别结果映射到同一份分行规则。C18、C19、C21 合计 154 页文章和题目。分别使用两种缓存及自动模式重建，16 份阅读文件逐字节一致。测试修改一套缓存后能切换到另一套，两个缓存均变化或 PDF 版本错误时拒绝套用规则。
- `keys.py` 记录对照答案页核过的答案。C20 的 160 题由答案页文字层解析并比对。其余 480 题使用整页和逐行识别交叉核对，478 题自动吻合。C21 T1 第 33 题的 I 和 T2 第 33 题的 C 按原件放大字形核定。可选词、词尾、拼写及斜杠分隔的答案展开为明确列表，共 12 题有备选写法，合计 652 项答案值。
- `audit.py` 校验编号、页码、题型、段落标签、复用规则、表格、选项、填空位置、字数、逐题答案和原文取词。178 道自由填空题中有 177 道至少有一个答案可按完整单词在原文定位。唯一例外见下方 C20 T2。另有 55 道从候选列表选词的摘要题，合计 233 处嵌入式作答位置。
- `test_audit.py` 用临时副本分别模拟缺篇、答案互换、答案页错误、重复填空、词数限制变化、缺少选项和标题变化，7 项均被拦截。
- `verify.mjs` 调用实际应用的评分及复盘代码，检查 640 题的正确答案、备选写法、大小写、空白、错误、178 题超限、11 组双选的倒序、部分分、重复作答及复盘显示。此测试独立于纸面内容核对。
- `reviewed.json` 包含来源、每篇及每套的校验值、页码和统计。若需另存核对报告，给 `audit.py` 加 `--report` 和目标文件路径。维护时可用 `--candidate --report` 在新路径生成待复核报告。该操作保留结构与答案检查，跳过与旧成品摘要的比较。未经核对请勿替换基准。

## 原件与校订

下表按 T1 到 T4 排列。`page` 指题干或填空所在的物理页，`keyPage` 指答案页。跨页题的部分选项可能在下一页。

| 册 | 文章及题面页 | 答案页 |
| --- | --- | --- |
| 18 | 18–30、41–53、63–76、86–97 | 122、124、126、128 |
| 19 | 15–28、39–50、61–73、83–94 | 120、122、124、126 |
| 20 | 11–26、47–62、86–101、122–136 | 27、63、102、137 |
| 21 | 17–29、39–51、61–72、82–94 | 119、121、123、125 |

- 页面校对保留标题、副标题、正文分段、段落字母和脚注。纸质答题卡指示按机考作答方式精简。两张表格和一张流程图用可作答的结构化内容还原。C18 第 20 页末行的 Sale 栏与 C21 第 41 页 Humans 行的 Comment 栏原本为空。C21 第 85 页流程图有四步，其中前三步有填空。
- C20 是重排本。T1 第 16 页的主标题只剩 `to Britain`，保留这段残文和下一行完整副标题。第 25 页的 36–40 题按该页 YES、NO、NOT GIVEN 的说明和第 27 页答案设置。原文中明显的字形、拼写和断词错误按同文用法校订。
- C20 T2 第 47 页正文用复数 `hairs`，第 63 页第 3 题答案只列 `hair`。评分遵循所提供的答案页，保留正文原样。复盘时可结合原文自行判断。
- C20 T3 第 94 页第 22–23 题重排时把题干标成 A，五个选项错移到 B–F。按题目说明和答案顺序恢复为 A–E。第 102 页连续标了两个 28，按第 99 页题序和第 97 页原文核实前一个为第 27 题，答案 A。
- C21 T4 第 92 页的选项 F 末词 `markets` 在扫描版中折到左栏，已归入该选项。扫描页上的页眉、页脚和水印不纳入正文。
