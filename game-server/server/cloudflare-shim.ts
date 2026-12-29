// src/index.ts가 쓰는 Cloudflare 전용 부품을 일반 Node 서버에서 흉내 냄(빌드할 때 "cloudflare:workers" 대신 들어감).
// Room이 쓰는 것만 있음: 저장소 get/put, blockConcurrencyWhile, waitUntil
export class DurableObject<E = unknown> {
  constructor(
    protected ctx: unknown,
    protected env: E,
  ) {}
}
