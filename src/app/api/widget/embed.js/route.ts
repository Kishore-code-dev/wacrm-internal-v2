import { NextResponse } from 'next/server';
import { getCurrentAccount } from '@/lib/auth/account';
import { loadWidgetConfig, resolveWidgetTenant } from '@/lib/widget/config';

export async function GET(request: Request) {
  const url = new URL(request.url);
  const widgetKeyParam = url.searchParams.get('widgetKey')?.trim() || null;
  const accountIdParam = url.searchParams.get('accountId')?.trim() || null;
  const origin = url.origin;

  let sessionAccountId: string | null = null;
  let sessionUserId: string | null = null;
  try {
    const ctx = await getCurrentAccount();
    sessionAccountId = ctx.accountId;
    sessionUserId = ctx.userId;
  } catch {
    sessionAccountId = null;
  }

  const tenant = await resolveWidgetTenant({
    widgetKey: widgetKeyParam,
    accountId: accountIdParam,
    sessionAccountId,
    sessionUserId,
  });

  if (!tenant) {
    return new NextResponse('// WACRM widget workspace not found for widgetKey', {
      status: 404,
      headers: { 'Content-Type': 'application/javascript; charset=utf-8' },
    });
  }

  const config = await loadWidgetConfig(tenant.accountId);

  const safeConfigJson = JSON.stringify({
    widgetKey: config.widgetKey,
    brandName: config.brandName,
    welcomeMessage: config.welcomeMessage,
    quickReplies: config.quickReplies,
    accentColor: config.accentColor,
    whatsappNumber: config.whatsappNumber,
  });

  const script = `(function(){
  if (window.__wacrmWidgetMounted) return;
  window.__wacrmWidgetMounted = true;
  var cfg = ${safeConfigJson};
  var origin = ${JSON.stringify(origin)};
  var convId = null;
  var seenIds = {};
  var pollTimer = null;

  var root = document.createElement('div');
  root.id = 'wacrm-widget-root';
  root.style.cssText = 'position:fixed;bottom:20px;right:20px;z-index:2147483000;font-family:system-ui,-apple-system,sans-serif;';

  var panel = document.createElement('div');
  panel.style.cssText = 'display:none;width:340px;max-width:calc(100vw - 32px);margin-bottom:12px;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0;background:#ffffff;box-shadow:0 16px 40px rgba(15,23,42,0.18);color:#0f172a;';

  var header = document.createElement('div');
  header.style.cssText = 'background:' + cfg.accentColor + ';color:#fff;padding:12px 14px;display:flex;align-items:center;justify-content:space-between;';
  header.innerHTML = '<div><div style="font-weight:600;font-size:14px;"></div><div style="font-size:11px;opacity:0.88;">AI Agent &bull; WhatsApp Live</div></div>';
  header.querySelector('div div').textContent = cfg.brandName;

  var closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.textContent = '×';
  closeBtn.style.cssText = 'background:transparent;border:none;color:#fff;font-size:20px;cursor:pointer;line-height:1;padding:2px 6px;';
  closeBtn.onclick = function(){ panel.style.display = 'none'; };
  header.appendChild(closeBtn);

  var body = document.createElement('div');
  body.style.cssText = 'max-height:260px;overflow-y:auto;padding:12px;background:#f8fafc;display:flex;flex-direction:column;gap:8px;font-size:13px;line-height:1.45;';

  function addBubble(text, isUser, handoffUrl, msgId) {
    if (msgId && seenIds[msgId]) return;
    if (msgId) seenIds[msgId] = true;
    var b = document.createElement('div');
    b.style.cssText = (isUser
      ? 'align-self:flex-end;background:' + cfg.accentColor + ';color:#fff;'
      : 'align-self:flex-start;background:#fff;border:1px solid #e2e8f0;color:#0f172a;')
      + 'max-width:86%;padding:8px 11px;border-radius:12px;word-break:break-word;';
    b.textContent = text;
    if (handoffUrl) {
      var a = document.createElement('a');
      a.href = handoffUrl;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = 'Continue on WhatsApp ->';
      a.style.cssText = 'display:block;margin-top:6px;font-weight:600;color:#16a34a;text-decoration:none;font-size:12px;';
      b.appendChild(a);
    }
    body.appendChild(b);
    body.scrollTop = body.scrollHeight;
  }
  addBubble(cfg.welcomeMessage, false);

  function pollMessages() {
    if (!convId || panel.style.display === 'none') return;
    fetch(origin + '/api/widget/message?conversationId=' + encodeURIComponent(convId) + '&widgetKey=' + encodeURIComponent(cfg.widgetKey))
      .then(function(r){ return r.ok ? r.json() : null; })
      .then(function(json){
        if (!json || !Array.isArray(json.messages)) return;
        json.messages.forEach(function(m){
          if (!m || !m.id || seenIds[m.id]) return;
          var isUser = m.sender_type === 'customer';
          if (m.content_text) addBubble(m.content_text, isUser, null, m.id);
        });
      })
      .catch(function(){});
  }

  var qrWrap = document.createElement('div');
  qrWrap.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px;padding:8px 12px;border-top:1px solid #e2e8f0;background:#fff;';
  (cfg.quickReplies || []).forEach(function(q){
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = q;
    btn.style.cssText = 'font-size:11px;padding:4px 8px;border-radius:6px;border:1px solid #cbd5e1;background:#f8fafc;color:#0f172a;cursor:pointer;';
    btn.onclick = function(){ sendText(q); };
    qrWrap.appendChild(btn);
  });

  var form = document.createElement('form');
  form.style.cssText = 'display:flex;gap:6px;padding:10px;border-top:1px solid #e2e8f0;background:#fff;';
  var input = document.createElement('input');
  input.type = 'text';
  input.placeholder = 'Ask about pricing, demo, or setup...';
  input.style.cssText = 'flex:1;min-width:0;border:1px solid #cbd5e1;border-radius:8px;padding:7px 10px;font-size:12px;outline:none;';
  var sendBtn = document.createElement('button');
  sendBtn.type = 'submit';
  sendBtn.textContent = 'Send';
  sendBtn.style.cssText = 'background:' + cfg.accentColor + ';color:#fff;border:none;border-radius:8px;padding:0 12px;font-size:12px;font-weight:600;cursor:pointer;';
  form.appendChild(input);
  form.appendChild(sendBtn);

  function sendText(text) {
    var clean = String(text || '').trim();
    if (!clean) return;
    addBubble(clean, true);
    input.value = '';
    fetch(origin + '/api/widget/message', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        widgetKey: cfg.widgetKey,
        message: clean,
        conversationId: convId,
        pageUrl: window.location.href
      })
    })
      .then(function(r){ return r.json(); })
      .then(function(data){
        if (data.conversationId) {
          convId = data.conversationId;
          if (!pollTimer) pollTimer = setInterval(pollMessages, 4000);
        }
        if (data.inboundMessageId) seenIds[data.inboundMessageId] = true;
        addBubble(data.reply || 'Thanks! Continue with us on WhatsApp.', false, data.whatsappHandoffUrl, data.replyMessageId);
      })
      .catch(function(){
        addBubble('Could not reach agent right now. Please tap WhatsApp directly.', false);
      });
  }

  form.onsubmit = function(e){ e.preventDefault(); sendText(input.value); };

  panel.appendChild(header);
  panel.appendChild(body);
  panel.appendChild(qrWrap);
  panel.appendChild(form);

  var trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.setAttribute('aria-label', 'Chat on WhatsApp');
  trigger.style.cssText = 'width:52px;height:52px;border-radius:9999px;background:#16a34a;color:#fff;border:none;box-shadow:0 8px 24px rgba(22,163,74,0.35);cursor:pointer;display:flex;align-items:center;justify-content:center;margin-left:auto;';
  trigger.innerHTML = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>';
  trigger.onclick = function(){
    panel.style.display = panel.style.display === 'none' ? 'block' : 'none';
    if (panel.style.display === 'block') pollMessages();
  };

  root.appendChild(panel);
  root.appendChild(trigger);
  document.body.appendChild(root);
})();`;

  return new NextResponse(script, {
    headers: {
      'Content-Type': 'application/javascript; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'no-store',
    },
  });
}
