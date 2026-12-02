export type RequirementStatus =
  | 'waiting_for_stock'
  | 'active_inquiry'
  | 'matched'
  | 'fulfilled'
  | 'cancelled'
  | 'expired';

export interface CustomerRequirement {
  id: string;
  contactId: string;
  contactName: string;
  productOrService: string;
  specifications: string;
  budget: string;
  quantity: number;
  preferences: string;
  sourceConversationId?: string | null;
  status: RequirementStatus;
  assignedAgent: string;
  followUpAt: string;
  verified: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SimulatedInventoryEvent {
  id: string;
  itemName: string;
  specs: string;
  quantityAvailable: number;
  unitPrice: string;
  createdAt: string;
}

export type TaskPriority = 'low' | 'medium' | 'high' | 'urgent';
export type TaskStatus = 'open' | 'completed';

export interface FollowUpTask {
  id: string;
  title: string;
  description: string;
  contactId?: string | null;
  contactName: string;
  assignedAgent: string;
  priority: TaskPriority;
  dueDate: string;
  status: TaskStatus;
  createdAt: string;
  updatedAt: string;
}

export interface MetaLocalConfigPreview {
  appId: string;
  businessId: string;
  webhookDomain: string;
  status: 'missing_config' | 'pending_backend' | 'pending_oauth';
  updatedAt: string;
}

export interface OpportunityMatch {
  requirement: CustomerRequirement;
  inventoryEvent: SimulatedInventoryEvent;
  recommendedAction: string;
}

export interface DataProvider {
  readonly mode: 'local' | 'api';
  listRequirements(): Promise<CustomerRequirement[]>;
  saveRequirement(req: Omit<CustomerRequirement, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }): Promise<CustomerRequirement>;
  deleteRequirement(id: string): Promise<void>;
  listInventoryEvents(): Promise<SimulatedInventoryEvent[]>;
  addInventoryEvent(ev: Omit<SimulatedInventoryEvent, 'id' | 'createdAt'>): Promise<SimulatedInventoryEvent>;
  listTasks(): Promise<FollowUpTask[]>;
  saveTask(task: Omit<FollowUpTask, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }): Promise<FollowUpTask>;
  deleteTask(id: string): Promise<void>;
  getMetaPreview(): Promise<MetaLocalConfigPreview>;
  saveMetaPreview(preview: MetaLocalConfigPreview): Promise<MetaLocalConfigPreview>;
}
