# 柏宝绘 · BA-Stage 联动版 0.3.10-bastage.4

基于 [baibai-git/ST-BaiBai-Image](https://github.com/baibai-git/ST-BaiBai-Image) v0.3.10（65350fa，作者：柏柏）的 BA-Stage 联动二改版。

## MomoTalk 照片（0.3.10-bastage.4）

- 新卡可按当前聊天补建缺失的角色档，只把确认的单一身份写入 fandom 栏。旧卡仍可传入平面标签。
- 照片沿用当前出图方案可共享的打标要求。手机自拍构图说明单独传递。仅保存不发请求，重绘只请求出图，点击 AI 重写才会发起一次打标请求。
- 主线发布后，TT 已使用 mmt-selfie 测试分支的用户请切回 main，更新并刷新。一直使用 main 的用户直接更新并刷新即可。

## TT 一键安装

1. 先备份柏宝绘配置并停用原版或其他副本，避免重复注册。
2. 在 TauriTavern 的扩展管理中选择「安装扩展」，粘贴下面的仓库地址并安装：

       https://github.com/Ko1shi-233/ST-BaiBai-Image-BAStage.git

3. 刷新 TT，确认已启用「柏宝绘 · BA-Stage 联动版」，在「渠道」中检查出图后端配置。
4. 在 BA-Stage 的 MomoTalk 中编辑照片提示词，打开柏宝绘「角色管理」查看「本聊天角色」。

## 联动接口

- `globalThis.BAStageBaiBai.openPromptEditor(draft)`：打开原生提示词编辑器。应用时返回草稿和 `regenerate`，取消返回 `null`。AI 重写默认使用柏宝绘的提示词渠道，也可沿用调用方传入的回调。
- `globalThis.BAStageBaiBai.upsertChatCharacter(char)`：将缺少的角色写入当前聊天元数据并刷新列表，保留已建档的同名角色，不新增或改写主聊天楼层。

- characterFieldsVersion 为 1 时，可用 upsertChatCharacter(char, {live, signal}) 异步补档。char 含 name、fields.fandom 和空字符串 raw、nl，live 用于校验当前会话。已有或冲突的档案不会被覆盖。
- photoRulesVersion 为 1 时，getPhotoRules() 同步返回只读规则快照或 null。momoSelfieFraming 单独提供，调用方仅在 MomoTalk 照片任务中使用一次。

保留上游 STBaiBaiImage 接口及最低客户端版本要求（1.12.13）。如需更新，请使用本联动仓，直接覆盖原版文件会丢失桥接。

## 实时请求（0.3.10-bastage.3）

- BAStageBaiBai.getActiveRequests() 同步返回正在请求后端的快照数组。每项包含 requestId、kind（llm / tag / image）、startedAt（毫秒时间戳）、chatId、messageId、swipeId、slotSeq、promptHash。没有关联的字段为 null，未定位楼层的请求不应用于楼层计时。
- BAStageBaiBai.subscribeActiveRequests(listener) 在变化时传入完整快照，返回取消订阅函数。初始值用 getActiveRequests() 读取。清空请求历史不影响实时请求。等待并发、重试等待、已知远端排队、占位符扫描和落盘不计时。
- STBaiBaiImage.generate 的第二个参数可传 scope: {chatId, messageId, swipeId, slotSeq, promptHash} 明确关联楼层；不传时不推测消息。

## 楼层接口 v1（0.3.10-bastage.2）

手动覆盖：将本目录的 manifest.json、dist/index.js、dist/index.css 按原目录结构放入已安装的 third-party/ST-BaiBai-Image-BAStage/，然后刷新客户端。无需复制测试文件。

使用 globalThis.BAStageBaiBai，检查 floorApiVersion === 1。楼层定位参数 at = { chatId, messageId, swipeId } 指向当前聊天、从零计数的消息和当前 swipe（无 swipe 时为 0）。

- getFloor(at) 同步返回楼层快照，包含 revision 和 slots。每个槽位提供 ref、slotSeq、promptHash、fields、status、phase、error、selectedGenerationId 和 history。引用格式为 { chatId, messageId, swipeId, slotSeq, revision }；优先直接使用 slot.ref。引用仅在当前加载周期内有效，stale_ref 表示需要重读楼层。
- ensurePlaceholder({ ...at, paragraph, fields }) 在指定正文段落后插入原生标签。paragraph 可传从零计数的正文段落序号、P1 等原生段落 ID、段落文本或 { sourceLine }；省略时取最后一段。已有标签时返回原槽位。fields 使用 tag（也接受 prompt）、nl、negative、characters、size。
- generateSlot(ref, { redraw, signal, onProgress }) 首次出图，已有选图时用 redraw: true 追加版本。updateSlotPrompt(ref, fields, { regenerate }) 局部更新，保留旧提示词图片桶；regenerate 为真时立即出图。
- selectSlotVersion(ref, generationId) 与原生翻页共享选择。deleteSlotImage(ref, generationId) 仅删除该槽位的指定版本；删完保留占位符。原生历史保存在 extra.bbiImage[swipeId][promptHash]，选图保存在 extra.bbiFloor[swipeId][slotSeq][promptHash].selectedGenerationId。
- 以上写操作均返回 Promise，成功结果为楼层快照，附带目标 slot、slotSeq 和新 ref。subscribeFloor(listener) 返回取消订阅函数。事件包含 type、楼层定位参数、slotSeq、ref、snapshot；离开原聊天时 snapshot 可为 null。类型为 start、progress、complete、fail、cancel、prompt-update、version-select、image-delete。

本地验证：node --test tests/batch24b-bridge.test.mjs（模拟宿主和出图后端）。
