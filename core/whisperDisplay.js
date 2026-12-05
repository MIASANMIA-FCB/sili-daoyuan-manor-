// The card folds UpdateVariable and omits it from later context. Some Markdown renderers
// escape unknown tags into literal text inside that fold. Conceal only that rendered span.
// Never edit the host's raw message, JSONPatch, swipe collection or the user's draft.
export function installWhisperDisplay(doc) {
  let style = doc.getElementById('dy-manor-whisper-style');
  if (!style) {
    style = doc.createElement('style');
    style.id = 'dy-manor-whisper-style';
    style.textContent =
      'manorwhisper, manor-whisper, manorprofile, manor-profile, manorevent, manor-event, manormarket, manor-market { display: none !important; }\n[data-dy-whisper-fragment] { display:none !important; }';
    doc.head.appendChild(style);
  }
  const selector = '.mes[is_user="false"] .mes_text, .mvu-update-loading, .mvu-update-done';
  function hideEscaped(box) {
    if (!/<(?:manor-?whisper|manor-?profile|manor-?event|manor-?market)\s*>/i.test(box.textContent)) return;
    const walker = doc.createTreeWalker(box, 4),
      parts = [];
    let node,
      text = '';
    while ((node = walker.nextNode())) {
      if (
        !node.data ||
        node.parentElement?.closest(
          'style,script,manorwhisper,manor-whisper,manorprofile,manor-profile,manorevent,manor-event,manormarket,manor-market',
        )
      )
        continue;
      parts.push([node, text.length]);
      text += node.data;
    }
    for (const match of [
      ...text.matchAll(/<(manor-?(?:whisper|profile|event|market))\s*>[\s\S]*?(?:<\/\1\s*>|$)/gi),
    ].reverse()) {
      const start = match.index,
        end = start + match[0].length;
      for (const [part, pos] of parts) {
        const a = Math.max(0, start - pos),
          b = Math.min(part.length, end - pos);
        if (a >= b || part.parentElement?.closest('[data-dy-whisper-fragment]')) continue;
        // Keep the opening delimiter in the text stream so appended chunks, including
        // a split closing delimiter, stay hidden. Preserve the surrounding markup.
        const range = doc.createRange();
        range.setStart(part, a);
        range.setEnd(part, b);
        const span = doc.createElement('span');
        span.hidden = true;
        span.dataset.dyWhisperFragment = '';
        range.surroundContents(span);
      }
    }
  }
  doc.querySelectorAll(selector).forEach(hideEscaped);
  const observer = new MutationObserver((records) => {
    const boxes = new Set();
    for (const r of records) {
      const parent = r.target.nodeType === 1 ? r.target : r.target.parentElement;
      const box = parent?.closest(selector);
      if (box) boxes.add(box);
      for (const n of r.addedNodes)
        if (n.nodeType === 1) {
          if (n.matches(selector)) boxes.add(n);
          n.querySelectorAll(selector).forEach((el) => boxes.add(el));
        }
    }
    boxes.forEach(hideEscaped);
  });
  observer.observe(doc.body, { childList: true, characterData: true, subtree: true });
  return () => observer.disconnect();
}
