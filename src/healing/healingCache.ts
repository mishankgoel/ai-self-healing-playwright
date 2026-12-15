import fs from 'node:fs';
import path from 'node:path';
import type { HealingEvent, HealingRecord } from '../types.ts';

export class HealingCache {
  private readonly cachePath: string;
  private records: Map<string, HealingRecord> = new Map();

  constructor(cachePath = process.env.HEALING_CACHE_PATH || '.healing-cache/healed-locators.json') {
    this.cachePath = path.resolve(cachePath);
    this.load();
  }

  private buildKey(originalSelector: string, pageUrlPattern: string): string {
    return `${pageUrlPattern}::${originalSelector}`;
  }

  load(): void {
    if (!fs.existsSync(this.cachePath)) {
      this.records = new Map();
      return;
    }
    try {
      const raw = fs.readFileSync(this.cachePath, 'utf-8');
      const parsed = JSON.parse(raw) as Record<string, HealingRecord>;
      this.records = new Map(Object.entries(parsed));
    } catch {
      this.records = new Map();
    }
  }

  save(): void {
    fs.mkdirSync(path.dirname(this.cachePath), { recursive: true });
    const serialized = Object.fromEntries(this.records.entries());
    fs.writeFileSync(this.cachePath, JSON.stringify(serialized, null, 2), 'utf-8');
  }

  get(originalSelector: string, pageUrlPattern: string): HealingRecord | undefined {
    return this.records.get(this.buildKey(originalSelector, pageUrlPattern));
  }

  set(record: Omit<HealingRecord, 'hitCount' | 'updatedAt'>): HealingRecord {
    const key = this.buildKey(record.originalSelector, record.pageUrlPattern);
    const existing = this.records.get(key);
    const entry: HealingRecord = {
      ...record,
      updatedAt: new Date().toISOString(),
      hitCount: existing ? existing.hitCount + 1 : 1,
    };
    this.records.set(key, entry);
    this.save();
    return entry;
  }

  incrementHit(originalSelector: string, pageUrlPattern: string): void {
    const key = this.buildKey(originalSelector, pageUrlPattern);
    const existing = this.records.get(key);
    if (!existing) return;
    existing.hitCount += 1;
    existing.updatedAt = new Date().toISOString();
    this.records.set(key, existing);
    this.save();
  }

  getAll(): HealingRecord[] {
    return Array.from(this.records.values());
  }

  clear(): void {
    this.records.clear();
    if (fs.existsSync(this.cachePath)) {
      fs.unlinkSync(this.cachePath);
    }
  }
}

export class HealingEventLogger {
  private readonly eventsFilePath: string;

  constructor(eventsFilePath = 'reports/healing-events.jsonl') {
    this.eventsFilePath = path.resolve(eventsFilePath);
  }

  append(event: HealingEvent): void {
    fs.mkdirSync(path.dirname(this.eventsFilePath), { recursive: true });
    fs.appendFileSync(this.eventsFilePath, `${JSON.stringify(event)}\n`, 'utf-8');
  }

  readAll(): HealingEvent[] {
    if (!fs.existsSync(this.eventsFilePath)) return [];
    const lines = fs
      .readFileSync(this.eventsFilePath, 'utf-8')
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    return lines.map((line) => JSON.parse(line) as HealingEvent);
  }

  clear(): void {
    if (fs.existsSync(this.eventsFilePath)) {
      fs.unlinkSync(this.eventsFilePath);
    }
  }
}
