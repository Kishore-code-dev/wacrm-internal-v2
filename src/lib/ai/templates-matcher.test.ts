import { describe, expect, it } from 'vitest'
import {
  formatTemplatesForPrompt,
  matchApprovedTemplateReply,
  renderTemplateWithDefaults,
  type WorkspaceReplyContext,
} from './templates-matcher'

const SAMPLE_CONTEXT: WorkspaceReplyContext = {
  templates: [
    {
      id: 'tpl-1',
      name: 'pricing_tiers',
      language: 'en',
      category: 'Marketing',
      status: 'APPROVED',
      body_text:
        'Hi {{1}}, our Starter plan is $29/mo and Growth is $79/mo with WhatsApp, Instagram Direct & AI replies included. Would you like a quote for your team?',
      sample_values: { body: ['Mateo'] },
    },
    {
      id: 'tpl-2',
      name: 'demo_confirmation',
      language: 'en',
      category: 'Utility',
      status: 'APPROVED',
      body_text:
        'Hi {{1}}, your live omnichannel demo slot is reserved for {{2}}. Reply if you want to adjust the time!',
      sample_values: { body: ['Mateo', 'tomorrow at 3:00 PM'] },
    },
    {
      id: 'tpl-3',
      name: 'product_availability',
      language: 'en',
      category: 'Utility',
      status: 'APPROVED',
      body_text:
        'Hi {{1}}, thanks for checking! Let me share live pricing and stock details for your request right away.',
      sample_values: { body: ['there'] },
    },
    {
      id: 'tpl-4',
      name: 'omnichannel_setup_guide',
      language: 'en',
      category: 'Utility',
      status: 'APPROVED',
      body_text:
        'Hi {{1}}, we unify WhatsApp Business, Instagram Direct, and Facebook Messenger into one inbox with automated routing and AI replies.',
      sample_values: { body: ['there'] },
    },
    {
      id: 'tpl-5',
      name: 'welcome_lead_followup',
      language: 'en',
      category: 'Marketing',
      status: 'APPROVED',
      body_text:
        'Hi {{1}}, thanks for reaching out! Tell us what you are looking for and our team will help right away.',
      sample_values: { body: ['there'] },
    },
  ],
  quickReplies: [
    {
      id: 'qr-1',
      title: 'Support hours',
      kind: 'text',
      content_text: 'Our live specialists respond Monday–Saturday, 9am–7pm IST.',
    },
  ],
  products: [
    {
      id: 'prod-1',
      name: '55" 4K QLED TV',
      category: 'Television',
      price_usd: 549,
      currency: 'USD',
      availability_status: 'in_stock',
      available_qty: 12,
      keywords: ['55', 'qled', '4k', 'tv'],
    },
  ],
}

describe('templates-matcher', () => {
  it('renders template placeholders using contact first name and sample fallbacks', () => {
    const rendered = renderTemplateWithDefaults(SAMPLE_CONTEXT.templates[1], {
      contactName: 'Mateo Silva',
    })
    expect(rendered).toBe(
      'Hi Mateo, your live omnichannel demo slot is reserved for tomorrow at 3:00 PM. Reply if you want to adjust the time!',
    )
  })

  it('matches pricing queries to the approved pricing_tiers template', () => {
    const match = matchApprovedTemplateReply({
      query: 'Can you share pricing and plans for my team?',
      contactName: 'Mateo Silva',
      channel: 'instagram',
      context: SAMPLE_CONTEXT,
    })
    expect(match).not.toBeNull()
    expect(match?.source).toBe('template')
    expect(match?.templateName).toBe('pricing_tiers')
    expect(match?.text).toContain('Hi Mateo')
    expect(match?.text).toContain('$29/mo')
  })

  it('matches demo booking queries to demo_confirmation template', () => {
    const match = matchApprovedTemplateReply({
      query: 'Can we book a walkthrough demo meeting tomorrow?',
      contactName: 'Amina',
      channel: 'instagram',
      context: SAMPLE_CONTEXT,
    })
    expect(match?.templateName).toBe('demo_confirmation')
    expect(match?.text).toContain('Hi Amina')
  })

  it('matches product catalog inquiries and appends stock + price info', () => {
    const match = matchApprovedTemplateReply({
      query: 'Is the 55 4K QLED TV in stock?',
      contactName: 'Priya',
      channel: 'instagram',
      context: SAMPLE_CONTEXT,
    })
    expect(match?.templateName).toBe('product_availability')
    expect(match?.text).toContain('55" 4K QLED TV')
    expect(match?.text).toContain('$549')
    expect(match?.text).toContain('in stock (12 ready to ship)')
  })

  it('matches Instagram/omnichannel routing queries to omnichannel_setup_guide', () => {
    const match = matchApprovedTemplateReply({
      query: 'How do we integrate Instagram Direct routing?',
      contactName: 'Elena',
      channel: 'instagram',
      context: SAMPLE_CONTEXT,
    })
    expect(match?.templateName).toBe('omnichannel_setup_guide')
    expect(match?.text).toContain('Hi Elena')
  })

  it('falls back to welcome template on short greetings', () => {
    const match = matchApprovedTemplateReply({
      query: 'hello!',
      contactName: 'Kishore',
      channel: 'instagram',
      context: SAMPLE_CONTEXT,
    })
    expect(match?.templateName).toBe('welcome_lead_followup')
    expect(match?.text).toContain('Hi Kishore')
  })

  it('formats templates, quick replies, and products into clean prompt context', () => {
    const promptCtx = formatTemplatesForPrompt(SAMPLE_CONTEXT, {
      contactName: 'Mateo Silva',
      query: 'Can you share pricing plans?',
    })
    expect(promptCtx).toContain('Best-matching workspace response')
    expect(promptCtx).toContain('[pricing_tiers]')
    expect(promptCtx).toContain('Support hours')
    expect(promptCtx).toContain('55" 4K QLED TV: $549')
    expect(promptCtx).not.toContain('{{1}}')
  })
})
