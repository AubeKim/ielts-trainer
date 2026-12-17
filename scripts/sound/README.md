# 听力资源与本机核验工具

日常训练直接打开 IELTS TRAINER。原创模拟卷内含手工编写的英文题目与对话、原创平面图、四段本地合成录音和逐句时间轴，平板无需安装 Python、语音模型或联网。正式教材录音的获取方式见 [SOURCES.md](SOURCES.md)，已执行的音频检查见 [AUDIT.md](AUDIT.md)。

## 形式与节奏

| Part | 场景 | 题型 | 预读与检查 |
| --- | --- | --- | --- |
| 1 | 电话咨询家具修补课 | 表单填空、表格填空 | 预读 28 秒和 27 秒，段后检查 30 秒 |
| 2 | 交通博物馆志愿者培训 | 单项选择、平面图定位 | 两次预读各 30 秒，段后检查 30 秒 |
| 3 | 学生讨论食品浪费调研 | 两组双选、六道匹配 | 两次预读各 35 秒，段后检查 30 秒 |
| 4 | 历史地理课的河道复原练习 | 笔记和流程图填空 | 开头预读 55 秒 |

前三个 Part 各有独立的段后检查时间。最后一个 Part 的文件以结束广播收尾，**最终 120 秒检查时间由应用另行计时**。这样可以避免录音自带时长和页面倒计时重复。依据为 [IDP 机考流程](https://ielts.idp.com/prepare/article-how-computer-delivered-ielts-works)和 [IDP 机考时间分配](https://ielts.idp.com/mauritius/about/news-and-articles/article-how-to-manage-time-effectively-during-ielts-on-computer)。

## 对个人录音进行批量核验

以下为可选的开发工具，命令从项目根目录执行，推荐 Python 3.11 至 3.14。输入文件可以是个人持有的录音、仅含音频的文件夹或 ZIP。请将私人资源保存在 `public` 和 `dist` 以外的目录。

```bash
python3 -m venv ./work/audio-venv
source ./work/audio-venv/bin/activate
python -m pip install numpy imageio-ffmpeg
python scripts/sound/match_audio.py ./work/recordings --hint C20-T1 --report ./work/核查.json
```

- `--hint C20-T1` 可在文件名只含 Part 时指定试卷。跨多本或多套核对时省略此参数，避免错误归类。工具同时识别英文和中文题号。
- 检查项目包括是否能完整解码、时长、峰值、接近静音的首尾时长、文件哈希与解码音频哈希、重复和文件名冲突。单段用 P1 至 P4，整卷用 FULL。孤立的 Track 编号不会直接转换成 Part。
- 工具不会修改源文件，也不会自动覆盖已存在的报告。命令行核验和应用内导入是各自独立的操作。核对后请在应用内选择相应试卷，确认映射、必要的分段位置与尾部检查设置。
- 支持 MP3、M4A、AAC、WAV、FLAC、OGG、Opus、AIFF 等常见格式。本机能解码的格式未必都能在目标浏览器播放，建议保留原始资料，并优先使用 MP3 副本。单文件上限为 600 MiB、75 分钟。ZIP 内音频条目最多 500 个，总解压体积不超过 5 GiB。
- 仅按名称匹配时，报告会明确标为仅核对文件名和解码。即使音频可播放，这也不能证明录音内容或权限。

若需核对录音内容，可另行下载 [Whisper 英文模型](https://huggingface.co/ggerganov/whisper.cpp/blob/main/ggml-base.en.bin)，并按上面的步骤先建立虚拟环境。下载工具只获取公开模型，不上传录音或教材。

```bash
python -m pip install pywhispercpp==1.5.1
python scripts/sound/get_models.py --cache ./work/speech verify
python scripts/sound/match_audio.py ./work/recordings \
  --bank ./work/my-bank.zip \
  --asr ./work/speech/ggml-base.en.bin \
  --report ./work/语音核查.json
```

`--bank` 可重复传入，支持 IELTS TRAINER 的 ZIP 题库、bank.json 或包含各试卷子目录的构建目录。工具会在本机识别录音首尾和正文片段，与题库中的听力原文比对。单段至少需要两段正文给出相同答案，整卷需要四个部分依次被识别。证据不足、题号冲突、较长的尾部静音或疑似誊写／重复提示会列为待复核。报告只保留核查信息和时间点，不保存听到的语音正文。

**抽样不能排除所有额外说明，识别也可能出错。** 请听一遍开头、各 Part 的交接处与最后一段的末尾，手动确认是否有额外检查或纸笔版誊写时间。

若要复测匹配器本身，执行 `python scripts/sound/verify_match.py`。默认使用随附原创卷，检查原文定位及 10 种常见媒体格式在本机的编码和解码。可追加 `--bank ./work/my-bank.zip` 将个人题库中的原文列为候选项。追加 `--asr ./work/speech/ggml-base.en.bin` 还会利用原创录音验证四段独立音频、整卷音频和故意标错编号的音频，过程中不需要出版社录音。

## 可选的批量导入包

如已有带听力原文的个人题库和上一节生成的语音核查报告，可以将核查通过的文件分册打包。请使用核查时相同的音频文件路径和文件名。以下示例只处理 C20，省略 `--book C20` 可处理同一题库中的其他册。

```bash
python scripts/sound/pack_matched.py ./work/recordings \
  --bank ./work/my-bank.zip \
  --report ./work/语音核查.json \
  --book C20 --output ./work/个人听力-C20.zip
npm run validate -- ./work/个人听力-C20.zip
```

生成的私人 ZIP 只保留有匹配结果的试卷、匹配的音轨与哈希清单。源包中的既有音频、学习记录和设置不会被复制。工具核对录音和原文哈希，跳过有警告、重复、编号冲突、没有语音证据、浏览器不支持的扩展名和应用自带原创卷。工具不会覆写现有 ZIP。

在应用中按题库资源包导入，先备份重要记录。导入可能替换相同编号的题目和音轨。**新录音仍需本人在应用内试听核对**，整卷文件按实际切换时间填写三个分段位置。没有自动匹配成功的音轨仍可用应用的手动导入功能。

## 复查本人教材中的资源入口

在前面建立的虚拟环境中运行以下命令。输入可以是一个或多个 PDF。工具只在本机检测嵌入附件、媒体对象、批注、链接、可搜索文字中的网址和二维码，不会访问任何扫描结果。报告中会记录文件名、页码和网址域名，请留在本人设备中。

```bash
python -m pip install pymupdf Pillow zxing-cpp
python scripts/sound/scan_pdfs.py ./work/books/*.pdf --report ./work/配套资源.json
```

使用 `--skip-qr` 可跳过逐页渲染。如果扫描质量较低或原书缺页，脚本可能识别不到入口，请同时查看本人购买的书内资源说明。

## 从源码重建原创卷的听力部分

这一步仅在修改原创题时需要。首次安装依赖和下载模型需要联网，之后可用本机缓存反复构建。请在新建的工作目录操作，以下命令会写入指定输出目录。

```bash
python -m pip install -r scripts/sound/requirements.txt
python scripts/sound/get_models.py --cache ./work/speech voice verify
python scripts/sound/synthesise.py --cache ./work/speech --output ./work/content/ORIG-T1
python scripts/sound/build.py --cache ./work/speech --output ./work/content/ORIG-T1
python scripts/sound/check_audio.py --cache ./work/speech --output ./work/content/ORIG-T1 --asr
python scripts/sound/test_sound.py -v
node scripts/sound/verify_browser.mjs ./work/content/ORIG-T1
```

1. `part1.txt` 至 `part4.txt` 每行保存一个发音单元。字段依次为角色、原文、句后停顿秒数、可选的发音替换，中间用竖线分隔。
2. `synthesise.py` 在 CPU 上单线程生成各句。逐句缓存，意外中断可重跑。按解码采样数确定每句的起止点，压制过强峰值，拼接预读与检查停顿，压制为 24 kHz 单声道 MP3。通过完整解码回读检查样本数量。
3. `build.py` 将题目、答案、原文和逐句时间轴合并，校验题号、选项、填空、文字答案与文件哈希。平面图由 `depot.py` 从确定坐标绘制。脚本没有把教材图像用作原创题。
4. `check_audio.py` 检查各句的实际信号、电平和静音时间。可选 `--asr` 输出逐批语音辨识结果和脚本差异，便于排查读音。识别结果不会自动改动答案。不同的硬件及软件版本可能导致模型合成和压缩字节存在差异，须使用同一次构建的 JSON 与音频。
5. `verify_browser.mjs` 使用已安装的 Chrome 和项目的 Playwright。离线运行，静音验证本地 Blob、Range 局部读取、播放、跳转、倍速、结束事件和逐句音频。也可直接传入完整的原创卷 ZIP 检查打包结果。

重建命令只生成听力部分。完整原创卷还需要匹配的阅读和写作文件。一般使用时保留随项目提供的完整原创资源包即可。

## 模型与工具来源

- 合成使用 [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) 及 [kokoro-onnx 官方发布页](https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.1)。采用 v1.1 发布目录下的英语 v1.0 权重和声音向量，分别混合多个[英式、美式预置音色](https://huggingface.co/hexgrad/Kokoro-82M/blob/main/VOICES.md)。所有角色均为合成音。
- 语音核对使用 [Whisper](https://github.com/openai/whisper)、[whisper.cpp 模型文件目录](https://huggingface.co/ggerganov/whisper.cpp)和 [pywhispercpp](https://github.com/absadiki/pywhispercpp)。模型下载脚本固定文件名与 SHA-256。模型本身不进入平板安装包。
