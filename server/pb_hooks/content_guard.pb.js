/// <reference path="../pb_data/types.d.ts" />
/**
 * 源点少年工作台 · PocketBase 0.40.6 内容审定与版本守卫钩子
 *
 * 落实 docs/content-format.md §0.2 与 docs/plan.md §4 三项硬规则：
 * 1. 同一 content_id 重新导入且 semver version 升高时，status 自动回退至 "reviewed" 并清空 published_at；
 * 2. 导师/管理员审定变更 status 时，自动把操作人（非 superuser 的 users 记录）追加记入 reviewed_by，并更新 reviewed_at / published_at；
 * 3. 强校验 publish_gate_ok === true 才允许将 status 置为 "published"（无论普通导师、管理员还是超级用户）。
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
