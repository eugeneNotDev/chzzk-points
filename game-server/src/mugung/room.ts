// 무궁화 꽃이 피었습니다 방 — 연결·로그인·지급은 party.ts, 판정은 game.ts.
import type { Env } from "../index";
import { PartyRoom, type Conn } from "../party";
import { MugungGame } from "./game";
import { MUGUNG } from "./rules";

export class MugungRoom extends PartyRoom<MugungGame> {
  constructor(store: ConstructorParameters<typeof PartyRoom>[4], env: Env) {
    super(new MugungGame(), "mugung", "무궁화 꽃이 피었습니다", MUGUNG, store, env);
  }
  protected act(_: Conn, id: string, m: Record<string, unknown>) {
    const g = this.game, n = (k: string) => Number(m[k]);
    if (m.t === "pos") g.pos(id, n("d"), n("x"), n("b"), n("u"), m.r === true);
    else if (m.t === "fall") g.fall(id);
    else if (m.t === "tap") g.tap(id);
    else if (m.t === "hold") g.hold(id, m.on === true);
    else if (m.t === "close") g.close(id);
    else if (m.t === "aim") g.look(id, n("y"), n("p"), m.s === true);
    else if (m.t === "shot") g.shoot(id, n("y"), n("p"), n("i"));
  }
  protected command(id: string, cmd: string) {
    if (cmd === "start") return this.game.start();
    if (cmd === "practice" || cmd === "practice-run") return this.game.start({ practice: cmd === "practice" ? "shooter" : "runner", by: id });
    return null;
  }
}
