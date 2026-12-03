import { test } from 'vitest';
import assert from 'node:assert/strict';
import {
  LocalDataProvider,
  getDataProviderMode,
  matchRequirementsWithInventory,
} from './index';

test('getDataProviderMode defaults to local and honors api override', () => {
  const prev = process.env.NEXT_PUBLIC_DATA_PROVIDER;
  try {
    delete process.env.NEXT_PUBLIC_DATA_PROVIDER;
    assert.equal(getDataProviderMode(), 'local');

    process.env.NEXT_PUBLIC_DATA_PROVIDER = 'api';
    assert.equal(getDataProviderMode(), 'api');

    process.env.NEXT_PUBLIC_DATA_PROVIDER = 'local';
    assert.equal(getDataProviderMode(), 'local');
  } finally {
    if (prev === undefined) delete process.env.NEXT_PUBLIC_DATA_PROVIDER;
    else process.env.NEXT_PUBLIC_DATA_PROVIDER = prev;
  }
});

test('LocalDataProvider persists requirements, simulated inventory, tasks, and Meta preview', async () => {
  const provider = new LocalDataProvider();

  const initialReqs = await provider.listRequirements();
  assert.ok(initialReqs.some((r) => r.status === 'waiting_for_stock'));

  const savedReq = await provider.saveRequirement({
    contactId: 'c-test',
    contactName: 'Test Buyer',
    productOrService: '70-inch 4K Commercial Display',
    specifications: '70-inch UHD wall mount',
    budget: '$1,900',
    quantity: 1,
    preferences: 'WhatsApp alert',
    sourceConversationId: 'conv-1',
    status: 'waiting_for_stock',
    assignedAgent: 'Local User',
    followUpAt: '2026-12-10',
    verified: true,
  });
  assert.equal(savedReq.productOrService, '70-inch 4K Commercial Display');

  const invEvent = await provider.addInventoryEvent({
    itemName: '70-inch 4K UHD Commercial Display',
    specs: '70-inch commercial panel with wall mount',
    quantityAvailable: 4,
    unitPrice: '$1,750',
  });

  const matches = matchRequirementsWithInventory(await provider.listRequirements(), [invEvent]);
  assert.ok(matches.length >= 2);
  assert.ok(matches.some((m) => m.requirement.id === savedReq.id));

  await provider.deleteRequirement(savedReq.id);
  const afterDelete = await provider.listRequirements();
  assert.equal(afterDelete.some((r) => r.id === savedReq.id), false);

  const task = await provider.saveTask({
    title: 'Call Test Buyer back',
    description: 'Confirm display delivery date',
    contactId: 'c-test',
    contactName: 'Test Buyer',
    assignedAgent: 'Local User',
    priority: 'urgent',
    dueDate: '2026-12-05',
    status: 'open',
  });
  const toggled = await provider.saveTask({ ...task, status: 'completed' });
  assert.equal(toggled.status, 'completed');
  await provider.deleteTask(task.id);

  const savedMeta = await provider.saveMetaPreview({
    appId: '123456789012345',
    businessId: '987654321',
    webhookDomain: 'https://crm.example.com',
    status: 'pending_backend',
    updatedAt: '',
  });
  assert.equal(savedMeta.appId, '123456789012345');
  assert.equal((await provider.getMetaPreview()).status, 'pending_backend');
});
