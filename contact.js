// The form for advertisers: a window over the game that asks for an email.
(function (root) {
  'use strict';

  const validEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value) && value.length <= 254;

  // What happens to a request: {email, company, slot}, where slot is the chosen space and
  // travels in a hidden field. Nothing for now: it is neither sent
  // nor stored. This is the place to save it once there is a database.
  function deliver() {}

  // Elements come from index.html.
  function create(doc) {
    const $ = (id) => doc.getElementById(id);
    const box = $('ad-modal'), form = $('ad-form'), email = $('ad-email'), company = $('ad-company');
    const status = $('ad-status'), cancel = $('ad-close'), slot = $('ad-slot');
    let sent = null; // called after a request is accepted

    function open(chosen, { focus = true, onSend = null } = {}) {
      form.reset();
      slot.value = chosen;
      sent = onSend;
      status.textContent = '';
      box.hidden = false;
      if (focus) email.focus();
    }

    function close() {
      if (box.hidden) return;
      box.hidden = true;
      if (doc.activeElement) doc.activeElement.blur();
      root.scrollTo(0, 0);
    }

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const data = { email: email.value.trim(), company: company.value.trim(), slot: slot.value };
      if (!validEmail(data.email)) {
        const warning = 'PLEASE ENTER A VALID EMAIL.';
        status.textContent = root.I18n ? root.I18n.message(warning) : warning;
        return;
      }
      deliver(data);
      close();
      if (sent) sent();
    });
    cancel.addEventListener('click', close);
    // The game must not react to what is typed or pressed here.
    for (const type of ['keydown', 'keyup']) {
      root.addEventListener(type, (e) => {
        if (box.hidden) return;
        e.stopImmediatePropagation();
        if (type === 'keydown' && e.key === 'Escape') close();
      }, true);
    }
    for (const type of ['pointerdown', 'pointermove', 'pointerup', 'wheel', 'contextmenu']) {
      box.addEventListener(type, (e) => e.stopPropagation());
    }

    return { open, close, isOpen: () => !box.hidden };
  }

  const api = { create, validEmail };
  if (typeof module !== 'undefined') module.exports = api;
  else root.Contact = api;
})(this);
