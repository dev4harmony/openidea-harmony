// LSP 基础分帧：Content-Length 头 + UTF-8 JSON 体。
// 字节级读取，避免把多字节字符切断。

/** 解析一路输入流中的 LSP 消息。 */
export class FrameReader {
  constructor(onMessage) {
    this.buffer = Buffer.alloc(0);
    this.onMessage = onMessage;
  }

  /** @param {Buffer} chunk */
  push(chunk) {
    this.buffer = this.buffer.length ? Buffer.concat([this.buffer, chunk]) : chunk;
    for (;;) {
      const headerEnd = this.buffer.indexOf('\r\n\r\n');
      if (headerEnd < 0) return;
      const header = this.buffer.subarray(0, headerEnd).toString('ascii');
      const match = /Content-Length:\s*(\d+)/i.exec(header);
      if (!match) {
        // 头不合规：丢弃到下一个分隔符，避免卡死。
        this.buffer = this.buffer.subarray(headerEnd + 4);
        continue;
      }
      const length = Number(match[1]);
      const bodyStart = headerEnd + 4;
      if (this.buffer.length < bodyStart + length) return;
      const body = this.buffer.subarray(bodyStart, bodyStart + length).toString('utf8');
      const raw = this.buffer.subarray(0, bodyStart + length);
      this.buffer = this.buffer.subarray(bodyStart + length);
      this.onMessage(body, raw);
    }
  }
}

/** 把一条 JSON-RPC 消息编码成 LSP 帧。 */
export function encode(message) {
  const body = Buffer.from(JSON.stringify(message), 'utf8');
  return Buffer.concat([Buffer.from(`Content-Length: ${body.length}\r\n\r\n`, 'ascii'), body]);
}
