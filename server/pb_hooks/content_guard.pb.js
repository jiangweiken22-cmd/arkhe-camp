/// <reference path="../pb_data/types.d.ts" />
/**
 * 源点少年工作台 · PocketBase 0.40.6 内容审定、版本守卫、D6/C.5 强约束与状态同步钩子
 *
 * 落实以下硬规则：
 * 1. content_items：同一 content_id 的 semver version 升高时，status 自动回退至 "reviewed" 并清空 published_at；
 * 2. content_items：导师/管理员审定变更 status 时，自动把操作人记入 reviewed_by，并更新 reviewed_at / published_at；
 * 3. content_items：强校验 publish_gate_ok === true 才允许将 status 置为 "published"；
 * 4. predictions（D6 §C.3 & §C.7）：预测一旦锁定（locked=true 或 locked_at 非空），通过 API 修改预测内容或解锁一律返回 HTTP 409；
 * 5. evidence（D6 §0.3 & C.5）：任何路径写入 practice_transcript 或 panel_simulation 一律拒绝（HTTP 400）；
 * 6. panel_runs（C.5 试卖沙盘锁）：创建写入 locked_at 后，UPDATE 企图修改锁定字段（offer_summary / ask_price / kid_predicted_try_rate / kid_predicted_pay_rate / personas_json / summary_json / locked_at）一律拦截返回 HTTP 409，仅允许更新实测校准字段；
 * 7. submissions -> stations（All-Hands Review P1）：submissions 新增或更新时自动同步对应 stations.status，且绝不倒退已通过（passed）的站。
 */

onRecordCreate((e) => {
  const status = e.record.getString("status");
  const gateOk = e.record.getBool("publish_gate_ok");
  if (status === "published" && !gateOk) {
    throw new BadRequestError("发布门槛未通过（publish_gate_ok=false），禁止置为 published");
  }
  if (status === "published" && !e.record.getString("published_at")) {
    e.record.set("published_at", new Date().toISOString());
  }
  e.next();
}, "content_items");

onRecordUpdate((e) => {
  const parseSemver = (v) => {
    const m = /^(\d+)\.(\d+)\.(\d+)/.exec(String(v || "").trim());
    if (!m) return null;
    return [parseInt(m[1], 10), parseInt(m[2], 10), parseInt(m[3], 10)];
  };
  const semverGt = (a, b) => {
    const pa = parseSemver(a);
    const pb = parseSemver(b);
    if (!pa || !pb) return false;
    for (let i = 0; i < 3; i++) {
      if (pa[i] !== pb[i]) return pa[i] > pb[i];
    }
    return false;
  };

  const orig = e.record.original();
  const oldVer = orig ? orig.getString("version") : "";
  const newVer = e.record.getString("version");

  // 规则 ①：同一 content_id 的 semver version 升高时，自动回退状态至 reviewed，需真人导师重审
  if (oldVer && newVer && semverGt(newVer, oldVer)) {
    e.record.set("status", "reviewed");
    e.record.set("published_at", "");
  }

  const nextStatus = e.record.getString("status");
  const gateOk = e.record.getBool("publish_gate_ok");

  // 规则 ③：publish_gate_ok 必须为 true 才允许置 published
  if (nextStatus === "published" && !gateOk) {
    throw new BadRequestError("发布门槛未通过（publish_gate_ok=false），禁止置为 published");
  }

  if (nextStatus === "published" && !e.record.getString("published_at")) {
    e.record.set("published_at", new Date().toISOString());
  }

  e.next();
}, "content_items");

onRecordUpdateRequest((e) => {
  const orig = e.record.original();
  const oldStatus = orig ? orig.getString("status") : "";
  const newStatus = e.record.getString("status");

  // 规则 ②：导师/管理员在审定页修改状态时，自动将操作人记入 reviewed_by
  if (e.auth && !e.auth.isSuperuser() && oldStatus !== newStatus) {
    const role = e.auth.getString("role");
    if (role === "mentor" || role === "admin") {
      const existing = e.record.getStringSlice("reviewed_by") || [];
      const actorId = e.auth.id;
      if (actorId && existing.indexOf(actorId) === -1) {
        existing.push(actorId);
        e.record.set("reviewed_by", existing);
      }
      const nowIso = new Date().toISOString();
      e.record.set("reviewed_at", nowIso);
      if (newStatus === "published") {
        e.record.set("published_at", nowIso);
      }
    }
  }

  // 同步拦截未过门槛发布
  if (newStatus === "published" && !e.record.getBool("publish_gate_ok")) {
    throw new BadRequestError("发布门槛未通过（publish_gate_ok=false），禁止置为 published");
  }

  e.next();
}, "content_items");

// D6 规则 ④：predictions 锁定后通过 API 修改必须返回 HTTP 409
onRecordUpdateRequest((e) => {
  const orig = e.record.original();
  const wasLocked = Boolean(orig && (orig.getBool("locked") || orig.getString("locked_at")));
  if (wasLocked) {
    const isSuper = Boolean(e.auth && e.auth.isSuperuser());
    if (!isSuper) {
      throw new ApiError(409, "预测已锁定，锁定后禁止修改（PREDICTION_LOCKED）", {
        code: "PREDICTION_LOCKED",
      });
    }
    // 即使超级用户回填 actual/score，也不得篡改已锁定的 items 或解锁
    const oldItems = JSON.stringify(orig.get("items"));
    const newItems = JSON.stringify(e.record.get("items"));
    if (oldItems !== newItems || !e.record.getBool("locked") || !e.record.getString("locked_at")) {
      throw new ApiError(409, "已锁定的预测项不可篡改或解锁（PREDICTION_LOCKED）", {
        code: "PREDICTION_LOCKED",
      });
    }
  } else if (e.record.getBool("locked") && !e.record.getString("locked_at")) {
    e.record.set("locked_at", new Date().toISOString());
  } else if (e.record.getString("locked_at") && !e.record.getBool("locked")) {
    e.record.set("locked", true);
  }
  e.next();
}, "predictions");

// D6 & C.5 规则 ⑤：evidence 强拦截 practice_transcript 与 panel_simulation（请求层 + 落库层双保险，固定返回 HTTP 400）
onRecordCreateRequest((e) => {
  const evType = e.record.getString("type");
  if (evType === "practice_transcript" || evType === "panel_simulation") {
    throw new BadRequestError(`FORBIDDEN_EVIDENCE: ${evType} 永远不能作为证据写入`);
  }
  e.next();
}, "evidence");

onRecordUpdateRequest((e) => {
  const evType = e.record.getString("type");
  if (evType === "practice_transcript" || evType === "panel_simulation") {
    throw new BadRequestError(`FORBIDDEN_EVIDENCE: ${evType} 永远不能作为证据写入`);
  }
  e.next();
}, "evidence");

onRecordCreate((e) => {
  const evType = e.record.getString("type");
  if (evType === "practice_transcript" || evType === "panel_simulation") {
    throw new BadRequestError(`FORBIDDEN_EVIDENCE: ${evType} 永远不能作为证据写入`);
  }
  e.next();
}, "evidence");

onRecordUpdate((e) => {
  const evType = e.record.getString("type");
  if (evType === "practice_transcript" || evType === "panel_simulation") {
    throw new BadRequestError(`FORBIDDEN_EVIDENCE: ${evType} 永远不能作为证据写入`);
  }
  e.next();
}, "evidence");

// C.5 规则 ⑥：panel_runs 防伪造现实破壁者徽章（create 时也拦截）
onRecordCreateRequest((e) => {
  const parseJsonObj = (rec, field) => {
    const rawStr = rec.getString(field);
    if (rawStr) {
      try {
        const parsed = JSON.parse(rawStr);
        if (parsed && typeof parsed === "object") return parsed;
      } catch (_err) {
        // ignore
      }
    }
    const val = rec.get(field);
    if (val && typeof val === "object") {
      try {
        const parsed = JSON.parse(JSON.stringify(val));
        if (parsed && typeof parsed === "object") return parsed;
      } catch (_err) {
        return val;
      }
    }
    return null;
  };
  const calObj = parseJsonObj(e.record, "calibration_json");
  if (calObj && calObj.reality_breaker_unlocked === true) {
    const tested = Number(e.record.getFloat("real_tested_count") || 0);
    if (tested < 3) {
      throw new BadRequestError("REALITY_BREAKER_INVALID: 至少实测 3 位真人（real_tested_count >= 3）才允许解锁现实破壁者");
    }
  }
  e.next();
}, "panel_runs");

// C.5 规则 ⑥：panel_runs 锁定后禁止篡改初始方案、价格、孩子预测与模拟结果（返回 HTTP 409），且防止前端直接 PATCH 伪造现实破壁者徽章
onRecordUpdateRequest((e) => {
  const canonicalize = (v) => {
    if (v === null || v === undefined) return null;
    if (Array.isArray(v)) {
      const arr = [];
      for (let i = 0; i < v.length; i++) {
        arr.push(canonicalize(v[i]));
      }
      return arr;
    }
    if (typeof v === "object") {
      const out = {};
      const keys = Object.keys(v).sort();
      for (let i = 0; i < keys.length; i++) {
        out[keys[i]] = canonicalize(v[keys[i]]);
      }
      return out;
    }
    return v;
  };

  const readJsonCanonical = (rec, field) => {
    const rawStr = rec.getString(field);
    if (rawStr) {
      try {
        return JSON.stringify(canonicalize(JSON.parse(rawStr)));
      } catch (_err) {
        return rawStr.trim();
      }
    }
    const val = rec.get(field);
    if (val === null || val === undefined || val === "") return "null";
    if (typeof val === "string") {
      try {
        return JSON.stringify(canonicalize(JSON.parse(val)));
      } catch (_err) {
        return val.trim();
      }
    }
    try {
      return JSON.stringify(canonicalize(JSON.parse(JSON.stringify(val))));
    } catch (_err) {
      return String(val);
    }
  };

  const numChanged = (a, b) => Math.abs(Number(a || 0) - Number(b || 0)) > 1e-9;

  const orig = e.record.original();
  const lockedAtOrig = orig ? orig.getString("locked_at") : "";
  if (lockedAtOrig) {
    const tampered = [];

    if (orig.getString("locked_at") !== e.record.getString("locked_at")) {
      tampered.push("locked_at");
    }
    if (orig.getString("offer_summary") !== e.record.getString("offer_summary")) {
      tampered.push("offer_summary");
    }
    if (numChanged(orig.getFloat("ask_price"), e.record.getFloat("ask_price"))) {
      tampered.push("ask_price");
    }
    if (numChanged(orig.getFloat("kid_predicted_try_rate"), e.record.getFloat("kid_predicted_try_rate"))) {
      tampered.push("kid_predicted_try_rate");
    }
    if (numChanged(orig.getFloat("kid_predicted_pay_rate"), e.record.getFloat("kid_predicted_pay_rate"))) {
      tampered.push("kid_predicted_pay_rate");
    }
    if (readJsonCanonical(orig, "personas_json") !== readJsonCanonical(e.record, "personas_json")) {
      tampered.push("personas_json");
    }
    if (readJsonCanonical(orig, "summary_json") !== readJsonCanonical(e.record, "summary_json")) {
      tampered.push("summary_json");
    }

    if (tampered.length > 0) {
      throw new ApiError(409, "试卖沙盘记录已锁定，禁止篡改初始方案、预测或模拟结果（PANEL_RUN_LOCKED）", {
        code: "PANEL_RUN_LOCKED",
        fields: tampered,
      });
    }
  }

  // 防前端直接 PATCH 伪造 reality_breaker_unlocked：解锁时 real_tested_count 必须 >= 3
  let nextCal = null;
  const calStr = e.record.getString("calibration_json");
  if (calStr) {
    try {
      const parsed = JSON.parse(calStr);
      if (parsed && typeof parsed === "object") nextCal = parsed;
    } catch (_err) {
      nextCal = null;
    }
  }
  if (!nextCal) {
    const calRaw = e.record.get("calibration_json");
    if (calRaw && typeof calRaw === "object") {
      try {
        nextCal = JSON.parse(JSON.stringify(calRaw));
      } catch (_err) {
        nextCal = calRaw;
      }
    }
  }
  if (nextCal && nextCal.reality_breaker_unlocked === true) {
    const tested = Number(e.record.getFloat("real_tested_count") || 0);
    if (tested < 3) {
      throw new BadRequestError("REALITY_BREAKER_INVALID: 至少实测 3 位真人（real_tested_count >= 3）才允许解锁现实破壁者");
    }
  }

  e.next();
}, "panel_runs");

// All-Hands Review P1 规则 ⑦：submissions 新增/更新后自动同步对应 stations.status（绝不回退 passed）
onRecordAfterCreateSuccess((e) => {
  const stationId = e.record.getString("station");
  const subStatus = e.record.getString("status");
  if (stationId) {
    try {
      const stRec = e.app.findRecordById("stations", stationId);
      if (stRec) {
        const curStatus = stRec.getString("status");
        if (curStatus !== "passed") {
          let nextStatus = curStatus;
          if (subStatus === "passed") {
            nextStatus = "passed";
          } else if (subStatus === "submitted") {
            nextStatus = "submitted";
          } else if (subStatus === "returned") {
            nextStatus = "returned";
          } else if (subStatus === "draft" && !curStatus) {
            nextStatus = "active";
          }
          if (nextStatus && nextStatus !== curStatus) {
            stRec.set("status", nextStatus);
            e.app.save(stRec);
          }
        }
      }
    } catch (_err) {
      // 对应 station 记录不存在时安全跳过
    }
  }
  e.next();
}, "submissions");

onRecordAfterUpdateSuccess((e) => {
  const stationId = e.record.getString("station");
  const subStatus = e.record.getString("status");
  if (stationId) {
    try {
      const stRec = e.app.findRecordById("stations", stationId);
      if (stRec) {
        const curStatus = stRec.getString("status");
        if (curStatus !== "passed") {
          let nextStatus = curStatus;
          if (subStatus === "passed") {
            nextStatus = "passed";
          } else if (subStatus === "submitted") {
            nextStatus = "submitted";
          } else if (subStatus === "returned") {
            nextStatus = "returned";
          } else if (subStatus === "draft" && !curStatus) {
            nextStatus = "active";
          }
          if (nextStatus && nextStatus !== curStatus) {
            stRec.set("status", nextStatus);
            e.app.save(stRec);
          }
        }
      }
    } catch (_err) {
      // 对应 station 记录不存在时安全跳过
    }
  }
  e.next();
}, "submissions");
