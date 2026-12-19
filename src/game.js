import {mountSlot, clubIcon} from "./slot.js";
import { choices } from "./settings.js";
import { phaseChanged } from "./pwa.js";
import { io, online } from "./transport.js";
import QR from "qrcode";
import { parts, edge } from "./changes.js";
const $ = (s) => document.querySelector(s),
  main = $("main"),
  socket = io(),
  sendAction = (...args) => socket.emit("act", ...args);

// Keep high-frequency input independent of buttons awaiting a room update.
const labelsWhileWaiting = new Map(Object.entries({
  start: "開始中…", reset: "移動中…", leave: "退出中…", endTest: "終了中…",
  ok: "送信中…", release: "解除中…", guess: "指摘中…", clearScores: "",
  practice: "", swap: "", vote: "", oniMode: "",
}));
let pending;
function markPending() {
  if (!pending) return;
  for (const el of main.querySelectorAll("button[data-a]:enabled, details input:enabled")) {
    el.disabled = true;
    el.dataset.waiting = "true";
    if (el.dataset.a !== pending.op) continue;
    el.setAttribute("aria-busy", "true");
    const label = labelsWhileWaiting.get(pending.op);
    if (label) {
      el.dataset.previous = el.textContent;
      el.textContent = label;
    }
  }
}
function unlock() {
  if (!pending) return;
  pending = null;
  $(".badge")?.classList.remove("spinning");
  for (const el of main.querySelectorAll("[data-waiting]")) {
    el.disabled = false;
    el.removeAttribute("aria-busy");
    if (el.dataset.previous) el.textContent = el.dataset.previous;
    delete el.dataset.previous;
    delete el.dataset.waiting;
  }
}
function act(op, ...args) {
  if (pending && !["view", "edit"].includes(op)) return;
  if (labelsWhileWaiting.has(op)) {
    if (!socket.connected) return note("再接続を待ってください");
    pending = { op, phase: s.phase, left: s.left };
    markPending();
    if (op === "swap") $(".badge")?.classList.add("spinning");
  }
  sendAction(op, ...args);
}
function received(next) {
  if (!pending) return;
  if (pending.phase !== next.phase || next.paused) return unlock();
  const me = next.people.find(p => p.id === next.me);
  switch (pending.op) {
    case "vote": {
      const previous = s.people.find(p => p.id === s.me);
      if (!next.volunteer || !!me.v !== !!previous.v) unlock();
      break;
    }
    case "practice": if (next.c.practice !== s.c.practice) unlock(); break;
    case "oniMode": if (next.volunteer !== s.volunteer) unlock(); break;
    case "swap": if (next.left !== pending.left) unlock(); break;
    case "ok": if (me.ok) unlock(); break;
    case "release": if (!next.edit) unlock(); break;
    case "clearScores": if (next.people.every(p => !p.total)) unlock(); break;
    case "guess": if (next.sel == null) unlock(); break;
  }
}
const esc = (s) =>
  String(s ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const btn = (id, label, c = "", disabled = false) =>
  `<button data-a="${id}" class="${c}" ${disabled ? "disabled" : ""}>${label}</button>`;
const icon = (d) =>
  `<svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
let s,
  oni,
  draft,
  lastValid,
  hideTimer,
  delay,
  offset = 0,
  sel = null,
  form = {},
  joining = false,
  code = location.hash.slice(1),
  warned = false;
const link = () => location.origin + location.pathname + "#" + code;
function note(m) {
  $("aside").textContent = m;
  $("aside").hidden = false;
  clearTimeout(delay);
  delay = setTimeout(() => ($("aside").hidden = true), 3000);
}
function close() {
  $("dialog")?.remove();
}
function dialog(body) {
  close();
  document.body.insertAdjacentHTML(
    "beforeend",
    "<dialog>" + body + "</dialog>",
  );
  $("dialog").showModal();
}
function home(join = !!code) {
  phaseChanged("title");
  main.className = "home";
  if (!online) join = false;
  main.innerHTML =
    $("#hero").innerHTML +
    `<section><label>プレイヤー名<input id="name" maxlength="12" placeholder="名前を入力" value="${esc(localStorage.name)}"></label>
 ${
   !online
     ? btn("create", "1人で練習する") +
       "<small>オンライン対戦は準備中です</small>"
     : join
       ? btn("join", "招待されたルームに参加する") +
         btn("back", "トップに戻る", "plain")
       : btn("create", icon("M12 5v14M5 12h14") + "ルームをつくる") +
         '<small class="center">参加する方は、招待リンクを開くか<br>QRコードを読み取ってください。</small>'
 }</section>
 <footer>${btn("help", "遊び方", "plain")}</footer>`;
}
home();
window.addEventListener("hashchange", () => {
  if (location.hash.slice(1) !== code) location.reload();
});
function enterRoom(request) {
  if (joining) return;
  joining = true;
  phaseChanged("joining");
  const button = request.code ? $('[data-a="join"]') : $('[data-a="create"]');
  button.disabled = true;
  button.setAttribute("aria-busy", "true");
  button.textContent = request.code ? "参加中…" : online ? "作成中…" : "準備中…";
  $("#name").disabled = true;
  const back = $('[data-a="back"]');
  if (back) back.disabled = true;
  socket.emit("join", request);
}
socket.on("connect", () => {
  if (online && code && localStorage["room-" + code])
    enterRoom({
      code,
      token: localStorage["room-" + code],
      name: localStorage.name,
    });
});
socket.on("disconnect", () => {
  note("通信が切れました。再接続中…");
});
socket.on("token", (t) => {
  if (!online) return;
  code = t.code;
  localStorage["room-" + code] = t.key;
  history.replaceState(null, "", "#" + code);
});
socket.on("fail", (m) => {
  joining = false;
  unlock();
  note(m);
  s = null;
  home();
});
socket.on("left", () => {
  delete localStorage["room-" + code];
  location.replace(location.pathname);
});
socket.on("note", (message) => { unlock(); note(message); });
const labels = {
  hide: "擬態",
  seek: "探索",

  add: "追加文字数",
  remove: "削除文字数",
  swap: "変身回数",
  penalty: "確保失敗",
  showAllies: "味方の擬態を表示",
  bonus: "逃げ切り（点）",
  rate: "視界内（点/秒）",
};

const oniHead = `<svg aria-hidden="true" viewBox="0 0 48 48" width="36" height="36" fill="none" stroke="#48271e" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
<path fill="#ffcf55" d="M8 19Q3 11 8 3L19 14M40 19Q45 11 40 3L29 14"/>
<path fill="#ff6448" d="M6 22Q4 10 24 10T42 22Q48 23 42 31Q41 44 24 44T6 31Q0 23 6 22Z"/>
<path fill="#553329" d="M7 19Q3 9 14 10Q18 4 24 9Q30 4 34 10Q45 9 41 19Q34 22 30 16Q24 23 18 16Q13 22 7 19Z"/>
`;
const oniFace = oniHead + `<path d="M13 23L19 26M35 23L29 26" stroke-width="3.5"/>
<path fill="white" d="M13 33Q24 29 35 33L31 39L28 33H20L17 39Z" stroke-width="1.8"/>
</svg>`;
const happyOni = oniHead + `
<path d="M11 27Q15 19 19 26M29 26Q33 19 37 27" stroke-width="3"/>
<path d="M14 30Q24 32 34 30Q33 41 24 41T14 30Z" fill="#652738" stroke-width="1.6"/>
<path d="M18 38Q24 32 30 38Q24 42 18 38" fill="#ff8b95" stroke="none"/>
<path d="M16 31L19 35L21 31M27 31L29 35L32 31" fill="white" stroke="none"/>
</svg>`;
const sadOni = oniHead + `
<path d="M11 26Q16 27 19 22M29 22Q32 27 37 26M17 38Q24 30 31 38" stroke-width="3"/>
<path d="M13 27Q6 36 13 36T13 27M35 27Q28 36 35 36T35 27" fill="#91eaff" stroke="#fff" stroke-width="1"/>
</svg>`;
const volunteerMark = `<span class="oni-mark" role="img" aria-label="鬼を希望">${oniFace}</span>`;
function patchVotes(next) {
  if (
    next.c.practice !== s.c.practice ||
    next.me !== s.me ||
    next.host !== s.host ||
    next.people.length !== s.people.length ||
    next.people.some((p, i) =>
      ["id", "on", "name", "ok", "total"].some((k) => p[k] !== s.people[i][k]),
    )
  )
    return false;
  const rows = document.querySelectorAll(".roster li");
  if (rows.length !== next.people.length) return false;
  if (s.volunteer !== next.volunteer) {
    $(".roster").outerHTML = list(next);
    for (const button of document.querySelectorAll(".oni-mode button"))
      button.setAttribute("aria-pressed", String(button.dataset.a ===
        (next.volunteer ? "volunteer" : "equal")));
    if (rows.length === 1)
      updateSoloLabels(next.people[0].v);
    return true;
  }
  next.people.forEach((p, i) => {
    if (p.v === s.people[i].v) return;
    if (p.id === next.me) {
      rows[i]
        .querySelector(".oni-switch")
        .setAttribute("aria-checked", String(!!p.v));
      if (rows.length === 1)
        updateSoloLabels(p.v);
    } else if (p.v)
      rows[i]
        .querySelector("small")
        .insertAdjacentHTML("beforebegin", volunteerMark);
    else rows[i].querySelector(".oni-mark")?.remove();
  });
  return true;
}
function updateSoloLabels(voted) {
  for (const button of main.querySelectorAll("[data-a=start]:not([aria-busy])"))
    button.textContent = startLabel(true, voted);
}
function startLabel(solo, voted) {
  return solo
    ? "1人でテスト（" + (voted ? "鬼" : "ナナフシ") + "）"
    : "ゲーム開始";
}
function list(room = s) {
  const s = room;
  const lobby = s.phase === "lobby";
  return (
    '<ul class="roster">' +
    s.people
      .map((p) => {
        const self = p.id === s.me;
        const badge = !lobby || !s.volunteer
          ? ""
          : self
            ? `<button class="oni-switch" data-a="vote" role="switch" aria-checked="${!!p.v}" aria-label="鬼を希望する">${oniFace}</button>`
            : p.v
              ? volunteerMark
              : "";
        const status = !p.on
          ? "切断中"
          : s.oni === p.id
            ? "鬼"
            : p.ok
              ? "OK"
              : "";
        return `<li><b>${esc(p.name)}${self ? "（あなた）" : ""}</b>${badge}<small>${p.id === s.host ? "ホスト " : ""}${status}</small>${lobby ? `<strong class="total" aria-label="累計${p.total}ポイント">${p.total.toLocaleString("ja-JP")} pt</strong>` : ""}</li>`;
      })
      .join("") +
    "</ul>"
  );
}
function valueLabel(k, v) {
  if (k === "hide" && v === 0) return "∞";
  if (k === "penalty") return "-" + v + "秒";
  if (k === "hide" || k === "seek") return v >= 120 ? v / 60 + "分" : v + "秒";
  return v + (k === "swap" ? "回" : "字");
}
function setting(k) {
  const fixed = k === "hide" && s.c.practice;
  const v = fixed ? 0 : form[k] ?? s.c[k],
    options = choices[k];
  if (k === "showAllies")
    return `<label class="ally-toggle">${labels[k]}<input type="checkbox" role="switch" data-k="showAllies" ${v !== false ? "checked" : ""}><span aria-hidden="true"></span></label>`;
  if (!options)
    return `<label>${labels[k]}<input type="number" data-k="${k}" min="0" max="${k === "bonus" ? 1000 : 10}" value="${v}"></label>`;
  const label = valueLabel(k, v);
  return `<label class="slider">${labels[k]}<output>${label}</output><input type="range" ${fixed ? "disabled" : ""} aria-label="${labels[k]}" aria-valuetext="${label}" data-k="${k}" min="0" max="${options.length - 1}" step="1" value="${options.indexOf(v)}"></label>`;
}
function lobby() {
  const host = s.host === s.me,
    solo = s.people.length === 1,
    voted = !!s.people.find((p) => p.id === s.me).v,
    practice = s.c.practice,
    start = practice ? btn("start", "練習モードで開始", "practice-start") : btn("start", startLabel(solo, voted));
  return `${online ? `<section class="center"><h3>友だちを招待</h3><img class="qr" alt="参加用QRコード" ><div class="invite">${btn("share", "共有する")}</div></section>` : ""}
 <section><div class="roster-head"><h3>参加者　${s.people.length} / ${s.c.maxPlayers}</h3>${host ? btn("askScores", "リセット", "secondary", !s.people.some((p) => p.total)) : ""}</div>${list()}</section>
 ${
   host
     ? `${start}<details class="lobby-settings" ${form.open ? "open" : ""}><summary>ゲーム設定</summary><div class="grid">
       <label class="ally-toggle practice-toggle">練習モード🔰<input type="checkbox" role="switch" data-k="practice" ${practice ? "checked" : ""}><span aria-hidden="true"></span></label>
       <label class="ally-toggle kids-toggle">こどもモード<input type="checkbox" role="switch" data-k="kids" ${form.kids ? "checked" : ""}><span aria-hidden="true"></span><small>どうわと、やさしいことばであそぶよ</small></label>
       ${practice ? '<div class="practice-info">鬼はホスト固定・擬態時間は無制限<br>得点は累計に加算されません</div>' : `<div class="oni-setting">鬼の選択
         <div class="oni-mode" role="group" aria-label="鬼の選択">
           <button data-a="equal" aria-pressed="${!s.volunteer}">均等</button>
           <button data-a="volunteer" aria-pressed="${s.volunteer}">立候補</button>
         </div>
       </div>`}${Object.keys(labels).map(setting).join("")}</div></details>${start}`
     : practice ? '<div class="practice-info">練習モード🔰　鬼はホスト固定<br>ホストの開始を待っています</div>' : "ホストの開始を待っています"
 }
 ${btn("leave", "退出", "plain lobby-leave")}`;
}
function source() {
  if (s.c.kids) return '<div class="kids-note">こどもモード　・　ゲーム用に書いたお話だよ</div>';
  return `<div class="notice">ゲーム用に抜粋・改変した記事です。架空の情報を含み、事実確認には使用できません。Wikipedia・ウィキメディア財団の非公式ゲームです。<br>${s.live ? `出典　日本語版Wikipedia「<a target="_blank" rel="noreferrer" href="https://ja.wikipedia.org/wiki/${encodeURIComponent(s.title)}">${esc(s.title)}</a>」の投稿者（<a target="_blank" rel="noreferrer" href="https://ja.wikipedia.org/w/index.php?oldid=${s.rev}">取得版</a>）・改変版とも <a target="_blank" rel="noreferrer" href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>` : "オリジナル練習記事「喫茶店」"}</div>`;
}
const clock = "<time></time>";
const color = (id) => {
  const index = s.people
    .filter((p) => p.id !== s.oni)
    .findIndex((p) => p.id === id);
  return [
    "#146342",
    "#974200",
    "#1d55a4",
    "#a32057",
    "#6538a7",
    "#006971",
    "#785900",
  ][Math.max(0, index) % 7];
};
function highlight(i, k) {
  const id = s.owners?.[i][k];
  if (!id) return "";
  return s.kinds?.[i][k] === "add"
    ? "background:" + color(id) + "32"
    : "background:" + color(id) + ";color:white";
}
function readyCount(state) {
  return state.people.filter(p => p.ok).length + "/" + (state.people.length - 1);
}
function play() {
  const h = s.phase === "hide";
  if (h && oni) {
    main.className = "slot-screen";
    return `<oni-slot><time slot="time"></time><span slot="ready">${readyCount(s)}</span></oni-slot>`;
  }
  main.className = "play";
  if (h) return hideUI();
  const caught = new Set(s.caughtCells);
  return `<header><div class="row">${clock}<div class="capture-count">確保 <b>${s.caught}/${s.active}</b></div><span class="clubs ${s.clubs ? "owned" : ""}"><img src="${clubIcon}" alt="金棒">×${s.clubs ?? 0}</span></div>
${source()}</header>
 <div class="paper" style="--n:${s.c.width}"><h2>${esc(s.title)}</h2>${s.rows.map((r, i) => `<div class="line ${s.rows[i - 1]?.i !== r.i ? "start" : ""} ${r.head ? "head" : ""} ${s.edit?.i === r.i ? "mine" : s.locks?.includes(r.i) ? "locked" : ""}" data-row="${i}">${r.x.map((x, k) => `<span data-id="${r.ids[k]}" style="${highlight(i, k)}">${esc(x)}${caught.has(i + ":" + k) ? `<i class="caught-mark" role="img" aria-label="確保済み">${oniFace}</i>` : ""}</span>`).join("")}</div>`).join("")}</div>`;
}
const diff = (a) =>
  a.map(([x, t]) => `<span class="${t || ""}">${esc(x)}</span>`).join("");
function result() {
  const players = [...s.players].sort((a, b) => b.points - a.points);
  return `<h2>ゲーム結果</h2><section class="scores">
 <div class="score hunter-score">${oniFace}<div>${esc(s.oniName)}<small>見つけた人数　${s.caught}/${players.length}</small></div><strong>${s.oniPoints} pt</strong></div>
 ${players
   .map(
     (p) => `<div class="player-result" style="--team:${color(p.id)}">
 <div class="score"><i style="background:var(--team)"></i><div>${esc(p.name)}${p.caught ? '<span aria-label="捕獲">' + oniFace + "</span>" : ""}</div><strong>${p.points} pt</strong></div>
 ${p.diff ? `<div class="diff">${diff(p.diff.display || p.diff.out)}</div>` : ""}</div>`,
   )
   .join("")}</section>
 ${source()}
 ${s.host === s.me ? btn("reset", "次のゲームへ") : "ホストの操作を待っています"}${btn("leave", "退出", "plain")}`;
}
let editing = false,
  base,
  drag,
  scrollTimer;
function ready() {
  return s.people.find((p) => p.id === s.me).ok;
}
function context(e) {
  return parts(
    s.rows.filter((row) => row.i === e.i).flatMap((row) => row.x),
    e.at,
    s.c.range,
  );
}
function hideUI() {
  const e = s.edit,
    done = ready();
  const buttons = done
    ? "準備完了"
    : e
      ? btn("release", "解除", "secondary") + btn("ok", "OK")
      : btn("swap", `変身<small>あと${s.left}回</small>`, "swap", !s.left);
  let html =
    '<header><div class="row">' +
    clock +
    '<strong class="badge ' +
    (!editing && !done ? "grip" : "") +
    '">' +
    esc(s.word) +
    "</strong>" +
    buttons +
    "</div>" +
    source() +
    '</header><div class="paper hiding" style="--n:' +
    s.c.width +
    '"><h2>' +
    esc(s.title) +
    "</h2>";
  const groups = new Map();
  for (const row of s.rows) {
    if (!groups.has(row.i)) groups.set(row.i, { head: row.head, x: [] });
    groups.get(row.i).x.push(...row.x);
  }
  for (const [i, { x, head }] of groups) {
    const own = e?.i === i;
    const cls = own ? "own" : s.locks.includes(i) ? "locked" : "";
    html +=
      '<div data-p="' +
      i +
      '" class="para ' +
      cls +
      (head ? " head" : "") +
      '">';
    {
      const fieldChars = (text, start) =>
        [...text]
          .map(
            (x, k) =>
              '<span data-pos="' + (k + start) + '">' + esc(x) + "</span>",
          )
          .join("");
      if (own) {
        const c = context(e);
        html +=
          fieldChars(c.prefix, 0) +
          marked(edge(c.l, e.l, e.dl ?? 0, true).ops, [...c.prefix].length) +
          '<b class="token ' +
          (done ? "" : "grip") +
          '">' +
          esc(s.word) +
          "</b>" +
          marked(edge(c.r, e.r, e.dr ?? 0, false).ops, e.at) +
          fieldChars(c.suffix, e.at + [...c.r].length);
      } else html += fieldChars(x, 0);
    }
    html += "</div>";
  }
  return html + "</div>";
}
function marked(ops, k) {
  return ops
    .map(([x, t]) => {
      if (t === "del") {
        return `<span class="del" data-pos="${k++}">${esc(x)}</span>`;
      }
      return (
        '<span class="' +
        t +
        '" data-pos="' +
        (t ? k : k++) +
        '">' +
        esc(x) +
        "</span>"
      );
    })
    .join("");
}
function field(id) {
  const label = id === "l" ? "ワードの前" : "ワードの後";
  return `<span class="insert-field"><span id="${id}" role="textbox" aria-label="${label}" contenteditable="plaintext-only" spellcheck="false"></span><button type="button" class="insert-plus" data-field="${id}" aria-label="${label}に追加">＋</button></span>`;
}
// Keep the indicator outside both editable spans so it never enters the draft.
function drawEditCaret() {
  const box = $(".writing");
  if (!box) return;
  let mark = box.querySelector(".edit-caret");
  if (mark) mark.hidden = true;
  const el = document.activeElement;
  const sel = getSelection();
  if (
    !el.matches(".writing [role=textbox]") ||
    !sel.rangeCount ||
    !sel.isCollapsed ||
    !el.contains(sel.focusNode)
  )
    return;
  const range = sel.getRangeAt(0).cloneRange();
  let rect = range.getBoundingClientRect();
  let x = rect.left;
  if (!rect.height) {
    // Empty field or boundary between styled runs.
    const n = sel.focusNode,
      i = sel.focusOffset;
    if (n.nodeType === Node.ELEMENT_NODE && n.childNodes.length) {
      range.selectNode(n.childNodes[i] || n.lastChild);
      const parts = range.getClientRects();
      rect = n.childNodes[i] ? parts[0] : parts[parts.length - 1];
      if (!rect) return;
      x = n.childNodes[i] ? rect.left : rect.right;
    } else {
      rect = el.getClientRects()[0];
      if (!rect) return;
      x = rect.left + 2;
    }
  }
  if (!mark) {
    mark = document.createElement("span");
    mark.className = "edit-caret";
    mark.setAttribute("aria-hidden", "true");
    box.append(mark);
  }
  const bounds = box.getBoundingClientRect();
  mark.style.left = x - bounds.left - box.clientLeft + "px";
  mark.style.top =
    rect.top +
    rect.height / 2 -
    bounds.top -
    box.clientTop +
    box.scrollTop +
    "px";
  mark.hidden = false;
}
for (const event of [
  "selectionchange",
  "focusin",
  "focusout",
  "input",
  "compositionend",
])
  document.addEventListener(event, () => {
    if (editing) requestAnimationFrame(drawEditCaret);
  });
window.addEventListener("resize", drawEditCaret);
function sides() {
  const c = context(draft);
  return {
    l: edge(c.l, draft.l, draft.dl, true),
    r: edge(c.r, draft.r, draft.dr, false),
  };
}
function update() {
  const c = context(draft);
  const extra = (id) => $("#" + id).textContent;
  for (const id of ["l", "r"])
    $("#" + id).parentElement.classList.toggle("empty", !extra(id));
  const add = [...extra("l"), ...extra("r")].length,
    remove = draft.dl + draft.dr;
  draft.l = [...c.l].slice(0, [...c.l].length - draft.dl).join("") + extra("l");
  draft.r = extra("r") + [...c.r].slice(draft.dr).join("");
  const text = c.prefix + draft.l + s.word + draft.r + c.suffix;
  const repeat = text.indexOf(s.word) !== text.lastIndexOf(s.word);
  const invalid =
    repeat ||
    add > s.c.add ||
    remove > s.c.remove ||
    /[\p{C}\p{M}\u2028\u2029]/u.test(draft.l + draft.r);
  if (!invalid) lastValid = { ...draft };
  $("#count").textContent =
    `追加可能：${Math.max(0, s.c.add - add)}文字` +
    (repeat
      ? "　ワードは1回だけ"
      : add > s.c.add
        ? `　${add - s.c.add}文字超過`
        : invalid
          ? "　入力を確認"
          : "");
  $("#count").classList.toggle("warn", invalid);
  $("[data-a=save]").disabled = invalid;
  for (const [id, side] of Object.entries(sides())) {
    const del = side.removed
      .map((x) => `<i data-del="${esc(x)}"></i>`)
      .join("");
    const chars = [...side.keep];
    const left = id === "l";
    let keep = esc(side.keep);
    if (chars.length && remove < s.c.remove) {
      const ch = left ? chars.pop() : chars.shift();
      const target = `<span class="cut-target">${esc(ch)}<button data-a="trim-${id}" aria-label="${left ? "前" : "後"}の「${esc(ch)}」を削除">削除</button></span>`;
      keep = left ? esc(chars.join("")) + target : target + esc(chars.join(""));
    }
    $("#edge-" + id).innerHTML = left ? keep + del : del + keep;
  }
  requestAnimationFrame(drawEditCaret);
}
function trim(id, by) {
  const count = draft["d" + id] + by;
  if (
    count < 0 ||
    count > [...context(draft)[id]].length ||
    draft.dl + draft.dr + by > s.c.remove
  )
    return;
  draft["d" + id] = count;
  update();
}
document.onbeforeinput = (e) => {
  if (!editing || !e.target.matches("[role=textbox]") || e.isComposing) return;
  if (["insertParagraph", "insertLineBreak"].includes(e.inputType))
    e.preventDefault();
  const left = e.target.id === "l";
  if (e.inputType !== (left ? "deleteContentBackward" : "deleteContentForward"))
    return;
  const sel = getSelection();
  if (!sel.isCollapsed || !sel.rangeCount) return;
  const range = sel.getRangeAt(0).cloneRange();
  if (left) range.setStart(e.target, 0);
  else range.setEnd(e.target, e.target.childNodes.length);
  if (!range.toString()) {
    e.preventDefault();
    trim(e.target.id, 1);
  }
};
document.oninput = (e) => {
  if (editing && e.target.matches(".writing [role=textbox]")) {
    // Let the IME grow beyond the empty plus button without rewriting its text.
    if (e.isComposing) e.target.parentElement.classList.remove("empty");
    else update();
  }
  const input = e.target,
    k = input.dataset.k;
  if (!k) return;
  if (k === "practice") return act("practice", input.checked);
  if (input.type === "checkbox") {
    form[k] = input.checked;
    return;
  }
  form[k] = choices[k]?.[input.value] ?? +input.value;
  if (choices[k]) {
    const label = valueLabel(k, form[k]);
    input.previousElementSibling.textContent = label;
    input.setAttribute("aria-valuetext", label);
  }
};
document.addEventListener("compositionend", (e) => {
  // Chromium can send the last input with isComposing still true.
  if (editing && e.target.matches(".writing [role=textbox]")) update();
});
function bubble(t, a, label) {
  $(".bubble")?.remove();
  if (!t) return;
  const r = t.getBoundingClientRect();
  const b = document.createElement("button");
  b.className = "bubble";
  b.dataset.a = a;
  b.textContent = label;
  main.append(b);
  const above =
    r.top - $("header").getBoundingClientRect().bottom > 62 &&
    r.top - $(".article-title").getBoundingClientRect().bottom > 62;
  b.classList.toggle("below", !above);
  b.style.left =
    Math.max(
      6,
      Math.min(
        innerWidth - b.offsetWidth - 6,
        r.left + r.width / 2 - b.offsetWidth / 2,
      ),
    ) + "px";
  b.style.top =
    scrollY + (above ? r.top - b.offsetHeight - 10 : r.bottom + 10) + "px";
  b.style.setProperty(
    "--arrow",
    Math.min(
      b.offsetWidth - 16,
      Math.max(16, r.left + r.width / 2 - b.getBoundingClientRect().left),
    ) + "px",
  );
}
function showWord() {
  if (!s.edit || ready() || editing) return;
  const t = $(".token");
  const rect = t.getBoundingClientRect();
  if (
    rect.top < $(".reader").getBoundingClientRect().top ||
    rect.bottom > $(".reader").getBoundingClientRect().bottom - 55
  )
    t.scrollIntoView({ block: "center" });
  bubble(t, "edit", "前後の文字を変える");
}
function editMode(on, cancel = false) {
  editing = on;
  if (on) {
    base = { ...s.edit };
    lastValid = base;
    draft = { dl: 0, dr: 0, ...base };
    const c = context(draft),
      edges = sides();
    dialog(`<div class="row"><b id="edit-title">前後の編集 <span id="remaining"></span></b>${btn("cancel", "取消", "secondary")}</div>
   <b id="count" aria-live="polite"></b>
   <div class="writing">${esc(c.prefix)}<span id="edge-l"></span>${field("l")}<b class="token">${esc(s.word)}</b>${field("r")}<span id="edge-r"></span>${esc(c.suffix)}</div>
   ${btn("clearEdit", "リセット", "secondary")}${btn("save", "完了")}`);
    const modal = $("dialog");
    modal.className = "edit-modal";
    tick();
    modal.setAttribute("aria-labelledby", "edit-title");
    modal.oncancel = (e) => {
      e.preventDefault();
      editMode(false, true);
    };
    for (const id of ["l", "r"]) $("#" + id).textContent = edges[id].extra;
    update();
    $(".writing .token").scrollIntoView({ block: "center" });
    drawEditCaret();
    return;
  }
  close();
  s.edit = { ...(cancel ? base : draft) };
  if (!cancel) act("edit", s.edit);
  const top = $(".reader").scrollTop;
  main.innerHTML = hideUI();
  mountArticle(top);
  showWord();
}
function position(t, x) {
  const para = t?.closest(".para:not(.locked,.head)");
  if (!para) return;
  if (!t.matches("[data-pos]")) {
    if (t !== para) return;
    t = para.querySelector("[data-pos]:last-child");
    if (!t) return;
  }
  const rect = t.getBoundingClientRect(),
    after = x > rect.left + rect.width / 2;
  return {
    i: +para.dataset.p,
    at: +t.dataset.pos + Number(after && !t.classList.contains("add")),
    x: after ? rect.right : rect.left,
    y: rect.top,
    h: rect.height,
  };
}
function confirmLoss(action, proceed) {
  if (!s.edit) return false;
  const c = context(s.edit);
  if (!s.edit.dl && !s.edit.dr && c.l === s.edit.l && c.r === s.edit.r)
    return false;
  dialog(
    `<h2 id="loss-title">ワードを${action}しますか？</h2><p>今の段落で追加・削除した文字は元に戻ります。</p><div class="decision">${btn("close", "やめる", "secondary")}${btn("proceed", action + "する")}</div>`,
  );
  const modal = $("dialog");
  modal.setAttribute("aria-labelledby", "loss-title");
  modal.oncancel = close;
  modal.querySelector("[data-a=proceed]").onclick = (e) => {
    e.stopPropagation();
    close();
    proceed();
  };
  return true;
}
function place(pos) {
  if (pending || !pos || (s.edit && s.edit.i === pos.i && s.edit.at === pos.at)) return;
  if (confirmLoss("移動", () => act("lock", { i: pos.i, at: pos.at }))) return;
  act("lock", { i: pos.i, at: pos.at });
}
function move() {
  const { x } = drag;
  const y = drag.y - drag.lift;
  const pos = position(document.elementFromPoint(x, y), x);
  drag.pos = pos;
  const caret = $(".drop");
  caret.hidden = !pos;
  if (pos)
    Object.assign(caret.style, {
      left: pos.x + "px",
      top: pos.y + "px",
      height: pos.h + "px",
    });
  const ghost = $(".ghost");
  const half = ghost.offsetWidth / 2 + 5;
  Object.assign(ghost.style, {
    left: Math.min(innerWidth - half, Math.max(half, pos?.x ?? x)) + "px",
    top: Math.max(2, (pos?.y ?? y) - ghost.offsetHeight - 10) + "px",
  });
}
document.onpointerdown = (e) => {
  if (!e.target.closest(".grip") || drag) return;
  e.preventDefault();
  drag = {
    id: e.pointerId,
    x: e.clientX,
    y: e.clientY,
    originX: e.clientX,
    originY: e.clientY,
    lift: e.pointerType === "touch" ? 46 : 0,
    active: false,
  };
  e.target.setPointerCapture(e.pointerId);
};
function beginDrag() {
  main.insertAdjacentHTML(
    "beforeend",
    '<div class="drop" hidden></div><div class="ghost token">' +
      esc(s.word) +
      "</div>",
  );
  move();
  scrollTimer = setInterval(() => {
    const panel = $(".reader"),
      bounds = panel.getBoundingClientRect();
    const y = drag.y - drag.lift;
    if (
      y > bounds.bottom - 28 ||
      y < bounds.top + 20 ||
      drag.y > innerHeight - 16
    ) {
      panel.scrollBy(
        0,
        y > bounds.bottom - 28 || drag.y > innerHeight - 16 ? 12 : -12,
      );
      move();
    }
  }, 24);
}
document.onpointermove = (e) => {
  if (drag?.id !== e.pointerId) return;
  drag.x = e.clientX;
  drag.y = e.clientY;
  if (!drag.active) {
    if (Math.hypot(drag.x - drag.originX, drag.y - drag.originY) < 5) return;
    drag.active = true;
    beginDrag();
  } else move();
};
function stopDrag() {
  clearInterval(scrollTimer);
  drag = null;
  $(".drop")?.remove();
  $(".ghost")?.remove();
}
document.onpointercancel = stopDrag;
document.onpointerup = (e) => {
  if (drag?.id !== e.pointerId) return;
  const pos = drag.pos;
  stopDrag();
  place(pos);
};
function mountArticle(oldTop = 0) {
  const paper = $(".paper");
  if (!paper) return;
  paper.classList.toggle("watching", s.phase === "seek" && !oni);
  const title = paper.querySelector("h2");
  const panel = document.createElement("div");
  panel.className = "reader";
  panel.tabIndex = 0;
  panel.setAttribute("aria-label", "記事本文");
  paper.before(title, panel);
  title.className = "article-title";
  if (s.solo)
    title.insertAdjacentHTML(
      "beforeend",
      btn(
        "endTest",
        s.phase === "seek" ? "テスト終了" : "ロビーに戻る",
        "secondary",
      ),
    );
  panel.append(paper);
  fitArticle();
  panel.scrollTop = oldTop;
  panel.onscroll = () => {
    if (Date.now() - last > 90) report();
    clearTimeout(tail);
    tail = setTimeout(report, 100);
    alignBubble();
  };
}
function alignBubble() {
  const b = $(".bubble");
  if (!b) return;
  const t = oni ? $(".selected") : $(".token");
  if (!t) return b.remove();
  const r = t.getBoundingClientRect(),
    bounds = $(".reader").getBoundingClientRect();
  if (r.bottom <= bounds.top || r.top >= bounds.bottom) b.hidden = true;
  else bubble(t, oni ? "guess" : "edit", oni ? "指摘" : "前後の文字を変える");
}
function fitArticle() {
  const panel = $(".reader");
  if (!panel) return;
  const lines = s.c.lines || 15;
  const row = Math.round(
    panel.scrollTop / (parseInt(panel.style.getPropertyValue("--lh")) || 1),
  );
  const free = innerHeight - panel.getBoundingClientRect().top - 10;
  const lh = Math.max(
    14,
    Math.min(
      42,
      Math.floor(free / lines),
      Math.floor(((main.clientWidth - 24) / s.c.width) * 2.35),
    ),
  );
  panel.style.setProperty("--lh", lh + "px");
  panel.style.height = lh * lines + "px";
  panel.style.width =
    Math.min(main.clientWidth, Math.floor((lh / 1.55) * s.c.width) + 24) + "px";
  panel.scrollTop = row * lh;
}

function paint() {
  document
    .querySelectorAll(".selected")
    .forEach((x) => x.classList.remove("selected"));
  if (sel != null)
    document
      .querySelectorAll('[data-id="' + sel + '"]')
      .forEach((x) => x.classList.add("selected"));
  if ($("[data-a=guess]")) $("[data-a=guess]").disabled = sel == null;
  drawView();
}
function drawView() {
  const paper = $(".paper");
  if (!paper || oni || s?.phase !== "seek") return;
  let frame = $(".view-frame");
  const first = s.view && paper.querySelector('[data-row="' + s.view[0] + '"]');
  const last = s.view && paper.querySelector('[data-row="' + s.view[1] + '"]');
  if (!first || !last) {
    frame?.remove();
    return;
  }
  if (!frame) {
    frame = document.createElement("div");
    frame.className = "view-frame";
    frame.innerHTML = oniFace;
    frame.setAttribute("aria-hidden", "true");
    paper.append(frame);
  }
  const start = first.getBoundingClientRect().top;
  frame.style.top = start - paper.getBoundingClientRect().top + "px";
  frame.style.height = last.getBoundingClientRect().bottom - start + "px";
}
socket.on("view", (v) => {
  s.view = v.view;
  sel = v.sel;
  paint();
});
const pendingCalls = [];
let playingCall = false;
function playCall() {
  if (playingCall || !pendingCalls.length) return;
  const { target, hit, penalty, shield } = pendingCalls.shift();
  playingCall = true;
  const node = document.createElement("div");
  node.className = "impact";
  node.setAttribute("role", "status");
  const detail = hit
    ? hit.id === s.me
      ? "あなたが捕まった！"
      : hit.name + " を捕獲！"
    : shield ? "ペナルティ回避！" : penalty
      ? "−" + penalty + "秒"
      : "時間減少なし";
  node.innerHTML = `<div class="callout">${oniFace}<span>鬼の指摘！</span><strong>「${esc(target)}」</strong></div>`;
  document.body.append(node);
  setTimeout(() => {
    node.classList.add(hit ? "hit" : "miss");
    node.insertAdjacentHTML(
      "beforeend",
      `<div class="rays"></div><div class="ring"></div><div class="reaction">${hit ? happyOni : sadOni}</div><div class="verdict"><strong>${hit ? "確保成功！" : "確保失敗！"}</strong><b>${shield ? `<span class="shatter" aria-hidden="true"><img src="${clubIcon}"><img src="${clubIcon}"></span>` : ""}${esc(detail)}</b></div>`,
    );
    for (let i = 0; i < 18; i++) {
      const chip = document.createElement("i");
      chip.style.setProperty("--angle", i * 20 + "deg");
      chip.style.setProperty("--radius", 31 + 9 * (i % 3) + "vmin");
      node.append(chip);
    }
  }, 1000);
  setTimeout(() => {
    node.remove();
    playingCall = false;
    playCall();
  }, 2400);
}
socket.on("calls", (calls) => {
  pendingCalls.push(...calls);
  playCall();
});

let lastGain = 0;
let arrowStart = -Infinity;
function pointToWord() {
  const badge = $(".badge"),
    elapsed = performance.now() - arrowStart;
  if (!badge || elapsed >= 2300) return;
  badge.style.setProperty("--arrow-delay", -elapsed + "ms");
  badge.classList.add("point-word");
}
function revealRole() {
  const reveal = document.createElement("button");
  reveal.type = "button";
  reveal.className = "reveal " + (oni ? "hunter" : "branch");
  reveal.style.setProperty("--chars", "1");
  reveal.innerHTML =
    (oni
      ? '<span class="role-tag">見つける側</span><span>あなたは</span><b>鬼</b><span>です</span>'
      : '<span class="role-tag">ナナフシ</span><b>文章に隠れろ！</b>') +
    "<small>タップでスキップ</small>";
  const dismiss = () => {
    if (!reveal.isConnected) return;
    reveal.remove();
    if (!oni && s?.phase === "hide") {
      arrowStart = performance.now();
      pointToWord();
    }
  };
  reveal.onclick = dismiss;
  document.body.append(reveal);
  reveal.focus({ preventScroll: true });
  setTimeout(dismiss, 2500);
}
socket.on("gains", (events) => {
  if (oni || s?.phase !== "seek") return;
  for (const { at, value } of events) {
    if (at <= lastGain) continue;
    lastGain = at;
    if (document.hidden || !value) continue;
    const points = document.createElement("div");
    points.className = "gain";
    points.textContent = "+" + value + "pt";
    const count = document.querySelectorAll(".gain").length;
    points.style.marginTop = (count % 3) * 44 + "px";
    document.body.append(points);
    setTimeout(() => points.remove(), 930);
  }
});

function phaseShow(kind, duration = 2000) {
  const timeout = kind === "expired",
    perfect = kind === "perfect";
  const scene = document.createElement("div");
  scene.className = "phase-show " + kind;
  scene.setAttribute("role", "status");
  scene.innerHTML = `<div class="rays"></div><div class="ring"></div><div class="phase-title">${timeout ? '<span class="dial"></span>' : oniFace}<b>${perfect ? "全員確保！" : timeout ? "時間切れ！" : "捜索開始！"}</b></div>`;
  for (let i = 0; i < 24; i++) {
    const star = document.createElement("i");
    star.style.setProperty("--angle", i * 15 + "deg");
    star.style.setProperty("--radius", 31 + (i % 4) * 9 + "vmin");
    scene.append(star);
  }
  document.body.append(scene);
  setTimeout(() => scene.remove(), duration);
}
function tick() {
  if (s?.paused) return;
  if (!$("time")) {
    document.body.classList.remove("urgent");
    return;
  }

  if (s.phase === "hide" && s.end === null) {
    document.body.classList.remove("urgent");
    $("time").textContent = "∞";
    $("time").setAttribute("aria-label", "擬態時間 無制限");
    if ($("#remaining")) $("#remaining").textContent = "∞";
    return;
  }
  const intro = s.phase === "seek" && s.seekAt > Date.now() + offset;
  const t = intro
    ? s.c.seek
    : Math.max(0, Math.ceil((s.end - Date.now() - offset) / 1000));
  document.body.classList.toggle("urgent", !intro && t <= 10 && t > 0);
  $("time").textContent = [Math.floor(t / 60), t % 60]
    .map((x) => ("0" + x).slice(-2))
    .join(":");
  if ($("#remaining")) $("#remaining").textContent = $("time").textContent;
  $("time").classList.toggle("warn", t <= 10);
  if (!intro && t > 0 && t <= 10 && !warned) {
    warned = true;
    note("残り" + t + "秒！");
  }
}
setInterval(tick, 200);
socket.on("state", (next) => {
  joining = false;
  received(next);
  clearTimeout(hideTimer);
  main.inert = false;
  if (next.phase === "hide" && next.end != null && !next.paused) {
    hideTimer = setTimeout(() => {
      main.inert = true;
      if (!editing) return;
      // Read the DOM once more, including text still in IME composition.
      update();
      draft = lastValid;
      editMode(false);
    }, Math.max(0, next.end - next.time));
  }
  phaseChanged(next.phase);
  document.querySelector(".paused")?.remove();
  if (next.paused)
    document.body.insertAdjacentHTML(
      "beforeend",
      '<div class="paused">鬼の再接続を待っています</div>',
    );
  if (next.phase === "hide" && next.me === next.oni && $("oni-slot") && next.hideAt === s?.hideAt) {
    s = next;
    offset = s.time - Date.now();
    $('[slot="ready"]').textContent = readyCount(s);
    tick();
    return;
  }
  const previous = s;
  if (s?.phase === "lobby" && next.phase === "lobby" && patchVotes(next)) {
    s = next;
    markPending();
    return;
  }
  const changed = s?.phase !== next.phase,
    fresh =
      next.edit && (next.edit.i !== s?.edit?.i || next.edit.at !== s?.edit?.at);
  if (!changed && editing && next.edit) {
    s = next;
    return;
  }
  if (drag) stopDrag();
  editing = false;
  if (changed || !next.edit || next.people.find((p) => p.id === next.me).ok)
    close();
  if (changed) {
    warned = false;
    draft = null;
    form = {};
    scrollTo(0, 0);
  }
  if ($("details")) form.open = $("details").open;
  s = next;
  oni = s.me === s.oni;
  document.body.style.setProperty("--team", color(s.me));
  offset = s.time - Date.now();
  sel = s.sel;
  const oldTop = changed ? 0 : $(".reader")?.scrollTop || 0;
  main.className = "";
  main.innerHTML =
    s.phase === "lobby"
      ? lobby()
      : s.phase === "loading"
        ? "<section>記事を準備中…</section>"
        : s.phase === "result"
          ? result()
          : play();
  if ($("oni-slot")) {
    mountSlot($("oni-slot"), s,
      () => !s.paused && socket.connected && (s.end == null || Date.now()+offset < s.end),
      count => act("club", {round:s.hideAt, count}));
  }
  mountArticle(oldTop);
  if (!changed && s.phase === "hide" && !oni) {
    if (previous.word !== s.word) $(".badge")?.classList.add("transformed");
    pointToWord();
  }
  if (changed) {
    arrowStart = -Infinity;
    document.querySelector(".reveal")?.remove();
    document.querySelectorAll(".gain").forEach((el) => el.remove());
    lastGain = 0;
    $(".phase-show")?.remove();
    if (s.phase === "seek" && s.seekAt > s.time)
      phaseShow("chase", s.seekAt - s.time);
    if (
      s.phase === "result" &&
      (s.timedOut
        ? s.time - s.end < 6000
        : s.players.length > 0 &&
          s.caught === s.players.length &&
          previous?.phase === "seek")
    ) {
      const ending = s.timedOut ? "expired" : "perfect";
      const show = () => {
        if (s?.phase !== "result") return;
        if (playingCall || pendingCalls.length) setTimeout(show, 80);
        else phaseShow(ending);
      };
      queueMicrotask(show);
    }
    if (s.phase === "hide" && s.time - s.hideAt < 3500) revealRole();
    main.classList.add("pop");
    scrollTo(0, 0);
  }
  if ($(".qr")) {
    const img = $(".qr");
    QR.toDataURL(link(), { margin: 1, width: 320 }).then(
      (url) => (img.src = url),
    );
  }
  if (s.phase === "hide" && s.edit) {
    if (fresh) showWord();
    else if (!ready()) bubble($(".token"), "edit", "前後の文字を変える");
  }
  tick();
  paint();
  markPending();
  report();
});
let last = 0,
  tail;
function report() {
  if (!oni || s?.phase !== "seek" || !socket.connected) return;
  const panel = $(".reader"),
    count = s.c.lines || 15;
  const first = Math.round(
    panel.scrollTop / parseInt(panel.style.getPropertyValue("--lh")),
  );
  act(
    "view",
    document.hidden
      ? null
      : [first, Math.min(s.rows.length - 1, first + count - 1)],
  );
  last = Date.now();
}
setInterval(report, 700);
document.onvisibilitychange = report;
window.onscroll = () => {
  if (Date.now() - last > 90) report();
  clearTimeout(tail);
  tail = setTimeout(report, 100);
};
window.onresize = () => {
  fitArticle();
  drawView();
  report();
  alignBubble();
};
document.onclick = async (e) => {
  const t = e.target.closest("button, [data-id], [data-pos]");
  if (!t) return;
  // Focus synchronously in the completed tap, within Safari's user gesture.
  if (editing && t.matches(".insert-plus")) {
    const input = document.getElementById(t.dataset.field);
    input.focus();
    getSelection().collapse(input, 0);
    drawEditCaret();
    return;
  }
  const a = t.dataset.a;
  if (pending && main.contains(t)) return;
  if (!a) {
    if (s.phase === "seek" && oni) {
      sel = +t.dataset.id;
      act("select", sel);
      paint();
      bubble(t, "guess", "指摘");
    } else if (s.phase === "hide" && !editing && !ready())
      place(position(t, e.clientX));
    return;
  }
  if (a === "equal" || a === "volunteer") {
    const volunteer = a === "volunteer";
    if (volunteer !== s.volunteer) act("oniMode", volunteer);
    return;
  }
  if (a === "help") {
    dialog(`
      <div class="guide-head">
        <h2 id="guide-title">遊び方</h2>
        <button class="plain" data-a="close" aria-label="閉じる" autofocus>×</button>
      </div>
      <article class="guide">
        <h3>むっちゃナナフシとは<span class="edit-label" aria-hidden="true">[<span class="term">編集</span>]</span></h3>
        <p>このゲームは、<span class="term">Wikipedia</span>の文章の中で遊ぶかくれんぼ！ <b class="term">ナナフシ</b>はこっそり自分のワードを紛れ込ませて、<b class="term">鬼</b>はそれを見つけよう。</p>
        <p>たとえば「夏の夜空に大きな<b class="term">たこ焼き</b>が咲いた」。さて、どの言葉が怪しい？</p>
        <h3>ルームの作成<span class="edit-label" aria-hidden="true">[<span class="term">編集</span>]</span></h3>
        <p>名前を入れて「<b class="term">ルームをつくる</b>」を押そう。友だちには<span class="term">QRコード</span>を読み取ってもらうか、「共有する」から<span class="term">招待リンク</span>を送ってね。</p>
        <p>ホストは「<span class="term">ゲーム設定</span>」で制限時間や編集できる文字数、鬼の選び方を変えられるよ。</p>
        <p>「<b class="term">こどもモード</b>」では、どうわの中に、どうぶつや食べものなどのことばをかくすよ。練習モードといっしょにもあそべるよ。</p>
        <ul>
          <li><b class="term">均等</b>　まだ鬼をしていない人から抽選。全員が1回ずつ担当したら、もう一周！</li>
          <li><b class="term">立候補</b>　鬼になりたい人は自分の名前の横の鬼をタップ。希望者の中から1人を抽選するよ。希望者がいなければ全員が候補だよ。</li>
        </ul>
        <h3>ナナフシプレイヤーの操作<span class="edit-label" aria-hidden="true">[<span class="term">編集</span>]</span></h3>
        <p>画面上のワードを文章になじませて、最後まで鬼の目をごまかそう！</p>
        <ol>
          <li>ワードを変えたいときは、置く前に「<span class="term">変身</span>」を押そう。</li>
          <li>文章をタップしてワードを置こう。別の場所をタップするか、ドラッグすると移動できるよ。</li>
          <li>「<span class="term">前後の文字を変える</span>」を押して、「＋」で文字を追加。「<span class="term">削除</span>」でワードのすぐ隣から1文字ずつ消せるよ。</li>
          <li>編集できたら「<b class="term">完了</b>」を押して、最後に<b class="term">「OK」で擬態確定！</b></li>
        </ol>
        <p><span class="term">時間切れ</span>になると、置いたワードとルール内の編集が自動で確定。置いていないと0点だから、まずは場所を決めよう。</p>
        <h3>鬼プレイヤーの操作<span class="edit-label" aria-hidden="true">[<span class="term">編集</span>]</span></h3>
        <p>みんなが隠れている間は「<b class="term">鬼スロット</b>」で運試し！ <span class="term">SPIN</span>で絵柄をそろえて、ゲージが満タンになると<b class="term">金棒</b>を1本ゲット。最大3本まで持てるよ。</p>
        <p>捜索が始まったら文章を読んで、違和感のある単語をタップ。「<b class="term">指摘</b>」を押して、ナナフシを確保しよう！</p>
        <p>外すと残り時間が減るよ。<b class="term">金棒</b>があれば自動で1本使って、1回分の<b class="term">ペナルティを回避</b>できる！</p>
        <h3>得点<span class="edit-label" aria-hidden="true">[<span class="term">編集</span>]</span></h3>
        <p><b class="term">ナナフシ</b>　自分のワードが<span class="term">鬼の視界</span>に入っている間は、<span class="term">1秒ごとに1点</span>。逃げ切るとさらに<span class="term">100点</span>！ この2つの点数は<span class="term">ゲーム設定</span>で変更できるよ。</p>
        <p><b class="term">鬼</b>　隠れたナナフシのうち、確保した割合に応じて最大<span class="term">100点</span>。<span class="term">全員確保</span>でさらに50点、合計<b class="term">150点</b>！</p>
      </article>
      ${btn("close", "わかった")}`);
    $("dialog").className = "help-modal";
    $("dialog").setAttribute("aria-labelledby", "guide-title");
    return;
  }
  if (a === "close") return close();
  if (a === "askScores")
    return dialog(
      `<h2>累計得点をリセットしますか？</h2><p>全員の得点を0に戻します。鬼の希望とゲーム設定はそのままです。</p><div class="decision">${btn("close", "やめる", "secondary")}${btn("clearScores", "リセット")}</div>`,
    );
  if (a === "clearScores") {
    close();
    return act(a);
  }
  if (a === "release" && confirmLoss("解除", () => act("release"))) return;
  if (a === "back") {
    localStorage.name = $("#name").value;
    code = "";
    history.replaceState(null, "", location.pathname);
    return home(false);
  }
  if (["create", "join"].includes(a)) {
    if (joining) return;
    const name = $("#name").value.trim(),
      c = a === "join" ? code : undefined;
    if (!name) return note("名前を入力してください");
    if (a === "join" && !c) return note("招待リンクを開いてください");
    localStorage.name = name;
    return enterRoom({ code: c, name });
  }
  if (a === "share") {
    t.disabled = true;
    try {
      await shareRoom();
    } finally {
      if (!pending) t.disabled = false;
    }
    return;
  }
  async function shareRoom() {
    try {
      await navigator.share({ title: "むっちゃナナフシ", url: link() });
      return;
    } catch (err) {
      if (err.name === "AbortError") return;
    }
    try {
      await navigator.clipboard.writeText(link());
      note("招待リンクをコピーしました");
    } catch {
      dialog(
        '<label>招待リンク<input readonly value="' +
          esc(link()) +
          '"></label>' +
          btn("close", "閉じる", "plain"),
      );
      const input = $("dialog input");
      input.select();
      if (document.execCommand("copy")) {
        close();
        note("招待リンクをコピーしました");
      }
    }
    return;
  }
  if (a === "start") return act(a, { ...s.c, ...form });
  if (editing && /^trim-[lr]$/.test(a)) return trim(a.at(-1), 1);
  if (editing && a === "clearEdit") {
    draft.dl = draft.dr = 0;
    $("#l").textContent = $("#r").textContent = "";
    update();
    $(".writing .token").scrollIntoView({ block: "center" });
    return;
  }
  if (a === "edit") return editMode(true);
  if (a === "cancel" || a === "save") return editMode(false, a === "cancel");
  if (a === "ok") return act("ok", s.edit);
  act(a);
};
