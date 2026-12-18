import type { Locale } from '@/i18n';

export type PiiKind = 'phone' | 'email' | 'id_card' | 'address' | 'name';

export interface PiiFinding {
  kind: PiiKind;
  match: string;
  labelZh: string;
  labelEn: string;
  replacementZh: string;
  replacementEn: string;
}

interface PiiRule {
  kind: PiiKind;
  regex: RegExp;
  labelZh: string;
  labelEn: string;
  replacementZh: string;
  replacementEn: string;
  /** Group index to redact if only part of the match is sensitive (default 0 = full match) */
  captureGroup?: number;
}

const PII_RULES: PiiRule[] = [
  {
    kind: 'id_card',
    regex: /\b[1-9]\d{5}(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\d{3}[\dXx]\b/g,
    labelZh: '身份证号',
    labelEn: 'National ID',
    replacementZh: '[已脱敏证件号]',
    replacementEn: '[REDACTED_ID]',
  },
  {
    kind: 'phone',
    regex: /(?<!\d)(?:\+?\d{1,3}[\s-]?)?1[3-9]\d[\s-]?\d{4}[\s-]?\d{4}(?!\d)|\+\d{1,3}[\s-]?\(?\d{2,4}\)?[\s-]?\d{3,4}[\s-]?\d{4}/g,
    labelZh: '手机号 / 电话',
    labelEn: 'Phone Number',
    replacementZh: '[已脱敏手机号]',
    replacementEn: '[REDACTED_PHONE]',
  },
  {
    kind: 'email',
    regex: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
    labelZh: '电子邮箱',
    labelEn: 'Email Address',
    replacementZh: '[已脱敏邮箱]',
    replacementEn: '[REDACTED_EMAIL]',
  },
  {
    kind: 'address',
    regex:
      /(?:[\u4e00-\u9fa5]{2,8}(?:省|市|区|县))?[\u4e00-\u9fa5]{2,12}(?:路|街|大道|巷|弄|小区|花园|公寓)\s*\d{1,4}\s*(?:号|栋|幢|楼|单元)(?:\s*\d{1,4}\s*(?:室|号|单元|楼))?|\b\d{1,5}\s+[A-Z][a-zA-Z]+(?:\s+[A-Z][a-zA-Z]+)?\s+(?:Street|St|Avenue|Ave|Road|Rd|Lane|Ln|Drive|Dr|Blvd)\b(?:\s*,?\s*(?:Apt|Unit|#)\s*\w+)?/g,
    labelZh: '详细住址',
    labelEn: 'Home Address',
    replacementZh: '[已脱敏住址]',
    replacementEn: '[REDACTED_ADDRESS]',
  },
  {
    kind: 'name',
    regex:
      /(?:姓名|真实姓名|叫我|我叫|受访者叫|联系人为?|家长姓名)\s*[:：]?\s*([\u4e00-\u9fa5]{2,4})|\b(?:Full\s*Name|My\s+name\s+is|Name)\s*[:：]?\s*([A-Z][a-z]{1,18}\s+[A-Z][a-z]{1,18})\b/g,
    labelZh: '真实姓名',
    labelEn: 'Full Name',
    replacementZh: '[已脱敏姓名]',
    replacementEn: '[REDACTED_NAME]',
    captureGroup: 1,
  },
];

export function scanPiiText(text: string): PiiFinding[] {
  if (!text || typeof text !== 'string') return [];
  const findings: PiiFinding[] = [];
  const seen = new Set<string>();

  for (const rule of PII_RULES) {
    rule.regex.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = rule.regex.exec(text)) !== null) {
      const captured = rule.captureGroup ? (m[1] || m[2] || m[0]) : m[0];
      const key = `${rule.kind}:${captured}`;
      if (captured && !seen.has(key)) {
        seen.add(key);
        findings.push({
          kind: rule.kind,
          match: captured,
          labelZh: rule.labelZh,
          labelEn: rule.labelEn,
          replacementZh: rule.replacementZh,
          replacementEn: rule.replacementEn,
        });
      }
    }
  }
  return findings;
}

export function redactPiiText(text: string, locale: Locale = 'zh-CN'): string {
  if (!text || typeof text !== 'string') return text;
  let out = text;
  for (const rule of PII_RULES) {
    const rep = locale === 'en-US' ? rule.replacementEn : rule.replacementZh;
    rule.regex.lastIndex = 0;
    if (rule.captureGroup) {
      out = out.replace(rule.regex, (full, g1, g2) => {
        const sensitive = g1 || g2;
        return sensitive ? full.replace(sensitive, rep) : rep;
      });
    } else {
      out = out.replace(rule.regex, rep);
    }
  }
  return out;
}

export function scanPiiObject(obj: unknown): PiiFinding[] {
  const all: PiiFinding[] = [];
  const seen = new Set<string>();
  const walk = (val: unknown) => {
    if (typeof val === 'string') {
      for (const f of scanPiiText(val)) {
        const key = `${f.kind}:${f.match}`;
        if (!seen.has(key)) {
          seen.add(key);
          all.push(f);
        }
      }
    } else if (Array.isArray(val)) {
      val.forEach(walk);
    } else if (val && typeof val === 'object') {
      Object.values(val as Record<string, unknown>).forEach(walk);
    }
  };
  walk(obj);
  return all;
}

export function redactPiiObject<T>(obj: T, locale: Locale = 'zh-CN'): T {
  const walk = (val: unknown): unknown => {
    if (typeof val === 'string') return redactPiiText(val, locale);
    if (Array.isArray(val)) return val.map(walk);
    if (val && typeof val === 'object') {
      const next: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
        next[k] = walk(v);
      }
      return next;
    }
    return val;
  };
  return walk(obj) as T;
}
