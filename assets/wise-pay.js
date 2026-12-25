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
 *   VaporWisePay.received()                    // the shop's mailbox has Wise's "money sent" email for this bill
 *
 * The shop switches Wise on or off in the backoffice (Settings). This file asks the backend each time an
 * order is shown; until the answer is "on", customers see only the QR, exactly as without this file.
 */
(function () {
  'use strict';

  // The main backend holds the switch for every page (same rule as the maintenance check)
  var HOST = location.hostname;
  var BASE = (HOST.indexOf('vapro-ai-admin') !== -1 || HOST === 'localhost' || HOST === '127.0.0.1') ? '' : 'https://vapro-ai-admin.onrender.com';

  // Shop bank account (Krungsri). Wise asks for the recipient address in separate fields.
  // Wise emails the receipt to `email`; the backoffice reads that mailbox to see the payment.
  var ACCOUNT = {
    email: 'vaporth223@gmail.com',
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
    + '.vwp-box{display:none;background:#fff;border:1px solid #e2e8f0;border-radius:18px;padding:16px 12px;margin-bottom:16px;text-align:left}'
    + '.vwp-h{display:flex;align-items:center;gap:8px;font-size:14px;font-weight:800;color:#0f172a;margin:18px 0 8px;line-height:1.35}'
    + '.vwp-h:first-child{margin-top:0}'
    + '.vwp-n{flex:none;width:22px;height:22px;border-radius:50%;background:#0f172a;color:#fff;font-size:12px;line-height:22px;text-align:center}'
    + '.vwp-sub{font-size:13px;color:#475569;line-height:1.5;margin:0 0 8px}'
    + '.vwp-hint{font-size:12.5px;color:#475569;line-height:1.45;margin-top:2px}'
    + '.vwp-got{background:#f0fdf4;border:1px solid #86efac;border-radius:12px;padding:12px;margin-bottom:14px;font-size:13.5px;line-height:1.5;color:#166534}'
    + '.vwp-got b{display:block;font-size:15px}'
    + '.vwp-row{display:flex;align-items:center;gap:8px;padding:10px;border:1px solid #e2e8f0;border-radius:12px;margin-bottom:8px;background:#f8fafc}'
    + '.vwp-row .vwp-grow{flex:1;min-width:0}'
    + '.vwp-k{font-size:12.5px;font-weight:700;color:#475569}'
    + '.vwp-v{font-size:15px;line-height:1.35;font-weight:800;color:#0f172a;overflow-wrap:anywhere;word-break:normal}'
    + '.vwp-copy{flex:none;border:1px solid #cbd5e1;background:#fff;color:#0f172a;border-radius:9px;padding:0 10px;min-height:44px;font-size:13px;font-weight:800;cursor:pointer;font-family:inherit}'
    + '.vwp-copy.done{background:#dcfce7;border-color:#86efac;color:#166534}'
    + '.vwp-note{font-size:12.5px;color:#64748b;line-height:1.55;text-align:center}'
    + '.vwp-send{width:100%;margin-top:6px;border:none;border-radius:14px;padding:14px;font-size:14.5px;font-weight:800;color:#fff;background:#06c755;cursor:pointer;font-family:inherit}'
    + '.vwp-send-note{font-size:12.5px;color:#166534;background:#f0fdf4;border:1px solid #bbf7d0;border-radius:12px;padding:10px 12px;margin-top:6px;line-height:1.5;text-align:center;font-weight:600}';

  var state = { enabled: false, mounted: false, orderId: '', amount: 0, mode: 'qr', picked: false, received: false, opts: null, hidden: [], instructionQr: '' };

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

  // One box of the Wise form: its label there, the value, and what the Copy button puts on the clipboard
  function row(label, value, hint, copy) {
    return '<div class="vwp-row"><div class="vwp-grow"><div class="vwp-k">' + esc(label) + '</div><div class="vwp-v">' + esc(value).replace('@', '<wbr>@') + '</div>'
      + (hint ? '<div class="vwp-hint">' + esc(hint) + '</div>' : '') + '</div>'
      + '<button type="button" class="vwp-copy" aria-label="Copy ' + esc(label) + '" data-copy="' + esc(copy || value) + '">Copy</button></div>';
  }

  function head(n, title) {
    return '<div class="vwp-h"><span class="vwp-n">' + n + '</span>' + esc(title) + '</div>';
  }

  function render() {
    var box = document.getElementById('vwp-box');
    if (!box) return;
    var amount = Number(state.amount) || 0;
    var contact = state.opts && state.opts.contact;
    box.innerHTML = ''
      + (state.received
        ? '<div class="vwp-got" role="status"><b>We can see your Wise transfer</b>No need to pay again. We will confirm your order as soon as the money reaches our bank.</div>'
        : '')
      + head(1, 'Enter the amount')
      + row('Recipient gets', amount.toLocaleString('en-US') + ' THB', 'Choose THB. Must be this exact amount.', String(amount))
      + head(2, 'Add the recipient')
      + '<div class="vwp-sub">Choose <b>Thai bank account</b>, then fill in the form in this order.</div>'
      + row('Their email', ACCOUNT.email, 'Please fill this in, so we get your receipt right away.')
      + row('Full name of the account holder', ACCOUNT.name)
      + row('Bank name', ACCOUNT.bank, 'Pick it from the list. It starts with "Bank of Ayudhya".', 'Bank of Ayudhya')
      + row('Account number', ACCOUNT.number)
      + row('State / City', ACCOUNT.city)
      + row('Address', ACCOUNT.address)
      + row('Postcode', ACCOUNT.postcode)
      + head(3, 'Add your order number')
      + row('Reference', state.orderId)
      + head(4, 'Pay, then show us the receipt')
      + (typeof contact === 'function'
        ? '<button type="button" class="vwp-send" id="vwp-send">Send your Wise receipt in LINE chat</button>'
        : '<div class="vwp-send-note">Send a screenshot of your Wise receipt in the LINE chat where you got this link.</div>')
      + '<div class="vwp-note" style="margin-top:10px">We confirm your order in LINE as soon as the money arrives. Paying us again? Wise saves us as a recipient, so next time you only enter the amount and reference.</div>';
  }

  // A customer who already sent money keeps seeing the Wise tab even if the shop has just switched it off
  function isOn() { return state.enabled || state.received; }

  function startMode() { return state.opts.defaultMode ? state.opts.defaultMode() : 'qr'; }

  var asking = 0;
  function askShop(triesLeft) {
    var ask = ++asking;
    function again() {
      if (triesLeft > 0) setTimeout(function () { if (ask === asking) askShop(triesLeft - 1); }, 3000);
    }
    fetch(BASE + '/api/selfservice/store-config', { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        if (ask !== asking) return;
        if (!d || typeof d.wisePaymentEnabled !== 'boolean') return again(); // the server is still starting
        state.enabled = d.wisePaymentEnabled;
        setMode(state.picked || state.received ? state.mode : startMode());
      })
      .catch(function () { if (ask === asking) again(); });
  }

  function setMode(mode) {
    state.mode = mode === 'wise' && isOn() ? 'wise' : 'qr';
    var bar = document.getElementById('vwp-tabs');
    if (bar) bar.style.display = isOn() ? '' : 'none';
    var qr = state.mode === 'qr';
    var tabs = document.querySelectorAll('.vwp-tab');
    for (var i = 0; i < tabs.length; i++) tabs[i].classList.toggle('active', tabs[i].getAttribute('data-mode') === state.mode);
    for (var j = 0; j < state.hidden.length; j++) state.hidden[j].style.display = qr ? '' : 'none';
    var box = document.getElementById('vwp-box');
    if (box) box.style.display = qr ? 'none' : 'block';
    var instr = state.opts && state.opts.instruction;
    if (instr) instr.textContent = qr ? (state.instructionQr || TEXT.qrInstruction) : TEXT.wiseInstruction;
  }

  function mount(opts) {
    if (state.mounted || !opts || !opts.anchor) return;
    state.mounted = true;
    state.opts = opts;
    state.hidden = (opts.hide || []).filter(Boolean);
    state.instructionQr = opts.instruction ? opts.instruction.textContent : '';

    var style = document.createElement('style');
    style.id = 'vwp-style';
    style.textContent = CSS;
    document.head.appendChild(style);

    opts.anchor.insertAdjacentHTML('beforebegin',
      '<div class="vwp-tabs" id="vwp-tabs" role="tablist" style="display:none">'
      + '<button type="button" class="vwp-tab active" data-mode="qr" role="tab">Scan QR<small>Thai bank apps</small></button>'
      + '<button type="button" class="vwp-tab" data-mode="wise" role="tab">Wise / Revolut<small>Foreign cards &amp; apps</small></button>'
      + '</div>');
    opts.anchor.insertAdjacentHTML('afterend', '<div class="vwp-box" id="vwp-box"></div>');

    document.getElementById('vwp-tabs').addEventListener('click', function (e) {
      var tab = e.target.closest('.vwp-tab');
      if (tab) { state.picked = true; setMode(tab.getAttribute('data-mode')); }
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
    if (newOrder) { state.received = false; state.picked = false; }
    if (info && info.amount != null) state.amount = Number(info.amount) || 0;
    render();
    setMode(newOrder ? startMode() : state.mode);
    askShop(3);
  }

  function received() {
    if (!state.mounted || state.received) return;
    state.received = true;
    render();
    setMode('wise');
  }

  window.VaporWisePay = { mount: mount, update: update, setMode: setMode, received: received, isOn: isOn, mode: function () { return state.mode; } };
})();
