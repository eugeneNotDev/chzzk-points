// 폭탄 돌리기 방 — 연결·로그인·지급은 party.ts, 판정은 game.ts.
import type { Env } from "../index";
import { PartyRoom, type Conn } from "../party";
import { BombGame } from "./game";
import { BOMB } from "./rules";

export class BombRoom extends PartyRoom<BombGame> {
  constructor(store: ConstructorParameters<typeof PartyRoom>[4], env: Env) {
    super(new BombGame(), "bomb", "폭탄 돌리기", BOMB, store, env);
  }
  protected act(_: Conn, id: string, m: Record<string, unknown>) {
    const g = this.game;
    if (m.t === "pos") g.pos(id, Number(m.x), Number(m.y));
    else if (m.t === "dash") g.useDash(id);
    else if (m.t === "peel") g.throwPeel(id, Number(m.x), Number(m.y));
  }
  protected command(id: string, cmd: string) {
    return cmd === "start" || cmd === "practice" ? this.game.start({ practice: cmd === "practice", by: id }) : null;
  }
}
