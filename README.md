# 柏宝绘 · BA-Stage 联动版 0.3.9-bastage.3

基于 [baibai-git/ST-BaiBai-Image](https://github.com/baibai-git/ST-BaiBai-Image) v0.3.9（b327ba2，作者：柏柏）的 BA-Stage 联动二改版。

## TT 一键安装

1. 先备份柏宝绘配置并停用原版或其他副本，避免重复注册。
2. 在 TauriTavern 的扩展管理中选择「安装扩展」，粘贴下面的仓库地址并安装：

       https://github.com/Ko1shi-233/ST-BaiBai-Image-BAStage.git

3. 刷新 TT，确认已启用「柏宝绘 · BA-Stage 联动版」，在「渠道」中检查出图后端配置。
4. 在 BA-Stage 的 MomoTalk 中编辑照片提示词，打开柏宝绘「角色管理」查看「本聊天角色」。

## 联动接口

- `globalThis.BAStageBaiBai.openPromptEditor(draft)`：打开原生提示词编辑器。应用时返回草稿和 `regenerate`，取消返回 `null`。AI 重写使用柏宝绘的提示词渠道，独立草稿不写入聊天楼层。
- `globalThis.BAStageBaiBai.upsertChatCharacter(char)`：将缺少的角色写入当前聊天元数据并刷新列表，保留已建档的同名角色，不新增或改写主聊天楼层。

保留上游 STBaiBaiImage 接口及最低客户端版本要求（1.12.13）。如需更新，请使用本联动仓，直接覆盖原版文件会丢失桥接。
