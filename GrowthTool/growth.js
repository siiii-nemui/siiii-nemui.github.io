// 技能初期値リスト
const initialValues = {
  回避: 0,
  キック: 25,
  組み付き: 25,
  こぶし: 50,
  パンチ: 50,
  頭突き: 10,
  投擲: 25,
  マーシャルアーツ: 1,
  拳銃: 20,
  サブマシンガン: 15,
  ショットガン: 30,
  マシンガン: 15,
  ライフル: 25,
  応急手当: 30,
  鍵開け: 1,
  隠す: 15,
  隠れる: 10,
  聞き耳: 25,
  忍び歩き: 10,
  写真術: 10,
  精神分析: 1,
  追跡: 10,
  登攀: 40,
  図書館: 25,
  目星: 25,
  運転: 20,
  機械修理: 20,
  重機械操作: 1,
  乗馬: 5,
  水泳: 25,
  製作: 5,
  操縦: 1,
  跳躍: 25,
  電気修理: 10,
  ナビゲート: 10,
  変装: 1,
  言いくるめ: 5,
  信用: 15,
  説得: 15,
  値切り: 5,
  母国語: 0,
  医学: 5,
  オカルト: 5,
  化学: 1,
  クトゥルフ神話: 0,
  芸術: 5,
  経理: 10,
  考古学: 1,
  コンピューター: 1,
  心理学: 5,
  人類学: 1,
  生物学: 1,
  地質学: 1,
  電子工学: 1,
  天文学: 1,
  博物学: 1,
  物理学: 1,
  法律: 5,
  薬学: 1,
  歴史: 20,
};

let rawLogData = [];
let excludeTabs = [];
let userOrder = [];
let currentDisplayMode = "timeline";

function changeDisplayMode(mode) {
  currentDisplayMode = mode;
  document
    .getElementById("mode-timeline")
    .classList.toggle("active", mode === "timeline");
  document
    .getElementById("mode-category")
    .classList.toggle("active", mode === "category");
  applyFilters();
}

document
  .getElementById("log-file")
  .addEventListener("change", async function (e) {
    const file = e.target.files[0];
    if (!file) return;
    try {
      processLog(await readLogMessages(file));
    } catch (err) {
      console.error(err);
      alert("ログを読み込めませんでした。\n" + err.message);
    }
  });

// ファイルの種類（.html / .json / .zip）に応じて発言の一覧を取り出す
// 発言は { tab, name, body, text, canBeDice } の形にそろえる
async function readLogMessages(file) {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  // zipは先頭が「PK」で始まる
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
    const htmlTexts = await extractHtmlFromZip(buffer);
    return htmlTexts.flatMap(parseHtmlLog);
  }
  const content = new TextDecoder().decode(buffer);
  return /^\s*\{/.test(content) ? parseJsonLog(content) : parseHtmlLog(content);
}

// HTMLログ（旧形式：<p>の羅列 / 新形式：<article class="message">）
function parseHtmlLog(htmlContent) {
  const doc = new DOMParser().parseFromString(htmlContent, "text/html");
  const articles = doc.querySelectorAll("article.message");

  if (articles.length === 0) {
    return [...doc.querySelectorAll("p")]
      .map((p) => p.textContent.trim())
      .filter(Boolean)
      .map((text) => {
        const headerMatch = text.match(/^\[(.*?)\]\s*(.*?)\s*:\s*(.*)/s);
        if (!headerMatch) return { text, canBeDice: false };
        const [, tab, name, body] = headerMatch;
        return { tab, name, body, text, canBeDice: true };
      });
  }

  return [...articles].map((article) => {
    article.querySelectorAll("br").forEach((br) => br.replaceWith(" "));
    const getText = (selector) =>
      article.querySelector(selector)?.textContent.trim() ?? "";
    return createMessage(
      getText(".channel-name").replace(/^\[(.*)\]$/s, "$1"),
      article.classList.contains("system") ? "system" : getText(".speaker"),
      getText(".message-text"),
      getText(".roll-result"),
    );
  });
}

// JSONログ
function parseJsonLog(jsonContent) {
  const { messages } = JSON.parse(jsonContent);
  if (!Array.isArray(messages)) {
    throw new Error("ココフォリアのログではないJSONファイルです。");
  }
  return messages.map((msg) => {
    // 本文だけHTMLとして書き出されている（&lt; や <br> を含む）
    const doc = new DOMParser().parseFromString(msg.text ?? "", "text/html");
    doc.querySelectorAll("br").forEach((br) => br.replaceWith(" "));
    return createMessage(
      msg.channelName || msg.channel || "",
      (msg.name ?? "").trim(),
      doc.body.textContent.trim(),
      (msg.extend?.roll?.result ?? "").trim(),
    );
  });
}

// 新形式の発言を、旧形式と同じ「コマンド 結果」の並びにそろえる
function createMessage(tab, name, command, result) {
  const body = `${command} ${result}`.trim();
  return {
    tab,
    name,
    body,
    text: `[${tab}] ${name} : ${body}`,
    canBeDice: result !== "",
  };
}

// zipからHTMLログを取り出す
// 全タブ入りの[すべて]があればそれだけを、なければ各タブのHTMLをすべて返す
async function extractHtmlFromZip(buffer) {
  const view = new DataView(buffer);
  // 末尾にある終端レコードを探し、そこからファイル一覧をたどる
  let end = buffer.byteLength - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error("zipファイルが壊れている可能性があります。");

  const entries = [];
  let pos = view.getUint32(end + 16, true);
  for (let i = view.getUint16(end + 10, true); i > 0; i--) {
    const nameLength = view.getUint16(pos + 28, true);
    entries.push({
      name: new TextDecoder().decode(new Uint8Array(buffer, pos + 46, nameLength)),
      method: view.getUint16(pos + 10, true),
      size: view.getUint32(pos + 20, true),
      offset: view.getUint32(pos + 42, true),
    });
    pos +=
      46 +
      nameLength +
      view.getUint16(pos + 30, true) +
      view.getUint16(pos + 32, true);
  }

  const htmlEntries = entries.filter((entry) => /\.html$/i.test(entry.name));
  if (htmlEntries.length === 0) {
    throw new Error("zipの中にHTMLログが見つかりませんでした。");
  }
  const allTabs = htmlEntries.find((entry) =>
    /\[(?:すべて|all)\]\.html$/i.test(entry.name),
  );

  return Promise.all(
    (allTabs ? [allTabs] : htmlEntries).map(({ method, size, offset }) => {
      const start =
        offset +
        30 +
        view.getUint16(offset + 26, true) +
        view.getUint16(offset + 28, true);
      const data = new Blob([new Uint8Array(buffer, start, size)]);
      if (method === 0) return data.text();
      if (method !== 8) throw new Error("対応していない圧縮方式のzipです。");
      return new Response(
        data.stream().pipeThrough(new DecompressionStream("deflate-raw")),
      ).text();
    }),
  );
}

// ログ解析（カッコ付きCCBや複数回ロールに対応）
function processLog(messages) {
  rawLogData = [];
  userOrder = []; // 人物一覧（並び順・表示設定）をリセット
  document.getElementById("user-list").innerHTML = ""; // 画面上の人物リスト表示もクリア

  messages.forEach((msg, index) => {
    const { tab, name, body, text } = msg;
    if (!msg.canBeDice) {
      rawLogData.push({
        isDice: false,
        fullText: text,
        lineIndex: index,
      });
      return;
    }

    // 複数回ロール（x3 / X3 / rep3 / repeat3 CCB<=50 【目星】 など）
    // 出力は「コマンド #1 (1D100<=50) ＞ 23 ＞ 成功 #2 ...」の形式
    if (/^(?:x|rep|repeat)\d+\s/i.test(body.trim())) {
      const segments = body.trim().split(/#\d+/);
      const title = segments.shift().trim();
      const subResults = segments.map(parseRepeatSegment).filter(Boolean);
      if (subResults.length > 0) {
        rawLogData.push({
          isDice: true,
          tab,
          name,
          title,
          subResults,
          isMulti: true,
          fullText: text,
          lineIndex: index,
        });
      } else {
        // 1D100判定以外（x2 2d6 など）はダイスとして扱わない
        rawLogData.push({
          isDice: false,
          fullText: text,
          lineIndex: index,
        });
      }
    } else {
      // 組み合わせロール（CBR/CBRB(自分の値,相手の値)）：出目1つを2つの目標値と比較する形式
      const cbrMatch = body.match(
        /(CBRB?\(\s*(\d+)\s*,\s*(\d+)\s*\)[^＞]*＞\s*(\d+)\s*\[\s*([^,\]]+?)\s*,\s*([^,\]]+?)\s*\]\s*＞\s*([^\s]+))/i,
      );
      // 通常ロール：CCB/RESB(抵抗ロール)の後のカッコ等を柔軟に拾うように修正
      const singleMatch =
        !cbrMatch &&
        body.match(
          /((?:CCB?|RESB?).*?<=?(\d+).*?＞\s*(\d+)\s*＞\s*([^\s]+))/i,
        );

      if (cbrMatch) {
        // 自分の値（1つ目の引数）側の結果を成長チェック判定に使用する
        const [__, detail, selfTarget, , value, selfStatus] = cbrMatch;
        rawLogData.push({
          isDice: true,
          tab,
          name,
          detail,
          target: parseInt(selfTarget),
          value: parseInt(value),
          status: selfStatus,
          isMulti: false,
          fullText: text,
          lineIndex: index,
        });
      } else if (singleMatch) {
        const [__, detail, commandTarget, value, status] = singleMatch;
        // CCB<=17*5 のような計算式に備え、結果側の (1D100<=85) の値を優先する
        const target =
          detail.match(/\(1D100<=(-?\d+)\)/i)?.[1] ?? commandTarget;
        rawLogData.push({
          isDice: true,
          tab,
          name,
          detail,
          target: parseInt(target),
          value: parseInt(value),
          status: status,
          isMulti: false,
          fullText: text,
          lineIndex: index,
        });
      } else {
        rawLogData.push({
          isDice: false,
          fullText: text,
          lineIndex: index,
        });
      }
    }
  });
  applyFilters();
}

// 複数回ロールの1回分（#n 以降のテキスト）を解析する
function parseRepeatSegment(segment) {
  // 組み合わせロール：(1D100<=50,60) ＞ 23[成功,成功] ＞ 成功
  const cbr = segment.match(
    /\(1D100<=(\d+)\s*,\s*(\d+)\)\s*＞\s*(\d+)\s*\[\s*([^,\]]+?)\s*,\s*([^,\]]+?)\s*\]\s*＞\s*([^\s#]+)/i,
  );
  if (cbr) {
    const [detail, selfTarget, , value, selfStatus] = cbr;
    return {
      detail,
      value: parseInt(value),
      target: parseInt(selfTarget),
      status: selfStatus,
    };
  }
  // 通常ロール・抵抗ロール：(1D100<=50) ＞ 23 ＞ 成功
  const single = segment.match(
    /\(1D100<=(\d+)\)\s*＞\s*(\d+)\s*＞\s*([^\s#]+)/i,
  );
  if (single) {
    const [detail, target, value, status] = single;
    return {
      detail,
      value: parseInt(value),
      target: parseInt(target),
      status,
    };
  }
  return null;
}

function applyFilters() {
  const ui = {
    critical: document.getElementById("f-critical").checked,
    special: document.getElementById("f-special").checked,
    fumble: document.getElementById("f-fumble").checked,
    success: document.getElementById("f-success").checked,
    initial: document.getElementById("f-initial").checked,
    failure: document.getElementById("f-failure").checked,
    unique: document.getElementById("f-unique").checked,
    excludeStats: document.getElementById("f-exclude-stats").checked,
    valMin: document.getElementById("val-min").value,
    valEq: document.getElementById("val-eq").value,
    valMax: document.getElementById("val-max").value,
    afterStr: document.getElementById("after-string").value.trim(),
  };

  let filteredData = {};
  let foundTrigger = ui.afterStr === "";

  // 人物ごとの重複チェック用Set
  let userSkillHistory = {};

  rawLogData.forEach((log) => {
    if (!foundTrigger) {
      if (log.fullText.includes(ui.afterStr)) foundTrigger = true;
      if (!foundTrigger || !log.isDice) return;
    }
    if (!log.isDice) return;
    if (excludeTabs.includes(log.tab)) return;

    if (!userSkillHistory[log.name]) userSkillHistory[log.name] = new Set();

    let displayLog = JSON.parse(JSON.stringify(log));

    const checkEntry = (entry, skillDetail) => {
      const type = getFinalType(
        skillDetail,
        entry.target,
        entry.value,
        entry.status,
      );
      let isHidden = false;

      // 1. 能力値排除
      if (ui.excludeStats) {
        const isRegistered = Object.keys(initialValues).some((s) =>
          skillDetail.includes(s),
        );
        const hasBracket = /【.*?】/.test(log.fullText);
        const isStat =
          /SAN|ＳＡＮ|正気度|アイデア|知識|幸運|STR|CON|POW|DEX|APP|SIZ|INT|EDU/.test(
            log.fullText,
          ) || /\*\d+/.test(log.fullText);
        if (!isRegistered && (!hasBracket || isStat)) isHidden = true;
      }

      // 2. 出目・種類別フィルタ（重複判定より先に実行）
      if (!isHidden) {
        // 出目比較
        const val = parseInt(entry.value);
        if (ui.valMin !== "" && val < parseInt(ui.valMin)) isHidden = true;
        if (ui.valEq !== "" && val !== parseInt(ui.valEq)) isHidden = true;
        if (ui.valMax !== "" && val > parseInt(ui.valMax)) isHidden = true;

        // トグル状態
        if (type === "critical" && !ui.critical) isHidden = true;
        else if (type === "special" && !ui.special) isHidden = true;
        else if (type === "fumble" && !ui.fumble) isHidden = true;
        else if (type === "initial" && !ui.initial) isHidden = true;
        else if (type === "success" && !ui.success) isHidden = true;
        else if (type === "other" && !ui.failure) isHidden = true;
      }

      // 3. 技能名の抽出 (重複チェックなどに利用)
      let skillName = "";
      const bracketMatch = skillDetail.match(/【(.*?)】/);
      if (bracketMatch) {
        skillName = bracketMatch[1];
      } else {
        for (let s in initialValues) {
          if (skillDetail.includes(s)) {
            skillName = s;
            break;
          }
        }
        if (!skillName) {
          // リストにない場合（能力値ロールや独自技能など）、コマンド部分を除去して抽出
          const cleanName = skillDetail
            .replace(/\(1[Dd]100.*/, '')
            .replace(/^(?:x|rep|repeat)\d+\s+/i, '')
            .replace(/^(CBRB?|CCB?|RESB?)[^ ]*/i, '')
            .trim();
          skillName = cleanName || skillDetail;
        }
      }

      return { type, isHidden, skillName };
    };

    if (log.isMulti) {
      displayLog.subResults = log.subResults.map((sub) => {
        const res = checkEntry(sub, log.title);
        return { ...sub, type: res.type, isHidden: res.isHidden, skillName: res.skillName };
      });
    } else {
      const res = checkEntry(log, log.detail);
      displayLog.type = res.type;
      displayLog.isHidden = res.isHidden;
      displayLog.skillName = res.skillName;
    }

    if (!filteredData[log.name]) filteredData[log.name] = {};
    if (!filteredData[log.name][log.tab]) filteredData[log.name][log.tab] = [];
    filteredData[log.name][log.tab].push(displayLog);
  });

  // 4. 重複排除 (優先順位: 決定的成功 > 致命的失敗 > スペシャル > 初期値成功 > 成功 > その他)
  if (ui.unique) {
    const typePriority = { critical: 1, fumble: 2, special: 3, initial: 4, success: 5, other: 6 };
    Object.keys(filteredData).forEach((userName) => {
      let bestSkills = {};
      
      Object.values(filteredData[userName]).forEach((tabs) => {
        tabs.forEach((log) => {
          const processItem = (item) => {
            if (item.isHidden || !item.skillName) return;
            const prio = typePriority[item.type] || 99;
            if (!bestSkills[item.skillName] || prio < bestSkills[item.skillName].priority) {
              bestSkills[item.skillName] = { item: item, priority: prio };
            }
          };
          if (log.isMulti) log.subResults.forEach(processItem);
          else processItem(log);
        });
      });

      Object.values(filteredData[userName]).forEach((tabs) => {
        tabs.forEach((log) => {
          const checkItem = (item) => {
            if (item.isHidden || !item.skillName) return;
            if (bestSkills[item.skillName].item !== item) {
              item.isHidden = true;
            }
          };
          if (log.isMulti) log.subResults.forEach(checkItem);
          else checkItem(log);
        });
      });
    });
  }

  render(filteredData);
}

function getFinalType(detail, target, value, status) {
  // 目標値が100を超えていても、致命的失敗と出ていればそれに従う
  if (status.includes("致命的失敗")) return "fumble";

  // 1. まず「成功したかどうか」を大前提にする
  const isSuccess = value <= target;

  // 2. 成功している場合のみ、クリティカルやスペシャルの判定を行う
  if (isSuccess) {
    // 1-5 かつ 目標値以下ならクリティカル
    if (value <= 5 || status.includes("決定的成功")) return "critical";

    // スペシャル（目標値の1/5以下）
    if (status.includes("スペシャル")) return "special";

    // 初期値成功のチェック
    let isInitialVal = false;
    for (let skill in initialValues) {
      if (detail.includes(skill) && target === initialValues[skill]) {
        isInitialVal = true;
        break;
      }
    }
    return isInitialVal ? "initial" : "success";
  }

  // 3. 失敗している場合
  // 96-100 はファンブル
  if (value >= 96 || status.includes("致命的失敗")) return "fumble";

  // それ以外はただの失敗
  return "other";
}

function render(data) {
  const display = document.getElementById("display-area");
  const textarea = document.getElementById("output-text");
  display.innerHTML = "";
  let textOut = "";

  updateUserList(data);

  userOrder.forEach((user) => {
    if (!user.visible || !data[user.name]) return;

    const tabs = data[user.name];
    let cCount = 0,
      fCount = 0;

    // --- カウント処理：isHiddenに関係なく、タブ除外されていないすべてのダイスを集計 ---
    Object.values(tabs).forEach((logs) => {
      logs.forEach((log) => {
        if (log.isMulti) {
          log.subResults.forEach((sub) => {
            if (sub.type === "critical") cCount++;
            if (sub.type === "fumble") fCount++;
          });
        } else {
          if (log.type === "critical") cCount++;
          if (log.type === "fumble") fCount++;
        }
      });
    });

    let userHtml = `<div class="user-block"><span class="user-name">❚ ${user.name}  ${cCount}C ${fCount}F</span>`;
    textOut += `❚${user.name}  ${cCount}C${fCount}F\n`;

    // 画面表示用：isHidden が false のものだけを出す
    if (currentDisplayMode === "timeline") {
      for (let tab in tabs) {
        let tabHtml = "";
        tabs[tab].forEach((log) => {
          if (log.isMulti) {
            const visibleSubs = log.subResults.filter((s) => !s.isHidden);
            if (visibleSubs.length > 0) {
              tabHtml += `<div class="log-line">${log.title}</div>`;
              visibleSubs.forEach((sub) => {
                tabHtml += `<div class="log-line ${sub.type}" style="padding-left: 2em;">${sub.detail}</div>`;
              });
            }
          } else if (!log.isHidden) {
            tabHtml += `<div class="log-line ${log.type}">${log.detail}</div>`;
          }
        });
        if (tabHtml !== "") {
          userHtml += `<span class="tab-name">${tab}</span>` + tabHtml;
        }
      }
    } else {
      const categories = { 決定的成功: [], スペシャル: [], 致命的失敗: [], 初期値成功: [] };
      Object.values(tabs).forEach((logs) => {
        logs.forEach((log) => {
          if (log.isMulti) {
            log.subResults.forEach((sub) => {
              if (sub.isHidden) return;
              const label =
                sub.type === "critical"
                  ? "決定的成功"
                  : sub.type === "special"
                    ? "スペシャル"
                    : sub.type === "fumble"
                      ? "致命的失敗"
                      : sub.type === "initial"
                        ? "初期値成功"
                        : null;
              if (label)
                categories[label].push({
                  parentTitle: log.title,
                  detail: sub.detail,
                  type: sub.type,
                });
            });
          } else if (!log.isHidden) {
            const label =
              log.type === "critical"
                ? "決定的成功"
                : log.type === "special"
                  ? "スペシャル"
                  : log.type === "fumble"
                    ? "致命的失敗"
                    : log.type === "initial"
                      ? "初期値成功"
                      : null;
            if (label)
              categories[label].push({ detail: log.detail, type: log.type });
          }
        });
      });
      for (let cat in categories) {
        if (categories[cat].length > 0) {
          userHtml += `<div class="category-label">${cat}</div>`;
          let lastParent = "";
          categories[cat].forEach((item) => {
            if (item.parentTitle) {
              if (lastParent !== item.parentTitle) {
                userHtml += `<div class="log-line">${item.parentTitle}</div>`;
                lastParent = item.parentTitle;
              }
              userHtml += `<div class="log-line ${item.type}" style="padding-left: 2em;">${item.detail}</div>`;
            } else {
              userHtml += `<div class="log-line ${item.type}">${item.detail}</div>`;
              lastParent = "";
            }
          });
        }
      }
    }
    userHtml += `</div>`;
    display.innerHTML += userHtml;

    // コピー用テキスト作成（isHidden を無視しないように修正）
    const copyCats = { 決定的成功: [], スペシャル: [], 致命的失敗: [], 初期値成功: [] };
    Object.values(tabs).forEach((logs) => {
      logs.forEach((log) => {
        if (log.isMulti) {
          log.subResults.forEach((sub) => {
            if (sub.isHidden) return;
            const label =
              sub.type === "critical"
                ? "決定的成功"
                : sub.type === "special"
                  ? "スペシャル"
                  : sub.type === "fumble"
                    ? "致命的失敗"
                    : sub.type === "initial"
                      ? "初期値成功"
                      : null;
            if (label)
              copyCats[label].push({
                parentTitle: log.title,
                detail: sub.detail,
              });
          });
        } else if (!log.isHidden) {
          const label =
            log.type === "critical"
              ? "決定的成功"
              : log.type === "special"
                ? "スペシャル"
                : log.type === "fumble"
                  ? "致命的失敗"
                  : log.type === "initial"
                    ? "初期値成功"
                    : null;
          if (label)
            copyCats[label].push({ parentTitle: null, detail: log.detail });
        }
      });
    });
    for (let cat in copyCats) {
      if (copyCats[cat].length > 0) {
        textOut += `・${cat}\n`;
        let lastParent = "";
        copyCats[cat].forEach((item) => {
          if (item.parentTitle) {
            if (lastParent !== item.parentTitle) {
              textOut += `　${item.parentTitle}\n`;
              lastParent = item.parentTitle;
            }
            textOut += `　　${item.detail}\n`;
          } else {
            textOut += `　${item.detail}\n`;
            lastParent = "";
          }
        });
      }
    }
    textOut += `\n`;
  });
  textarea.value = textOut.trim();
}

function updateUserList(data) {
  const currentNames = Object.keys(data);
  currentNames.forEach((name) => {
    if (!userOrder.find((u) => u.name === name)) {
      userOrder.push({ name: name, visible: true });
    }
  });
  renderUserList();
}

function renderUserList() {
  const container = document.getElementById("user-list");
  container.innerHTML = "";
  userOrder.forEach((user, index) => {
    const div = document.createElement("div");
    div.className = `user-item ${user.visible ? "" : "hidden"}`;
    div.draggable = true;
    div.innerHTML = `<span>${user.name}</span> <small>${user.visible ? "表示" : "非表示"}</small>`;
    div.onclick = () => {
      user.visible = !user.visible;
      applyFilters();
    };
    div.ondragstart = (e) => e.dataTransfer.setData("text/plain", index);
    div.ondragover = (e) => e.preventDefault();
    div.ondrop = (e) => {
      e.preventDefault();
      const fromIndex = e.dataTransfer.getData("text/plain");
      const item = userOrder.splice(fromIndex, 1)[0];
      userOrder.splice(index, 0, item);
      applyFilters();
    };
    container.appendChild(div);
  });
}

function toggleFilterDetail() {
  const el = document.getElementById("filter-inputs");
  el.style.display = el.style.display === "none" ? "block" : "none";
}

function clearDiceFilter() {
  document.getElementById("val-min").value = "";
  document.getElementById("val-eq").value = "";
  document.getElementById("val-max").value = "";
  applyFilters();
}

// 除外タブ追加（Enter対応と再描画の修正）
function addExcludeTab() {
  const input = document.getElementById("exclude-tab-input");
  const tabName = input.value.trim();
  if (tabName && !excludeTabs.includes(tabName)) {
    excludeTabs.push(tabName);
    const list = document.getElementById("exclude-tabs-list");
    const span = document.createElement("span");
    span.style =
      "background:#e91e63; color:white; padding:2px 8px; margin:2px; border-radius:12px; cursor:pointer; display:inline-block; font-size:11px;";
    span.textContent = tabName + " ×";
    span.onclick = function () {
      excludeTabs = excludeTabs.filter((t) => t !== tabName);
      this.remove();
      applyFilters();
    };
    list.appendChild(span);
    input.value = "";
    applyFilters();
  }
}

// イベント登録
document.querySelectorAll(".toggle").forEach((el) => {
  el.addEventListener("change", applyFilters);
});
document.querySelector(".main-copy-btn").addEventListener("click", function () {
  const textarea = document.getElementById("output-text");
  textarea.select();
  document.execCommand("copy");
  alert("テキストをコピーしました！");
});
document.getElementById("after-string").addEventListener("input", applyFilters);
document
  .getElementById("exclude-tab-input")
  .addEventListener("keydown", function (e) {
    if (e.key === "Enter") {
      e.preventDefault();
      addExcludeTab();
    }
  });
document.getElementById("val-min").addEventListener("input", applyFilters);
document.getElementById("val-eq").addEventListener("input", applyFilters);
document.getElementById("val-max").addEventListener("input", applyFilters);
