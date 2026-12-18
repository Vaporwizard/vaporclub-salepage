/*
 * Wise / Revolut payment option for the payment sheet (index.html) and the bill page (bill.html).
 *
 * Foreign customers cannot pay the Thai PromptPay QR, so they send THB with Wise or Revolut to the
 * shop's bank account and send the Wise receipt to the shop in LINE; an admin checks the bank app and
 * confirms the order by hand (the backoffice records it as a Wise payment).
 *
 * The QR tab keeps the existing QR, slip upload and automatic slip check exactly as before: this file
 * only shows or hides those elements.
 *
 * Usage:
 *   VaporWisePay.mount({ anchor, hide, instruction, contact, defaultMode })
 *   VaporWisePay.update({ orderId, amount })   // after every (re)render of the order
 */
(function () {
  'use strict';

  // Default for pages that do not say otherwise. Off for now (shop's choice, 2026-12-18): the Wise tab
  // shows "Coming soon" and every bill starts on the QR tab. A page can pass mount({ enabled: true })
  // to show the bank details (bill.html does, so the shop can test Wise through admin payment links).
  var WISE_ENABLED = false;

  // Shop bank account (Krungsri). Wise asks for the recipient address in separate fields.
  var ACCOUNT = {
    name: 'WATSAYAPHON THANATPRICHAROEN',
    bank: 'Bank of Ayudhya (Krungsri)',
    number: '0259082206',
    address: '42/2 Soi 2, Ratchiangsaen Road, Hai Ya, Mueang',
    city: 'Chiang Mai',
    postcode: '50100'
  };

  var TEXT = {
    qrInstruction: 'Open your banking app and scan to pay the exact amount.',
    wiseInstruction: 'Send the exact amount in Thai Baht with Wise or Revolut.'
  };

  var CSS = ''
    + '.vwp-tabs{display:flex;gap:6px;background:#f1f5f9;border:1px solid #e2e8f0;border-radius:14px;padding:4px;margin:0 0 14px}'
    + '.vwp-tab{flex:1;border:none;background:transparent;border-radius:10px;padding:10px 6px;font-size:13px;font-weight:800;color:#64748b;cursor:pointer;line-height:1.25;font-family:inherit}'
    + '.vwp-tab small{display:block;font-size:10.5px;font-weight:600;opacity:.85;margin-top:2px}'
    + '.vwp-tab.active{background:#fff;color:#0f172a;box-shadow:0 1px 4px rgba(15,23,42,.12)}'
    + '.vwp-box{display:none;background:#fff;border:1px solid #e2e8f0;border-radius:18px;padding:16px;margin-bottom:16px;text-align:left}'
    + '.vwp-steps{margin:0 0 12px;padding-left:18px;font-size:12.5px;color:#334155;line-height:1.6}'
    + '.vwp-steps b{color:#0f172a}'
    + '.vwp-plain{border:1px solid #e2e8f0;border-radius:12px;padding:4px 12px;margin-bottom:8px}'
    + '.vwp-plain div{display:flex;justify-content:space-between;gap:10px;padding:7px 0;font-size:12.5px;color:#64748b}'
    + '.vwp-plain div+div{border-top:1px dashed #e2e8f0}'
    + '.vwp-plain b{color:#0f172a;text-align:right}'
    + '.vwp-row{display:flex;align-items:center;gap:10px;padding:10px 12px;border:1px solid #e2e8f0;border-radius:12px;margin-bottom:8px;background:#f8fafc}'
    + '.vwp-row .vwp-grow{flex:1;min-width:0}'
    + '.vwp-k{font-size:10.5px;font-weight:700;color:#64748b;text-transform:uppercase;letter-spacing:.3px}'
    + '.vwp-v{font-size:14px;font-weight:800;color:#0f172a;overflow-wrap:anywhere;word-break:normal}'
    + '.vwp-copy{flex:none;border:1px solid #cbd5e1;background:#fff;color:#0f172a;border-radius:9px;padding:7px 12px;font-size:12px;font-weight:800;cursor:pointer;font-family:inherit}'
    + '.vwp-copy.done{background:#dcfce7;border-color:#86efac;color:#166534}'
    + '.vwp-note{font-size:11.5px;color:#64748b;line-height:1.55;text-align:center}'
    + '.vwp-send{width:100%;margin-top:6px;border:none;border-radius:14px;padding:14px;font-size:14.5px;font-weight:800;color:#fff;background:#06c755;cursor:pointer;font-family:inherit}'
    + '.vwp-soon{text-align:center;padding:18px 6px 10px}'
    + '.vwp-soon-badge{display:inline-block;background:#0f172a;color:#fff;font-size:11px;font-weight:800;letter-spacing:2px;padding:4px 12px;border-radius:999px;margin-bottom:10px}'
    + '.vwp-soon-title{font-size:15px;font-weight:800;color:#0f172a;margin-bottom:6px}'
    + '.vwp-send-note{font-size:12.5px;color:#166534;background:#f0fdf4;border:1px solid #bbf7d0;border-radius:12px;padding:10px 12px;margin-top:6px;line-height:1.5;text-align:center;font-weight:600}';

  var state = { enabled: WISE_ENABLED, mounted: false, orderId: '', amount: 0, mode: 'qr', opts: null, hidden: [], instructionQr: '' };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function copyText(text, btn) {
    function done() {
      btn.textContent = 'Copied';
      btn.classList.add('done');
      setTimeout(function () { btn.textContent = 'Copy'; btn.classList.remove('done'); }, 1500);
    }
    function fallback() {
      var t = document.createElement('textarea');
      t.value = text;
      t.setAttribute('readonly', '');
      t.style.position = 'fixed';
      t.style.opacity = '0';
      document.body.appendChild(t);
      t.select();
      try { document.execCommand('copy'); done(); } catch (e) {}
      t.remove();
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, fallback);
    } else {
      fallback();
    }
  }

  function row(label, value) {
    return '<div class="vwp-row"><div class="vwp-grow"><div class="vwp-k">' + esc(label) + '</div><div class="vwp-v">' + esc(value) + '</div></div>'
      + '<button type="button" class="vwp-copy" data-copy="' + esc(value) + '">Copy</button></div>';
  }

  function render() {
    var box = document.getElementById('vwp-box');
    if (!box) return;
    if (!state.enabled) {
      box.innerHTML = ''
        + '<div class="vwp-soon">'
        + '<div class="vwp-soon-badge">SOON</div>'
        + '<div class="vwp-soon-title">Wise / Revolut payment is coming soon</div>'
        + '<div class="vwp-note">For now, please pay by scanning the QR code with a Thai banking app.</div>'
        + '</div>';
      return;
    }
    var amount = Number(state.amount) || 0;
    var contact = state.opts && state.opts.contact;
    box.innerHTML = ''
      + '<ol class="vwp-steps">'
      + '<li>In Wise (or Revolut), tap <b>Send</b> and choose <b>THB</b>.</li>'
      + '<li>Choose <b>"Recipient gets"</b> and enter the exact amount below.</li>'
      + '<li>Add a Thai bank account recipient using the details below.</li>'
      + '<li>Put your <b>order number</b> in the reference.</li>'
      + '</ol>'
      + '<div class="vwp-plain">'
      + '<div><span>Recipient gets</span><b>' + esc(amount.toLocaleString('en-US')) + ' THB</b></div>'
      + '<div><span>Bank (pick from list)</span><b>' + esc(ACCOUNT.bank) + '</b></div>'
      + '<div><span>City / Postcode</span><b>' + esc(ACCOUNT.city + ', ' + ACCOUNT.postcode) + '</b></div>'
      + '</div>'
      + row('Account holder name', ACCOUNT.name)
      + row('Account number', ACCOUNT.number)
      + row('Address', ACCOUNT.address)
      + row('Reference (order number)', state.orderId)
      + '<div class="vwp-note" style="margin:2px 0 10px">Paying us again? Wise saves us as a recipient, so next time you only enter the amount and reference.</div>'
      + (typeof contact === 'function'
        ? '<button type="button" class="vwp-send" id="vwp-send">Paid? Send your Wise receipt in LINE chat</button>'
        : '<div class="vwp-send-note">Paid? Send a screenshot of your Wise receipt in the LINE chat where you got this link.</div>')
      + '<div class="vwp-note" style="margin-top:10px">We check every Wise payment by hand and confirm your order in LINE as soon as the money arrives.</div>';
  }

  function setMode(mode) {
    state.mode = mode === 'wise' ? 'wise' : 'qr';
    var qr = state.mode === 'qr';
    var tabs = document.querySelectorAll('.vwp-tab');
    for (var i = 0; i < tabs.length; i++) tabs[i].classList.toggle('active', tabs[i].getAttribute('data-mode') === state.mode);
    for (var j = 0; j < state.hidden.length; j++) state.hidden[j].style.display = qr ? '' : 'none';
    var box = document.getElementById('vwp-box');
    if (box) box.style.display = qr ? 'none' : 'block';
    var instr = state.opts && state.opts.instruction;
    if (instr) instr.textContent = qr || !state.enabled ? (state.instructionQr || TEXT.qrInstruction) : TEXT.wiseInstruction;
  }

  function mount(opts) {
    if (state.mounted || !opts || !opts.anchor) return;
    state.mounted = true;
    state.opts = opts;
    state.enabled = typeof opts.enabled === 'boolean' ? opts.enabled : WISE_ENABLED;
    state.hidden = (opts.hide || []).filter(Boolean);
    state.instructionQr = opts.instruction ? opts.instruction.textContent : '';

    var style = document.createElement('style');
    style.id = 'vwp-style';
    style.textContent = CSS;
    document.head.appendChild(style);

    opts.anchor.insertAdjacentHTML('beforebegin',
      '<div class="vwp-tabs" id="vwp-tabs" role="tablist">'
      + '<button type="button" class="vwp-tab active" data-mode="qr" role="tab">Scan QR<small>Thai bank apps</small></button>'
      + '<button type="button" class="vwp-tab" data-mode="wise" role="tab">Wise / Revolut<small>' + (state.enabled ? 'Foreign cards &amp; apps' : 'Coming soon') + '</small></button>'
      + '</div>');
    opts.anchor.insertAdjacentHTML('afterend', '<div class="vwp-box" id="vwp-box"></div>');

    document.getElementById('vwp-tabs').addEventListener('click', function (e) {
      var tab = e.target.closest('.vwp-tab');
      if (tab) setMode(tab.getAttribute('data-mode'));
    });
    document.getElementById('vwp-box').addEventListener('click', function (e) {
      var cp = e.target.closest('.vwp-copy');
      if (cp) return copyText(cp.getAttribute('data-copy'), cp);
      if (e.target.closest('#vwp-send') && typeof opts.contact === 'function') opts.contact();
    });
    render();
  }

  // Called after every render of an order: refresh the amount/reference and pick the starting tab
  function update(info) {
    if (!state.mounted) return;
    var newOrder = info && info.orderId && info.orderId !== state.orderId;
    state.orderId = (info && info.orderId) || state.orderId;
    if (info && info.amount != null) state.amount = Number(info.amount) || 0;
    render();
    if (newOrder) {
      var start = state.enabled && state.opts.defaultMode ? state.opts.defaultMode() : 'qr';
      setMode(start);
    } else {
      setMode(state.mode);
    }
  }

  window.VaporWisePay = { mount: mount, update: update, setMode: setMode };
})();
