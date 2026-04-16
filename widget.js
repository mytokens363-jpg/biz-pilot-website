/**
 * ClawBot Widget v1.0
 * Biz-Pilot.ai — Drop-in AI chat embed for small business websites
 *
 * Usage:
 *   <script src="https://YOUR_DOMAIN/widget.js?clientId=CLIENT_ID" defer></script>
 *
 * Optional data attributes on the script tag:
 *   data-position="right"   | "left"  (default: right)
 *   data-primary="#1a1a2e"  (override brand color)
 */

(function () {
  'use strict';

  // ─── Config ─────────────────────────────────────────────────────────────────
  const script      = document.currentScript || document.querySelector('script[src*="clawbot-widget"]');
  const params      = new URLSearchParams(script?.src?.split('?')[1] || '');
  const CLIENT_ID   = params.get('clientId') || script?.dataset?.clientId || 'demo';
  const API_BASE    = params.get('api')      || script?.dataset?.api      || 'https://api.biz-pilot.ai';
  const POSITION    = script?.dataset?.position || 'right';

  // ─── State ───────────────────────────────────────────────────────────────────
  let config        = null;   // Loaded from server: businessName, color, greeting, prompt
  let isOpen        = false;
  let isTyping      = false;
  let leadCaptured  = false;
  let sessionId     = null;
  let messages      = [];     // { role: 'user'|'bot', text, ts }
  let leadData      = {};     // { name, email, phone }
  let leadStep      = null;   // null | 'name' | 'email' | 'phone' | 'done'

  // ─── Fetch client config ─────────────────────────────────────────────────────
  async function loadConfig() {
    try {
      const res  = await fetch(`${API_BASE}/api/widget-config?clientId=${CLIENT_ID}`);
      if (!res.ok) throw new Error();
      config = await res.json();
    } catch {
      // Fallback defaults so widget still works offline / during dev
      config = {
        businessName : 'Our Business',
        greeting     : 'Hi! How can I help you today?',
        primaryColor : '#1a1a2e',
        accentColor  : '#C9A84C',
        botName      : 'ClawBot',
        collectLeads : true,
        leadTrigger  : 3,           // Capture lead after N bot messages
      };
    }
    sessionId = `${CLIENT_ID}-${Date.now()}-${Math.random().toString(36).slice(2,8)}`;
    return config;
  }

  // ─── Styles ──────────────────────────────────────────────────────────────────
  function injectStyles(cfg) {
    const primary = cfg.primaryColor || '#1a1a2e';
    const accent  = cfg.accentColor  || '#C9A84C';
    const side    = POSITION === 'left' ? 'left:24px; right:auto;' : 'right:24px;';

    const css = `
      :root {
        --cb-primary : ${primary};
        --cb-accent  : ${accent};
        --cb-white   : #ffffff;
        --cb-gray    : #f4f4f5;
        --cb-muted   : #6b7280;
        --cb-radius  : 16px;
        --cb-shadow  : 0 8px 32px rgba(0,0,0,0.18), 0 2px 8px rgba(0,0,0,0.10);
      }

      /* ── Launcher bubble ── */
      #cb-launcher {
        position        : fixed;
        bottom          : 24px;
        ${side}
        z-index         : 2147483640;
        width           : 58px;
        height          : 58px;
        border-radius   : 50%;
        background      : var(--cb-primary);
        border          : 2.5px solid var(--cb-accent);
        cursor          : pointer;
        display         : flex;
        align-items     : center;
        justify-content : center;
        box-shadow      : var(--cb-shadow);
        transition      : transform .25s cubic-bezier(.34,1.56,.64,1),
                          box-shadow .25s ease;
        outline         : none;
      }
      #cb-launcher:hover {
        transform  : scale(1.10);
        box-shadow : 0 12px 40px rgba(0,0,0,0.22);
      }
      #cb-launcher svg { transition: opacity .2s, transform .25s; }
      #cb-launcher.open .cb-icon-chat   { opacity:0; transform:scale(.5) rotate(-30deg); }
      #cb-launcher.open .cb-icon-close  { opacity:1; transform:scale(1)  rotate(0deg);  }
      #cb-launcher .cb-icon-close       { position:absolute; opacity:0; transform:scale(.5) rotate(30deg); }

      /* ── Notification dot ── */
      #cb-dot {
        position      : absolute;
        top           : 2px;
        right         : 2px;
        width         : 12px;
        height        : 12px;
        background    : #ef4444;
        border-radius : 50%;
        border        : 2px solid #fff;
        animation     : cb-pulse 2s infinite;
      }
      @keyframes cb-pulse {
        0%,100% { transform:scale(1); opacity:1; }
        50%      { transform:scale(1.3); opacity:.7; }
      }

      /* ── Window ── */
      #cb-window {
        position        : fixed;
        bottom          : 96px;
        ${side}
        z-index         : 2147483639;
        width           : 370px;
        max-width       : calc(100vw - 32px);
        height          : 324px;
        max-height      : calc(100vh - 120px);
        background      : #fff;
        border-radius   : var(--cb-radius);
        box-shadow      : var(--cb-shadow);
        display         : flex;
        flex-direction  : column;
        overflow        : hidden;
        transform-origin: ${POSITION === 'left' ? 'bottom left' : 'bottom right'};
        transform       : scale(.85) translateY(20px);
        opacity         : 0;
        pointer-events  : none;
        transition      : transform .3s cubic-bezier(.34,1.4,.64,1),
                          opacity   .25s ease;
      }
      #cb-window.open {
        transform      : scale(1) translateY(0);
        opacity        : 1;
        pointer-events : all;
      }

      /* ── Header ── */
      #cb-header {
        background   : var(--cb-primary);
        padding      : 14px 16px;
        display      : flex;
        align-items  : center;
        gap          : 10px;
        flex-shrink  : 0;
      }
      #cb-avatar {
        width           : 36px;
        height          : 36px;
        border-radius   : 50%;
        background      : var(--cb-accent);
        display         : flex;
        align-items     : center;
        justify-content : center;
        font-size       : 18px;
        flex-shrink     : 0;
      }
      #cb-header-text { flex:1; min-width:0; }
      #cb-header-name {
        color       : #fff;
        font-weight : 700;
        font-size   : 14px;
        font-family : system-ui, sans-serif;
        white-space : nowrap;
        overflow    : hidden;
        text-overflow: ellipsis;
      }
      #cb-header-status {
        color       : var(--cb-accent);
        font-size   : 11px;
        font-family : system-ui, sans-serif;
        display     : flex;
        align-items : center;
        gap         : 4px;
      }
      #cb-header-status::before {
        content       : '';
        display       : inline-block;
        width         : 7px;
        height        : 7px;
        border-radius : 50%;
        background    : #22c55e;
      }

      /* ── Messages ── */
      #cb-messages {
        flex        : 1;
        overflow-y  : auto;
        padding     : 16px 14px;
        display     : flex;
        flex-direction : column;
        gap         : 10px;
        scroll-behavior : smooth;
      }
      #cb-messages::-webkit-scrollbar { width:4px; }
      #cb-messages::-webkit-scrollbar-track { background:transparent; }
      #cb-messages::-webkit-scrollbar-thumb { background:#ddd; border-radius:2px; }

      .cb-msg {
        display        : flex;
        gap            : 8px;
        max-width      : 88%;
        animation      : cb-msg-in .25s cubic-bezier(.34,1.56,.64,1);
      }
      @keyframes cb-msg-in {
        from { opacity:0; transform:translateY(8px) scale(.96); }
        to   { opacity:1; transform:translateY(0)   scale(1);   }
      }
      .cb-msg.bot   { align-self:flex-start; }
      .cb-msg.user  { align-self:flex-end; flex-direction:row-reverse; }

      .cb-bubble {
        padding       : 9px 13px;
        border-radius : 14px;
        font-size     : 13.5px;
        line-height   : 1.5;
        font-family   : system-ui, -apple-system, sans-serif;
        word-break    : break-word;
      }
      .cb-msg.bot  .cb-bubble {
        background    : var(--cb-gray);
        color         : #1a1a1a;
        border-radius : 4px 14px 14px 14px;
      }
      .cb-msg.user .cb-bubble {
        background    : var(--cb-primary);
        color         : #fff;
        border-radius : 14px 4px 14px 14px;
      }

      /* ── Typing dots ── */
      .cb-typing {
        display    : flex;
        gap        : 4px;
        align-items: center;
        padding    : 10px 13px;
      }
      .cb-typing span {
        width         : 7px;
        height        : 7px;
        background    : var(--cb-muted);
        border-radius : 50%;
        animation     : cb-dot .9s infinite;
      }
      .cb-typing span:nth-child(2) { animation-delay:.15s; }
      .cb-typing span:nth-child(3) { animation-delay:.30s; }
      @keyframes cb-dot {
        0%,60%,100% { transform:translateY(0); }
        30%          { transform:translateY(-5px); }
      }

      /* ── Lead form ── */
      #cb-lead-form {
        background   : var(--cb-gray);
        border-top   : 1px solid #e5e7eb;
        padding      : 12px 14px;
        flex-shrink  : 0;
        animation    : cb-msg-in .25s ease;
      }
      #cb-lead-form p {
        font-size   : 12px;
        color       : var(--cb-muted);
        margin      : 0 0 8px;
        font-family : system-ui, sans-serif;
      }
      .cb-field-row {
        display  : flex;
        gap      : 6px;
        margin-bottom : 6px;
      }
      .cb-field-row input {
        flex          : 1;
        padding       : 8px 10px;
        border        : 1.5px solid #e5e7eb;
        border-radius : 8px;
        font-size     : 13px;
        font-family   : system-ui, sans-serif;
        outline       : none;
        transition    : border-color .2s;
      }
      .cb-field-row input:focus { border-color: var(--cb-primary); }
      #cb-lead-submit {
        width           : 100%;
        padding         : 9px;
        background      : var(--cb-primary);
        color           : #fff;
        border          : none;
        border-radius   : 8px;
        font-size       : 13px;
        font-weight     : 600;
        font-family     : system-ui, sans-serif;
        cursor          : pointer;
        transition      : opacity .2s;
      }
      #cb-lead-submit:hover { opacity:.88; }

      /* ── Input bar ── */
      #cb-input-area {
        display      : flex;
        align-items  : flex-end;
        gap          : 8px;
        padding      : 10px 12px;
        border-top   : 1px solid #e5e7eb;
        flex-shrink  : 0;
        background   : #fff;
      }
      #cb-input {
        flex          : 1;
        min-height    : 38px;
        max-height    : 100px;
        padding       : 8px 12px;
        border        : 1.5px solid #e5e7eb;
        border-radius : 10px;
        font-size     : 13.5px;
        font-family   : system-ui, sans-serif;
        resize        : none;
        outline       : none;
        line-height   : 1.4;
        transition    : border-color .2s;
        overflow-y    : auto;
      }
      #cb-input:focus { border-color: var(--cb-primary); }
      #cb-input::placeholder { color:#aaa; }

      #cb-send {
        width           : 38px;
        height          : 38px;
        flex-shrink     : 0;
        background      : var(--cb-primary);
        border          : none;
        border-radius   : 10px;
        cursor          : pointer;
        display         : flex;
        align-items     : center;
        justify-content : center;
        transition      : opacity .2s, transform .15s;
      }
      #cb-send:hover   { opacity:.85; transform:scale(1.06); }
      #cb-send:active  { transform:scale(.95); }
      #cb-send:disabled { opacity:.4; cursor:default; transform:none; }

      /* ── Powered by ── */
      #cb-powered {
        text-align  : center;
        font-size   : 10.5px;
        color       : #bbb;
        padding     : 4px 0 6px;
        font-family : system-ui, sans-serif;
        flex-shrink : 0;
        background  : #fff;
      }
      #cb-powered a {
        color           : var(--cb-accent);
        text-decoration : none;
        font-weight     : 600;
      }

      /* ── Mobile ── */
      @media (max-width: 480px) {
        #cb-window {
          bottom    : 0 !important;
          right     : 0 !important;
          left      : 0 !important;
          width     : 100% !important;
          max-width : 100% !important;
          height    : 42vh !important;
          border-radius : var(--cb-radius) var(--cb-radius) 0 0;
          transform-origin : bottom center;
        }
        #cb-launcher { bottom: 16px; right: 16px; }
      }
    `;

    const style = document.createElement('style');
    style.id    = 'cb-styles';
    style.textContent = css;
    document.head.appendChild(style);
  }

  // ─── Build DOM ────────────────────────────────────────────────────────────────
  function buildDOM(cfg) {
    // Launcher
    const launcher = document.createElement('button');
    launcher.id    = 'cb-launcher';
    launcher.setAttribute('aria-label', 'Open chat');
    launcher.innerHTML = `
      <svg class="cb-icon-chat" width="26" height="26" viewBox="0 0 24 24" fill="none">
        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"
              stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>
      <svg class="cb-icon-close" width="22" height="22" viewBox="0 0 24 24" fill="none">
        <path d="M18 6L6 18M6 6l12 12" stroke="#fff" stroke-width="2.5"
              stroke-linecap="round" stroke-linejoin="round"/>
      </svg>
      <span id="cb-dot"></span>
    `;

    // Window
    const win   = document.createElement('div');
    win.id      = 'cb-window';
    win.setAttribute('role', 'dialog');
    win.setAttribute('aria-label', `Chat with ${cfg.businessName}`);
    win.innerHTML = `
      <div id="cb-header">
        <div id="cb-avatar">🤖</div>
        <div id="cb-header-text">
          <div id="cb-header-name">${escHtml(cfg.botName || 'ClawBot')} · ${escHtml(cfg.businessName)}</div>
          <div id="cb-header-status">Online — typically replies instantly</div>
        </div>
      </div>
      <div id="cb-messages" role="log" aria-live="polite"></div>
      <div id="cb-input-area">
        <textarea id="cb-input" placeholder="Type a message…" rows="1"
                  aria-label="Your message"></textarea>
        <button id="cb-send" aria-label="Send message" disabled>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
            <path d="M22 2L11 13M22 2L15 22l-4-9-9-4 20-7z"
                  stroke="#fff" stroke-width="2.2"
                  stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
        </button>
      </div>
      <div id="cb-powered">Powered by <a href="https://biz-pilot.ai" target="_blank">Biz-Pilot.ai</a></div>
    `;

    document.body.appendChild(launcher);
    document.body.appendChild(win);

    return { launcher, win };
  }

  // ─── Message helpers ─────────────────────────────────────────────────────────
  function appendMsg(role, text) {
    const msgList = document.getElementById('cb-messages');
    const wrap    = document.createElement('div');
    wrap.className = `cb-msg ${role}`;
    const bubble   = document.createElement('div');
    bubble.className = 'cb-bubble';
    bubble.innerHTML = text.replace(/\n/g, '<br>');
    wrap.appendChild(bubble);
    msgList.appendChild(wrap);
    msgList.scrollTop = msgList.scrollHeight;
    messages.push({ role, text, ts: Date.now() });
    return bubble;
  }

  function showTyping() {
    const msgList = document.getElementById('cb-messages');
    const wrap    = document.createElement('div');
    wrap.className = 'cb-msg bot';
    wrap.id        = 'cb-typing-indicator';
    wrap.innerHTML = `<div class="cb-bubble cb-typing"><span></span><span></span><span></span></div>`;
    msgList.appendChild(wrap);
    msgList.scrollTop = msgList.scrollHeight;
  }

  function removeTyping() {
    document.getElementById('cb-typing-indicator')?.remove();
  }

  function escHtml(str) {
    return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  }

  // ─── Lead capture form ───────────────────────────────────────────────────────
  function showLeadForm() {
    const inputArea = document.getElementById('cb-input-area');
    const powered   = document.getElementById('cb-powered');

    const form = document.createElement('div');
    form.id    = 'cb-lead-form';
    form.innerHTML = `
      <p>To send you more info, what's your name &amp; best contact?</p>
      <div class="cb-field-row">
        <input id="cb-lead-name"  type="text"  placeholder="Your name"  autocomplete="name"/>
        <input id="cb-lead-phone" type="tel"   placeholder="Phone (optional)" autocomplete="tel"/>
      </div>
      <div class="cb-field-row">
        <input id="cb-lead-email" type="email" placeholder="Email address" autocomplete="email"/>
      </div>
      <button id="cb-lead-submit">Send my info →</button>
    `;

    inputArea.parentNode.insertBefore(form, inputArea);

    document.getElementById('cb-lead-submit').addEventListener('click', submitLead);
    ['cb-lead-name','cb-lead-email','cb-lead-phone'].forEach(id => {
      document.getElementById(id)?.addEventListener('keydown', e => {
        if (e.key === 'Enter') submitLead();
      });
    });
  }

  async function submitLead() {
    const name  = document.getElementById('cb-lead-name')?.value.trim();
    const email = document.getElementById('cb-lead-email')?.value.trim();
    const phone = document.getElementById('cb-lead-phone')?.value.trim();

    if (!name || !email) {
      document.getElementById('cb-lead-name').style.borderColor  = name  ? '' : '#ef4444';
      document.getElementById('cb-lead-email').style.borderColor = email ? '' : '#ef4444';
      return;
    }

    leadData     = { name, email, phone };
    leadCaptured = true;

    // Remove form
    document.getElementById('cb-lead-form')?.remove();
    appendMsg('bot', `Thanks ${escHtml(name)}! I've saved your info and someone will follow up shortly. How else can I help you?`);

    // Fire & forget to backend
    try {
      await fetch(`${API_BASE}/api/leads`, {
        method  : 'POST',
        headers : { 'Content-Type': 'application/json' },
        body    : JSON.stringify({ clientId: CLIENT_ID, sessionId, name, email, phone,
                                   messages: messages.slice(0, 10) })
      });
    } catch { /* non-blocking */ }
  }

  // ─── Send message to backend ─────────────────────────────────────────────────
  async function sendMessage(text) {
    if (isTyping || !text.trim()) return;

    const input   = document.getElementById('cb-input');
    const sendBtn = document.getElementById('cb-send');

    appendMsg('user', escHtml(text));
    input.value      = '';
    input.style.height = '';
    sendBtn.disabled = true;
    isTyping         = true;

    // Hide notification dot on first interaction
    document.getElementById('cb-dot')?.remove();

    showTyping();

    try {
      const res = await fetch(`${API_BASE}/api/chat`, {
        method  : 'POST',
        headers : { 'Content-Type': 'application/json' },
        body    : JSON.stringify({
          clientId  : CLIENT_ID,
          sessionId,
          message   : text,
          leadData  : leadCaptured ? leadData : null,
          history   : messages.slice(-10).map(m => ({ role: m.role === 'user' ? 'user' : 'assistant', content: m.text }))
        })
      });

      removeTyping();

      if (!res.ok) throw new Error(`HTTP ${res.status}`);

      // Support both streaming (SSE) and plain JSON
      const contentType = res.headers.get('Content-Type') || '';
      if (contentType.includes('text/event-stream')) {
        await streamResponse(res);
      } else {
        const data = await res.json();
        appendMsg('bot', data.reply || data.message || 'I had trouble responding. Please try again.');
      }

    } catch (err) {
      removeTyping();
      appendMsg('bot', 'Sorry, I\'m having trouble connecting right now. Please try again in a moment.');
      console.warn('[ClawBot]', err);
    }

    isTyping         = false;
    sendBtn.disabled = !input.value.trim();

    // Lead capture trigger
    const botCount = messages.filter(m => m.role === 'bot').length;
    if (!leadCaptured && config.collectLeads && botCount >= config.leadTrigger) {
      showLeadForm();
    }
  }

  // Streaming SSE response handler
  async function streamResponse(res) {
    const bubble  = appendMsg('bot', '').parentElement.querySelector('.cb-bubble');
    const reader  = res.body.getReader();
    const decoder = new TextDecoder();
    let   full    = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = decoder.decode(value, { stream: true });
      for (const line of chunk.split('\n')) {
        if (!line.startsWith('data: ')) continue;
        const raw = line.slice(6).trim();
        if (raw === '[DONE]') break;
        try {
          const json = JSON.parse(raw);
          const delta = json.choices?.[0]?.delta?.content || json.delta || '';
          full += delta;
          bubble.innerHTML = full.replace(/\n/g, '<br>');
          document.getElementById('cb-messages').scrollTop = 9999;
        } catch { /* malformed chunk */ }
      }
    }
    messages[messages.length - 1].text = full; // update stored message
  }

  // ─── Open / close ─────────────────────────────────────────────────────────────
  function openChat() {
    isOpen = true;
    document.getElementById('cb-launcher').classList.add('open');
    document.getElementById('cb-window').classList.add('open');
    document.getElementById('cb-launcher').setAttribute('aria-label', 'Close chat');
    document.getElementById('cb-input')?.focus();
  }

  function closeChat() {
    isOpen = false;
    document.getElementById('cb-launcher').classList.remove('open');
    document.getElementById('cb-window').classList.remove('open');
    document.getElementById('cb-launcher').setAttribute('aria-label', 'Open chat');
  }

  // ─── Input auto-resize + send on Enter ───────────────────────────────────────
  function bindInput() {
    const input   = document.getElementById('cb-input');
    const sendBtn = document.getElementById('cb-send');

    input.addEventListener('input', () => {
      input.style.height = 'auto';
      input.style.height = Math.min(input.scrollHeight, 100) + 'px';
      sendBtn.disabled   = !input.value.trim();
    });

    input.addEventListener('keydown', e => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        if (!sendBtn.disabled) sendMessage(input.value);
      }
    });

    sendBtn.addEventListener('click', () => {
      const val = input.value.trim();
      if (val) sendMessage(val);
    });
  }

  // ─── Transfer handlers (Agentic Warm Transfer) ───────────────────────────────
  async function initTransfer() {
    // Check if transfer is enabled in config
    if (!config.transferEnabled) return;

    // If phone is collected, offer transfer
    if (leadData.phone) {
      appendMsg('bot', `Would you like to speak with a human agent? I can arrange a warm transfer.`);
      // Add quick action buttons for transfer
      appendMsg('bot', `<button onclick="window.__cbTransferRequest=true;">Yes, transfer me</button>`);
    }
  }

  function requestTransfer() {
    const phone = leadData.phone;
    if (!phone) {
      appendMsg('bot', 'I need your phone number first to arrange a transfer. Can you share it?');
      showLeadForm();
      return;
    }

    // Show typing during agent consultation
    showTyping();

    // Agentic Warm Transfer: Consult with agent first
    fetch(`${API_BASE}/api/transfer/request`, {
      method  : 'POST',
      headers : { 'Content-Type': 'application/json' },
      body    : JSON.stringify({
        clientId : CLIENT_ID,
        sessionId,
        phone,
        leadData,
        context  : messages.slice(-5).map(m => ({ role: m.role, content: m.text }))
      })
    })
    .then(res => res.json())
    .then(data => {
      removeTyping();
      if (data.bridged) {
        appendMsg('bot', `I've connected you with ${data.agentName}. ${data.agentGreeting}`);
      } else {
        appendMsg('bot', `I consulted with ${data.agentName}. They'll be with you shortly.`);
        // Trigger bridging after brief delay
        setTimeout(() => {
          appendMsg('bot', `Connecting you now...`);
          // Bridge call logic here (e.g., Twilio bridge)
        }, 1500);
      }
    })
    .catch(() => {
      removeTyping();
      appendMsg('bot', 'I\'m having trouble connecting to an agent right now. Please try again.');
    });
  }

  // Expose transfer request globally for button click
  window.__cbRequestTransfer = requestTransfer;

  // ─── Bootstrap ───────────────────────────────────────────────────────────────
  async function init() {
    await loadConfig();
    injectStyles(config);
    const { launcher } = buildDOM(config);

    launcher.addEventListener('click', () => isOpen ? closeChat() : openChat());

    // Close on Escape
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && isOpen) closeChat();
    });

    bindInput();

    // Post greeting after short delay
    setTimeout(() => {
      appendMsg('bot', config.greeting || `Hi! How can I help you today?`);
      // Check for transfer eligibility
      setTimeout(initTransfer, 1000);
    }, 600);
  }

  // Wait for DOM
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})();
