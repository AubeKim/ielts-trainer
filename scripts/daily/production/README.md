# 每日听力制作与复核

在项目根目录执行下列命令。依赖和素材下载见 [原声制作工具说明](../../sound/README.md)。生成过程只使用本地英文语音模型，按天、按话轮顺序在单线程 CPU 上运行，无需播放录音。

```bash
python -B -u scripts/daily/production/build.py --models ./work/speech --output ./work/daily/audio
python -B -u scripts/daily/production/build.py --models ./work/speech --output ./work/daily/audio --verify
```

可用 `--days 1 2` 限定范围，或用 `--wait 18000` 等待尚未写入的原稿。多次执行会按原稿哈希更新改过的内容，复用没变的音频片段。中断后重跑同一命令即可。请勿同时启动多个写入进程。

每一天的 NN.mp3 是 24 kHz 单声道、56 kbps 英文合成练习录音。NN.json 保留原稿字段，根据每个片段实际采样数添加起止时间和总时长，单位为秒。请等日志输出 READY 后再打包。隐藏目录 .clips 和 .audit 是内部缓存和核查记录，不进入应用。检查包括原稿及录音哈希、各帧格式、重复音轨、全轨解码长度、逐句音量及间隔、原文证据范围。每分钟词数包含句间停顿，目标为 140 至 160 词。

## 跨平台校验

01–18 的原始音频与时间轴按接收清单逐字节复核。Linux 上 FFmpeg 7.1.5 与 9.0.2 针对同一 MP3 得到相同的解码音频，原机留存的 PCM 摘要与其不同，其他审计字段一致。没有原机 PCM，未推定绝对差值。decoder-hashes.json 按 MP3 的 SHA-256 绑定原审计与双重复验的 Linux 摘要。仅当这三个摘要逐项对应时接受已复验的差异。其他校验仍全部执行，原审计保持不变。

第 22 单元出现末帧多解码 5 个静音采样点。针对可能跨帧的填充，在编码前只给最后的静音加至多 287 个采样点。使用项目虚拟环境执行 tests/mp3-tail.py 可验证边界。原始语音、起止位置和采样总数检查不变。
