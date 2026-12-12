import { API_ENDPOINTS, getDataProviderMode } from './config';
import { idbGet, idbSet } from './indexeddb';
import type {
  CustomerRequirement,
  DataProvider,
  FollowUpTask,
  MetaLocalConfigPreview,
  OpportunityMatch,
  SimulatedInventoryEvent,
} from './types';

const REQUIREMENTS_KEY = 'wacrm:requirements';
const INVENTORY_KEY = 'wacrm:inventory_events';
const TASKS_KEY = 'wacrm:follow_up_tasks';
const META_PREVIEW_KEY = 'wacrm:meta_preview';

function nowIso(offsetMs = 0): string {
  return new Date(Date.now() + offsetMs).toISOString();
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

const DEFAULT_REQUIREMENTS: CustomerRequirement[] = [
  {
    id: 'req-1',
    contactId: 'contact-4',
    contactName: 'Marcus Vance',
    productOrService: '70-inch 4K Commercial Display',
    specifications: '70-inch UHD anti-glare panel, wall-mount kit, 3-year warranty',
    budget: '₹1,800',
    quantity: 2,
    preferences: 'Delivery before end of month; WhatsApp confirmation',
    sourceConversationId: 'conv-1',
    status: 'waiting_for_stock',
    assignedAgent: 'Local User',
    followUpAt: nowIso(1000 * 60 * 60 * 24 * 2).slice(0, 10),
    verified: true,
    createdAt: nowIso(-1000 * 60 * 60 * 48),
    updatedAt: nowIso(-1000 * 60 * 60 * 12),
  },
  {
    id: 'req-2',
    contactId: 'contact-1',
    contactName: 'Elena Rostova',
    productOrService: 'WhatsApp + Instagram Omnichannel Plan',
    specifications: '5 agent seats, automated lead routing, Shopify webhook sync',
    budget: '₹2,400/yr',
    quantity: 5,
    preferences: 'Prefers annual invoice & onboarding session',
    sourceConversationId: 'conv-1',
    status: 'active_inquiry',
    assignedAgent: 'Local User',
    followUpAt: nowIso(1000 * 60 * 60 * 24).slice(0, 10),
    verified: true,
    createdAt: nowIso(-1000 * 60 * 60 * 10),
    updatedAt: nowIso(-1000 * 60 * 60 * 2),
  },
];

const DEFAULT_INVENTORY_EVENTS: SimulatedInventoryEvent[] = [
  {
    id: 'inv-1',
    itemName: '50-inch 4K Commercial Display',
    specs: '50-inch UHD display',
    quantityAvailable: 6,
    unitPrice: '₹1,100',
    createdAt: nowIso(-1000 * 60 * 60 * 24),
  },
];

const DEFAULT_TASKS: FollowUpTask[] = [
  {
    id: 'task-1',
    title: 'Send Growth tier pricing PDF to Elena Rostova',
    description: 'Include annual discount and WhatsApp + IG onboarding timeline.',
    contactId: 'contact-1',
    contactName: 'Elena Rostova',
    assignedAgent: 'Local User',
    priority: 'high',
    dueDate: nowIso(1000 * 60 * 60 * 24).slice(0, 10),
    status: 'open',
    createdAt: nowIso(-1000 * 60 * 60 * 6),
    updatedAt: nowIso(-1000 * 60 * 60 * 2),
  },
  {
    id: 'task-2',
    title: 'Confirm 15-min IG Reel demo slot with Mateo Silva',
    description: 'Share calendar slots for tomorrow morning.',
    contactId: 'contact-2',
    contactName: 'Mateo Silva',
    assignedAgent: 'Local User',
    priority: 'medium',
    dueDate: nowIso(-1000 * 60 * 60 * 24).slice(0, 10),
    status: 'open',
    createdAt: nowIso(-1000 * 60 * 60 * 30),
    updatedAt: nowIso(-1000 * 60 * 60 * 10),
  },
];

const DEFAULT_META_PREVIEW: MetaLocalConfigPreview = {
  appId: '',
  businessId: '',
  webhookDomain: 'https://your-workspace-domain.com',
  status: 'missing_config',
  updatedAt: nowIso(-1000 * 60 * 60),
};

export function matchRequirementsWithInventory(
  requirements: CustomerRequirement[],
  inventory: SimulatedInventoryEvent[],
): OpportunityMatch[] {
  const matches: OpportunityMatch[] = [];
  for (const req of requirements) {
    if (req.status === 'fulfilled' || req.status === 'cancelled' || req.status === 'expired') {
      continue;
    }
    const reqTokens = `${req.productOrService} ${req.specifications}`
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length >= 2);
    for (const ev of inventory) {
      if (ev.quantityAvailable < 1) continue;
      const evText = `${ev.itemName} ${ev.specs}`.toLowerCase();
      // Require strong token overlap (especially size/model numbers like 70 or keywords)
      const numericTokens = reqTokens.filter((t) => /^\d+$/.test(t));
      const numericMatch =
        numericTokens.length === 0 || numericTokens.every((num) => evText.includes(num));
      const wordOverlap = reqTokens.filter((t) => evText.includes(t)).length;
      if (numericMatch && wordOverlap >= 2) {
        matches.push({
          requirement: req,
          inventoryEvent: ev,
          recommendedAction: `Simulated match: notify ${req.contactName} that "${ev.itemName}" (${ev.quantityAvailable} available) matches their requirement.`,
        });
      }
    }
  }
  return matches;
}

export class LocalDataProvider implements DataProvider {
  readonly mode = 'local' as const;

  async listRequirements(): Promise<CustomerRequirement[]> {
    const stored = await idbGet<CustomerRequirement[]>(REQUIREMENTS_KEY);
    if (stored) return stored;
    await idbSet(REQUIREMENTS_KEY, DEFAULT_REQUIREMENTS);
    return DEFAULT_REQUIREMENTS;
  }

  async saveRequirement(
    input: Omit<CustomerRequirement, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
  ): Promise<CustomerRequirement> {
    const list = await this.listRequirements();
    const now = nowIso();
    if (input.id) {
      const idx = list.findIndex((item) => item.id === input.id);
      if (idx >= 0) {
        const updated: CustomerRequirement = { ...list[idx], ...input, updatedAt: now };
        const next = list.map((item, i) => (i === idx ? updated : item));
        await idbSet(REQUIREMENTS_KEY, next);
        return updated;
      }
    }
    const created: CustomerRequirement = {
      ...input,
      id: input.id ?? makeId('req'),
      createdAt: now,
      updatedAt: now,
    };
    const next = [created, ...list];
    await idbSet(REQUIREMENTS_KEY, next);
    return created;
  }

  async deleteRequirement(id: string): Promise<void> {
    const list = await this.listRequirements();
    await idbSet(
      REQUIREMENTS_KEY,
      list.filter((r) => r.id !== id),
    );
  }

  async listInventoryEvents(): Promise<SimulatedInventoryEvent[]> {
    const stored = await idbGet<SimulatedInventoryEvent[]>(INVENTORY_KEY);
    if (stored) return stored;
    await idbSet(INVENTORY_KEY, DEFAULT_INVENTORY_EVENTS);
    return DEFAULT_INVENTORY_EVENTS;
  }

  async addInventoryEvent(
    ev: Omit<SimulatedInventoryEvent, 'id' | 'createdAt'>,
  ): Promise<SimulatedInventoryEvent> {
    const list = await this.listInventoryEvents();
    const created: SimulatedInventoryEvent = {
      ...ev,
      id: makeId('inv'),
      createdAt: nowIso(),
    };
    await idbSet(INVENTORY_KEY, [created, ...list]);
    return created;
  }

  async listTasks(): Promise<FollowUpTask[]> {
    const stored = await idbGet<FollowUpTask[]>(TASKS_KEY);
    if (stored) return stored;
    await idbSet(TASKS_KEY, DEFAULT_TASKS);
    return DEFAULT_TASKS;
  }

  async saveTask(
    input: Omit<FollowUpTask, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
  ): Promise<FollowUpTask> {
    const list = await this.listTasks();
    const now = nowIso();
    if (input.id) {
      const idx = list.findIndex((item) => item.id === input.id);
      if (idx >= 0) {
        const updated: FollowUpTask = { ...list[idx], ...input, updatedAt: now };
        await idbSet(
          TASKS_KEY,
          list.map((item, i) => (i === idx ? updated : item)),
        );
        return updated;
      }
    }
    const created: FollowUpTask = {
      ...input,
      id: input.id ?? makeId('task'),
      createdAt: now,
      updatedAt: now,
    };
    await idbSet(TASKS_KEY, [created, ...list]);
    return created;
  }

  async deleteTask(id: string): Promise<void> {
    const list = await this.listTasks();
    await idbSet(
      TASKS_KEY,
      list.filter((t) => t.id !== id),
    );
  }

  async getMetaPreview(): Promise<MetaLocalConfigPreview> {
    const stored = await idbGet<MetaLocalConfigPreview>(META_PREVIEW_KEY);
    return stored ?? DEFAULT_META_PREVIEW;
  }

  async saveMetaPreview(preview: MetaLocalConfigPreview): Promise<MetaLocalConfigPreview> {
    const next: MetaLocalConfigPreview = {
      ...preview,
      updatedAt: nowIso(),
    };
    await idbSet(META_PREVIEW_KEY, next);
    return next;
  }
}

export class ApiDataProvider implements DataProvider {
  readonly mode = 'api' as const;

  private async request<T>(url: string, init?: RequestInit): Promise<T> {
    const res = await fetch(url, {
      ...init,
      headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    });
    if (!res.ok) {
      const errBody = await res.json().catch(() => ({}));
      throw new Error(errBody.error || `API request failed (${res.status})`);
    }
    const json = await res.json();
    return (json.data ?? json) as T;
  }

  listRequirements() {
    return this.request<CustomerRequirement[]>(API_ENDPOINTS.requirements);
  }
  saveRequirement(req: Omit<CustomerRequirement, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }) {
    return this.request<CustomerRequirement>(API_ENDPOINTS.requirements, {
      method: req.id ? 'PATCH' : 'POST',
      body: JSON.stringify(req),
    });
  }
  async deleteRequirement(id: string) {
    await this.request(`${API_ENDPOINTS.requirements}?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
  }
  async listInventoryEvents() {
    return [];
  }
  async addInventoryEvent(ev: Omit<SimulatedInventoryEvent, 'id' | 'createdAt'>) {
    return { ...ev, id: makeId('inv'), createdAt: nowIso() };
  }
  listTasks() {
    return this.request<FollowUpTask[]>(API_ENDPOINTS.tasks);
  }
  saveTask(task: Omit<FollowUpTask, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }) {
    return this.request<FollowUpTask>(API_ENDPOINTS.tasks, {
      method: task.id ? 'PATCH' : 'POST',
      body: JSON.stringify(task),
    });
  }
  async deleteTask(id: string) {
    await this.request(`${API_ENDPOINTS.tasks}?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
  }
  async getMetaPreview(): Promise<MetaLocalConfigPreview> {
    return DEFAULT_META_PREVIEW;
  }
  async saveMetaPreview(preview: MetaLocalConfigPreview): Promise<MetaLocalConfigPreview> {
    return preview;
  }
}

let cachedLocalProvider: LocalDataProvider | null = null;
let cachedApiProvider: ApiDataProvider | null = null;

export function getDataProvider(): DataProvider {
  if (getDataProviderMode() === 'api') {
    if (!cachedApiProvider) cachedApiProvider = new ApiDataProvider();
    return cachedApiProvider;
  }
  if (!cachedLocalProvider) cachedLocalProvider = new LocalDataProvider();
  return cachedLocalProvider;
}
