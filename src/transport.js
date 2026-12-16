import { initializeApp } from "firebase/app";
import { getAuth, signInAnonymously } from "firebase/auth";
import {
  getDatabase,
  connectDatabaseEmulator,
  ref,
  get,
  set,
  update,
  push,
  onValue,
  onChildAdded,
  onDisconnect,
  serverTimestamp,
  runTransaction,
} from "firebase/database";
import {
  room,
  join,
  action,
  state,
  advance,
  reset,
  save,
  restore,
  now,
  align,
  layout,
  send,
  seek,
  chooseOni,
} from "./engine.js";
import { article } from "./pool.js";
const config = !navigator.onLine
  ? {}
  : await fetch("./firebase-config.json", { cache: "no-store" })
      .then((r) => r.json())
      .catch(() => ({}));
const test =
  location.hostname === "127.0.0.1" && location.search.includes("emulator");
export const online =
  test || !!(config.databaseURL && config.apiKey && navigator.onLine);
const day = 86400000,
  grace = 60000;
const uid = () => crypto.randomUUID().replaceAll("-", "");
const json = JSON.stringify;
export function io() {
  const handlers = {};
  const fire = (k, v) => handlers[k]?.(v);
  let db,
    me,
    code,
    owner,
    r,
    phase,
    control,
    live = {},
    stopInbox,
    stopSignal,
    connected = true,
    lastView,
    lastAt = 0,
    callSeq = 0;
  let lastBoard,
    lastVersion = -1,
    lastGain = 0,
    serial = Promise.resolve(),
    incoming = Promise.resolve();
  const here = (k) => ref(db, "rooms/" + code + (k ? "/" + k : ""));
  const enqueue = (fn) =>
    (serial = serial.then(fn).catch((err) => {
      console.error(err);
      fire("note", "同期に失敗しました。再接続してください");
    }));
  const socket = {
    connected: true,
    on(k, f) {
      handlers[k] = f;
    },
    emit(type, ...args) {
      if (type === "join") {
        connect(args[0]).catch((e) => {
          console.error(e);
          fire("fail", "接続できません。ルームと通信状態をご確認ください");
        });
        return;
      }
      const [op, b] = args;
      if (op === "view") {
        if (online && !connected) return;
        const v = json(b);
        if (lastView === v) return;
        if (b && now() - lastAt < 450) return;
        lastView = v;
        lastAt = now();
      }
      if (!online) enqueue(() => handle(me, args));
      else if (connected)
        push(here("inbox"), {
          id: me,
          body: json(args),
          at: serverTimestamp(),
        }).catch(() => fire("note", "操作を送信できませんでした"));
    },
  };
  function deliver(packet) {
    incoming = incoming
      .then(async () => {
        if (!packet) return;
        const { s, calls, board } = packet;
        if (packet.left) {
          fire("left");
          return;
        }
        if (packet.error) {
          fire("fail", packet.error);
          return;
        }
        if (!s) return;
        if (phase !== s.phase) {
          stopSignal?.();
          stopSignal = undefined;
          lastView = undefined;
          lastGain = 0;
          lastAt = 0;
        }
        phase = s.phase;
        if (online && s.phase === "hide" && s.rev) {
          const a = await article(s.rev);
          const temp = { a, c: s.c };
          layout(temp, false);
          s.rows = temp.rows;
        }
        if (online && s.phase === "seek") {
          if (lastBoard?.id !== board)
            lastBoard = JSON.parse((await get(here("board/" + me))).val());
          if (lastBoard.id !== board) return;
          Object.assign(s, lastBoard.data);
        }
        s.time = now();
        fire("state", s);
        // The signal is members-only. Subscribe once the board is mounted,
        // so the initial snapshot includes any movement during loading.
        if (online && phase === "seek" && !stopSignal) {
          stopSignal = onValue(here("signal"), (snap) => {
            if (snap.exists()) event(JSON.parse(snap.val()));
          }, () => {
            stopSignal = undefined;
            fire("note", "鬼の視界を取得できません。再接続してください");
          });
        }
        const fresh = (calls || []).filter(
          (c) => c.seq > callSeq && now() - c.at < 6000,
        );
        if (fresh.length) {
          callSeq = fresh.at(-1).seq;
          fire("calls", fresh);
        }
        if (packet.message) fire("note", packet.message);
      })
      .catch((e) => {
        console.error(e);
        fire("note", "読み込みに失敗しました。再読み込みしてください");
      });
  }
  function event(e) {
    if (!e || phase !== "seek") return;
    if (e.view !== undefined) fire("view", e);
    if (e.gain && e.gain.at > lastGain && now() - e.gain.at < 1800) {
      lastGain = e.gain.at;
      fire("gains", [e.gain]);
    }
  }
  function controlFor(room, leader) {
    return {
      owner: leader,
      phase: room.phase,
      oni: room.鬼?.id || "",
      until: now() + day,
      members: Object.fromEntries(
        room.people.filter((p) => !p.bot).map((p) => [p.id, true]),
      ),
    };
  }
  function packet(p, updates) {
    const s = state(r, p);
    const packet = {
      s,
      calls: r.calls?.filter((x) => now() - x.at < 6000),
      message: r.msg,
    };
    if (!online) return packet;
    if (s.phase === "hide") delete s.rows;
    if (s.phase === "result") {
      delete s.rows;
      delete s.owners;
      delete s.kinds;
    }
    if (s.phase === "seek") {
      packet.board = r.seekAt;
      if (r.published !== r.seekAt)
        updates["board/" + p.id] = json({
          id: r.seekAt,
          data: { rows: s.rows, owners: s.owners, kinds: s.kinds },
        });
      delete s.rows;
      delete s.owners;
      delete s.kinds;
    }
    return packet;
  }
  let signalKey = "",
    publishedGain = {};
  async function publish(updates = {}, force = false) {
    if (!r) return;
    if (!r.people.length) {
      if (online) await set(here(""), null);
      return;
    }
    const changed = lastVersion !== r.v || force;
    if (changed) {
      lastVersion = r.v;
      for (const p of r.people.filter((p) => !p.bot)) {
        const out = packet(p, updates);
        if (online) updates["out/" + p.id] = json(out);
        else deliver(out);
      }
      r.msg = null;
      if (r.phase === "seek") r.published = r.seekAt;
      if (r.phase === "lobby") {
        updates.board = null;
        updates.signal = null;
        updates.gains = null;
        publishedGain = {};
        signalKey = "";
      }
    }
    if (r.phase === "seek") {
      const view = { view: r.view, sel: r.sel ?? null };
      if (signalKey !== json(view)) {
        signalKey = json(view);
        if (online) updates.signal = signalKey;
        else event(view);
      }
      for (const p of r.people) {
        const gain = p.gains?.at(-1);
        if (gain && gain.at !== publishedGain[p.id]) {
          publishedGain[p.id] = gain.at;
          if (online) updates["gains/" + p.id] = json({ gain });
          else event({ gain });
        }
      }
    }
    if (!online) return;
    if (changed || updates.checkpoint) {
      updates.control = controlFor(r, me);
      updates.private = save(r);
    }
    delete updates.checkpoint;
    if (Object.keys(updates).length) await update(here(""), updates);
  }
  async function handle(id, args, key) {
    if (!r || owner !== me) return;
    const u = key ? { ["inbox/" + key]: null } : {};
    const [op, b] = args;
    let p = r.people.find((x) => x.id === id);
    try {
      advance(r);
      if (op === "join") {
        if (!p) {
          join(r, id, b);
          u["notice/" + id] = null;
        } else {
          p.sock = true;
          delete p.off;
          send(r);
        }
      } else if (p) {
        if (
          op === "start" &&
          r.phase === "lobby" &&
          r.people.length > 1 &&
          r.people[0] === p &&
          !r.chosen
        ) {
          r.chosen = chooseOni(r).id;
          if (r.chosen === me) {
            // Move adjudication before dealing, so the seeker never gets the answers.
            const next = r.people.find((q) => q.id !== me && q.sock);
            if (!next) throw Error("全員の接続を確認してください");
            await update(here(""), {
              private: save(r),
              control: controlFor(r, next.id),
            });
            return;
          }
        }
        if (r.paused) throw Error("鬼の再接続を待っています");
        await action(r, p, op, b);
        if (op === "edit" || op === "club") u.checkpoint = true;
        if (op === "join") u["notice/" + id] = null;
        if (op === "leave" && !r.people.includes(p)) {
          if (!online) {
            fire("left");
            return;
          }
          u["out/" + id] = json({ left: true });
          if (r.phase !== "lobby" || id===me) {u["gains/" + id] = null;u["board/" + id] = null;}
          if (!r.people.length) {
            await set(here(""), null);
            return;
          }
          if (id === me) {
            await update(here(""), {
              ...u,
              private: save(r),
              control: controlFor(r, r.people[0].id),
            });
            return;
          }
        }
      }
    } catch (e) {
      if (op === "start") delete r.chosen;
      if (!online) fire("note", e.message);
      else if (!p) u["out/" + id] = json({ error: e.message, at: now() });
      else u["notice/" + id] = json({ text: e.message, at: now() });
    }
    await publish(u);
  }
  function resume() {
    const diff = now() - r.paused;
    if (r.end) r.end += diff;
    if (r.seekAt) r.seekAt += diff;
    r.tick = now();
    r.paused = null;
    send(r);
  }
  function presence() {
    for (const p of [...r.people]) {
      if (p.bot) continue;
      const mark = live[p.id];
      if (mark === true) {
        if (!p.sock) {
          p.sock = true;
          delete p.off;
          send(r);
        }
        if (p === r.鬼 && r.paused) resume();
        continue;
      }
      if (typeof mark !== "number") continue;
      if (p.sock) {
        p.sock = false;
        p.off = mark;
        send(r);
      }
      if (p === r.鬼 && ["hide", "seek"].includes(r.phase) && !r.paused)
        r.paused = mark;
      if (now() - mark < grace) continue;
      if (p === r.鬼 && r.paused) {
        reset(r);
        break;
      }
      if (r.phase === "lobby" || r.phase === "result") {
        r.people = r.people.filter((x) => x.id !== p.id);
        send(r);
      } else if (r.phase === "hide" && !p.ok && !r.end) {
        p.ok = true;
        send(r);
        if (r.people.every((q) => q === r.鬼 || q.ok)) seek(r);
      }
    }
  }
  async function lead() {
    if (owner !== me) return;
    const snapshot = await get(here("private"));
    if (owner !== me || !snapshot.exists()) return;
    const data = JSON.parse(snapshot.val());
    if (data.phase !== "lobby") data.a = await article(data.stageRev);
    r = restore(json(data));
    lastVersion = -1;
    if (r.phase === "seek") r.tick = Math.max(now(), r.seekAt);
    presence();
    await publish({}, true);
    if (owner !== me) return;
    stopInbox = onChildAdded(here("inbox"), (snap) => {
      const msg = snap.val();
      enqueue(async () => {
        if (owner !== me) return;
        let args;
        try {
          args = JSON.parse(msg.body);
        } catch {}
        if (!Array.isArray(args) || now() - msg.at > grace)
          return set(snap.ref, null);
        await handle(msg.id, args, snap.key);
      });
    });
  }
  async function connect({ code: invite, name }) {
    if (invite && !/^[0-9a-f]{32}$/.test(invite)) throw Error("invalid link");
    code = invite || uid();
    if (!online) {
      if (invite) return fire("fail", "オンライン対戦は準備中です");
      owner = me = uid();
      r = room(code, me, name);
      fire("token", { code, key: me });
      await publish();
    } else {
      const app = initializeApp(
        test
          ? {
              projectId: "demo-7724",
              databaseURL: "https://demo-7724.firebaseio.com",
            }
          : config,
      );
      db = getDatabase(app);
      if (test) {
        me = sessionStorage.uid ??= uid();
        connectDatabaseEmulator(db, "127.0.0.1", 9000, {
          mockUserToken: { sub: me },
        });
      } else {
        const auth = getAuth(app);
        await auth.authStateReady();
        me = (auth.currentUser ?? (await signInAnonymously(auth)).user).uid;
      }
      onValue(ref(db, ".info/serverTimeOffset"), (x) => align(x.val() || 0));
      const presenceRef = here("presence/" + me);
      if (!invite) {
        const initial = room(code, me, name);
        await set(here(""), {
          control: controlFor(initial, me),
          private: save(initial),
          presence: { [me]: true },
        });
      } else {
        const c = (await get(here("control"))).val();
        if (c?.until < now()) await set(here(""), null);
        if (!c || c.until < now())
          return fire("fail", "ルームが見つからないか、期限が切れています");
        if (!c.members?.[me] && c.phase !== "lobby")
          return fire("fail", "ゲーム進行中です");
      }
      fire("token", { code, key: me });
      onValue(ref(db, ".info/connected"), async (snap) => {
        connected = socket.connected = !!snap.val();
        lastView = undefined;
        if (!connected) {
          fire("disconnect");
          return;
        }
        await onDisconnect(presenceRef).set(serverTimestamp());
        await set(presenceRef, true);
      });
      onValue(here("presence"), (x) => {
        live = x.val() || {};
      });
      onValue(here("control"), (x) => {
        control = x.val();
        if (!control) {
          fire("left");
          return;
        }
        if (control.owner === owner) return;
        owner = control.owner;
        stopInbox?.();
        r = null;
        if (owner === me) enqueue(lead);
      });
      let initialOut = true;
      onValue(here("out/" + me), (x) => {
        const data = x.exists() ? JSON.parse(x.val()) : null;
        const stale = initialOut && (data?.left || data?.error);
        initialOut = false;
        if (!stale) deliver(data);
      });
      onValue(here("notice/" + me), (x) => {
        if (x.exists()) {
          const e = JSON.parse(x.val());
          if (now() - e.at < 3000) fire("note", e.text);
        }
      });
      onValue(here("gains/" + me), (x) => {
        if (x.exists()) event(JSON.parse(x.val()));
      });

      if (invite)
        await push(here("inbox"), {
          id: me,
          body: json(["join", name]),
          at: serverTimestamp(),
        });
    }
    let busy = false;
    setInterval(() => {
      if (!connected || busy) return;
      if (online && control?.until < now()) {
        set(here(""), null).catch(() => {});
        return;
      }
      if (
        online &&
        owner !== me &&
        control?.members?.[me] &&
        typeof live[owner] === "number" &&
        now() - live[owner] >= grace &&
        (control.phase === "lobby" ||
          control.phase === "result" ||
          control.oni !== me)
      ) {
        const old = owner;
        runTransaction(
          here("control/owner"),
          (v) => (v === old ? me : undefined),
          { applyLocally: false },
        ).catch(() => {});
        return;
      }
      if (!r || owner !== me) return;
      busy = true;
      enqueue(async () => {
        try {
          if (!r) return;
          if (online) presence();
          advance(r);
          await publish();
        } finally {
          busy = false;
        }
      });
    }, 180);
  }
  queueMicrotask(() => fire("connect"));
  return socket;
}
