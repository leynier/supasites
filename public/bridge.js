/*
 * SupaSites iframe bridge.
 *
 * Injected by /raw/<slug> right before </body>. Runs inside the sandboxed page
 * (opaque origin, no allow-same-origin) and talks to the viewer (/p/<slug>)
 * only with postMessage.
 *
 * iframe -> viewer (target origin "*"):
 *   { type: "supasites:ready" }                        once, when installed
 *   { type: "supasites:selection", exact, prefix, suffix }
 *   { type: "supasites:clear" }                        selection became empty
 *   { type: "supasites:anchor-click", id }             a highlight was clicked
 * viewer -> iframe (only from window.parent):
 *   { type: "supasites:highlight", anchors: [{ id, exact, prefix, suffix }] }
 *   { type: "supasites:focus", id }
 *
 * Text quotes are computed on one string built from the document's text nodes
 * with whitespace runs collapsed to a single space, so the quote a reader
 * selects is found again by the highlighter.
 *
 * Plain ES2018, no dependencies. Must never break the host page.
 */
(function () {
  "use strict";

  if (typeof window === "undefined" || typeof document === "undefined") return;
  if (window.__supasitesBridge) return;
  try {
    window.__supasitesBridge = true;
  } catch (e) {
    log(e);
    return;
  }

  var parentWin = null;
  try {
    if (window.parent && window.parent !== window) parentWin = window.parent;
  } catch (e) {
    log(e);
    parentWin = null;
  }
  // Not framed: nothing to talk to.
  if (!parentWin) return;

  var TYPE_PREFIX = "supasites:";
  var ATTR = "data-supasites-id";
  var MARK_SELECTOR = "mark[" + ATTR + "]";
  var STYLE_ID = "supasites-bridge-style";
  var FLASH_CLASS = "supasites-flash";
  var HTML_NS = "http://www.w3.org/1999/xhtml";
  var SVG_NS = "http://www.w3.org/2000/svg";
  var CONTEXT = 32; // prefix and suffix length
  var MAX_EXACT = 1000; // cap on the quote sent to the viewer
  var MAX_RAW_SELECTION = 20 * MAX_EXACT; // raw characters read for one selection
  var WINDOW = 1024; // raw characters read around a selection for its context
  var DEBOUNCE_MS = 250;
  var QUICK_MS = 30;
  var FLASH_MS = 1200;
  var MAX_ANCHORS = 500;
  var MAX_OCCURRENCES = 5000;
  var STRIP_MIN = 8; // shortest quote matched with all whitespace ignored
  var RETRY_MS = [600, 2500]; // re-try missing anchors on pages that render late

  var SHOW_ELEMENT_AND_TEXT = 0x1 | 0x4;
  var FILTER_ACCEPT = 1;
  var FILTER_REJECT = 2;

  // Elements whose text is never part of the readable page.
  var SKIP = new Set([
    "script",
    "style",
    "noscript",
    "template",
    "textarea",
    "select",
    "iframe",
  ]);
  var SVG_SKIP = new Set(["title", "desc"]);
  // Block-level boundaries get a virtual "\n" in the text string when the
  // source has no whitespace there, so "<p>a</p><p>b</p>" reads "a b".
  var BLOCK = new Set([
    "address", "article", "aside", "blockquote", "br", "caption", "dd",
    "details", "dialog", "div", "dl", "dt", "fieldset", "figcaption", "figure",
    "footer", "form", "h1", "h2", "h3", "h4", "h5", "h6", "header", "hgroup",
    "hr", "legend", "li", "main", "nav", "ol", "p", "pre", "section",
    "summary", "table", "tbody", "td", "tfoot", "th", "thead", "tr", "ul",
  ]);

  var CSS =
    "mark[" + ATTR + "]{background-color:rgba(250,204,21,.35)!important;" +
    "color:inherit!important;border-radius:2px;cursor:pointer;" +
    "padding:0!important;margin:0!important;" +
    "-webkit-box-decoration-break:clone;box-decoration-break:clone;" +
    "transition:background-color .2s ease,box-shadow .2s ease}" +
    "mark[" + ATTR + "]:hover{background-color:rgba(250,204,21,.55)!important}" +
    "mark[" + ATTR + "]." + FLASH_CLASS +
    "{background-color:rgba(250,204,21,.85)!important;" +
    "box-shadow:0 0 0 2px rgba(250,204,21,.45)}";

  var own = new Set(); // every <mark> this bridge created, in creation order
  var splits = []; // [{ node, parts }] text nodes split by wrapping
  var flashTimer = 0;
  var flashed = [];
  var started = false;
  var pendingAnchors = null;
  var pendingFocus = null;
  var current = { key: null, anchors: [], text: null, missing: 0 };
  var retryTimers = [];
  var checkTimer = 0;
  var forceNext = false;
  var hasSelection = false;
  var lastKey = null;

  function log(err) {
    try {
      if (window.console && typeof console.debug === "function") {
        console.debug("[supasites bridge]", err);
      }
    } catch (e) {
      void e; // logging must never throw
    }
  }

  function post(msg) {
    try {
      parentWin.postMessage(msg, "*");
    } catch (e) {
      log(e);
    }
  }

  function root() {
    return document.body || document.documentElement;
  }

  function lname(el) {
    return String(el.localName || el.nodeName || "").toLowerCase();
  }

  function isHigh(code) {
    return code >= 0xd800 && code <= 0xdbff;
  }

  function isLow(code) {
    return code >= 0xdc00 && code <= 0xdfff;
  }

  // ---------------------------------------------------------------------------
  // Text index: one string from the document's text nodes, plus a map back.

  function isSkipped(el, skipOwn) {
    var name = lname(el);
    if (SKIP.has(name)) return true;
    if (el.namespaceURI === SVG_NS && SVG_SKIP.has(name)) return true;
    if (skipOwn && own.has(el)) return true;
    return false;
  }

  function buildIndex(skipOwn) {
    var nodes = [];
    var starts = [];
    var lens = [];
    var parts = [];
    var lookup = new Map();
    var r = root();
    if (!r) return { text: "", nodes: nodes, starts: starts, lens: lens, lookup: lookup };
    var walker = document.createTreeWalker(r, SHOW_ELEMENT_AND_TEXT, {
      acceptNode: function (node) {
        return node.nodeType === 1 && isSkipped(node, skipOwn) ? FILTER_REJECT : FILTER_ACCEPT;
      },
    });
    var pos = 0;
    var pendingBreak = false;
    var lastWs = true;
    var node;
    while ((node = walker.nextNode())) {
      if (node.nodeType === 1) {
        if (BLOCK.has(lname(node))) pendingBreak = true;
        continue;
      }
      if (node.nodeType !== 3) continue;
      var data = node.data;
      if (!data) continue;
      if (pendingBreak && pos > 0 && !lastWs && !/^\s/.test(data)) {
        parts.push("\n");
        pos += 1;
      }
      pendingBreak = false;
      lookup.set(node, nodes.length);
      nodes.push(node);
      starts.push(pos);
      lens.push(data.length);
      parts.push(data);
      pos += data.length;
      lastWs = /\s$/.test(data);
    }
    return { text: parts.join(""), nodes: nodes, starts: starts, lens: lens, lookup: lookup };
  }

  // Index of the last entry <= value in a sorted array, or -1.
  function lastAtOrBefore(arr, value) {
    var lo = 0;
    var hi = arr.length - 1;
    var ans = -1;
    while (lo <= hi) {
      var mid = (lo + hi) >> 1;
      if (arr[mid] <= value) {
        ans = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    return ans;
  }

  // A whitespace-normalized view of a string: runs of whitespace become one
  // space (or nothing when strip is true), with a map back to raw offsets.
  function makeView(str, strip) {
    var re = /\s+/g;
    var out = [];
    var nStarts = [];
    var rStarts = [];
    var n = 0;
    var last = 0;
    var m;
    while ((m = re.exec(str)) !== null) {
      if (m.index > last) {
        nStarts.push(n);
        rStarts.push(last);
        out.push(str.slice(last, m.index));
        n += m.index - last;
      }
      if (!strip) {
        nStarts.push(n);
        rStarts.push(m.index);
        out.push(" ");
        n += 1;
      }
      last = m.index + m[0].length;
    }
    if (last < str.length) {
      nStarts.push(n);
      rStarts.push(last);
      out.push(str.slice(last));
      n += str.length - last;
    }
    return { text: out.join(""), n: nStarts, r: rStarts };
  }

  function normalize(str, strip) {
    return strip ? str.replace(/\s+/g, "") : str.replace(/\s+/g, " ");
  }

  // Normalized offset -> raw offset (for a character inside the view).
  function toRaw(view, k) {
    var j = lastAtOrBefore(view.n, k);
    if (j < 0) return 0;
    return view.r[j] + (k - view.n[j]);
  }

  // Raw offset -> normalized offset.
  function toNorm(view, i) {
    var j = lastAtOrBefore(view.r, i);
    if (j < 0) return 0;
    var segLen = (j + 1 < view.n.length ? view.n[j + 1] : view.text.length) - view.n[j];
    var d = i - view.r[j];
    return view.n[j] + (d < segLen ? d : segLen);
  }

  // ---------------------------------------------------------------------------
  // Selection -> { exact, prefix, suffix }

  function insideField(node) {
    var el = node && (node.nodeType === 1 ? node : node.parentNode);
    if (!el || el.nodeType !== 1 || typeof el.closest !== "function") return false;
    return !!el.closest("input,textarea,select");
  }

  function fieldFocused() {
    var ae = document.activeElement;
    if (!ae) return false;
    var name = lname(ae);
    return name === "input" || name === "textarea" || name === "select";
  }

  // Raw text offset of a DOM boundary point, or -1.
  function boundaryToOffset(idx, container, offset) {
    if (container.nodeType === 3) {
      var i = idx.lookup.get(container);
      if (i !== undefined) return idx.starts[i] + Math.min(offset, idx.lens[i]);
    }
    if (!idx.nodes.length) return 0;
    var point = document.createRange();
    point.setStart(container, offset);
    point.collapse(true);
    // First indexed text node at or after the point.
    var lo = 0;
    var hi = idx.nodes.length;
    while (lo < hi) {
      var mid = (lo + hi) >> 1;
      if (point.comparePoint(idx.nodes[mid], 0) < 0) lo = mid + 1;
      else hi = mid;
    }
    return lo < idx.nodes.length ? idx.starts[lo] : idx.text.length;
  }

  // Quote parts from a normalized string and a [ns, ne) range in it.
  function quoteAt(text, ns, ne) {
    while (ns < ne && text.charCodeAt(ns) === 32) ns++;
    while (ne > ns && text.charCodeAt(ne - 1) === 32) ne--;
    if (ne <= ns) return null;
    if (ne - ns > MAX_EXACT) {
      ne = ns + MAX_EXACT;
      if (isHigh(text.charCodeAt(ne - 1))) ne--;
      while (ne > ns && text.charCodeAt(ne - 1) === 32) ne--;
      if (ne <= ns) return null;
    }
    var ps = Math.max(0, ns - CONTEXT);
    if (ps < ns && isLow(text.charCodeAt(ps))) ps++;
    var se = Math.min(text.length, ne + CONTEXT);
    if (se > ne && isHigh(text.charCodeAt(se - 1))) se--;
    return {
      exact: text.slice(ns, ne),
      prefix: text.slice(ps, ns),
      suffix: text.slice(ne, se),
    };
  }

  function quoteFromOffsets(raw, s, e) {
    if (e - s > MAX_RAW_SELECTION) e = s + MAX_RAW_SELECTION;
    var w0 = Math.max(0, s - WINDOW);
    var w1 = Math.min(raw.length, e + WINDOW);
    var view = makeView(raw.slice(w0, w1), false);
    return quoteAt(view.text, toNorm(view, s - w0), toNorm(view, e - w0));
  }

  // Fallback when the selection cannot be mapped onto the text index (for
  // example a selection inside a shadow root): use its string value.
  function quoteFromString(raw, str) {
    var norm = normalize(str, false);
    var exact = quoteAt(norm, 0, norm.length);
    if (!exact) return null;
    var view = makeView(raw, false);
    var i = view.text.indexOf(exact.exact);
    if (i < 0) return { exact: exact.exact, prefix: "", suffix: "" };
    return quoteAt(view.text, i, i + exact.exact.length) || exact;
  }

  function readSelection() {
    var sel = typeof window.getSelection === "function" ? window.getSelection() : null;
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return null;
    if (fieldFocused()) return null;
    var first = sel.getRangeAt(0);
    var last = sel.getRangeAt(sel.rangeCount - 1);
    if (insideField(first.startContainer) || insideField(last.endContainer)) return null;
    var idx = buildIndex(false);
    var r = root();
    var s = -1;
    var e = -1;
    if (r && r.contains(first.startContainer) && r.contains(last.endContainer)) {
      try {
        s = boundaryToOffset(idx, first.startContainer, first.startOffset);
        e = boundaryToOffset(idx, last.endContainer, last.endOffset);
      } catch (err) {
        log(err);
        s = e = -1;
      }
    }
    if (s >= 0 && e >= 0) {
      if (e < s) {
        var t = s;
        s = e;
        e = t;
      }
      return quoteFromOffsets(idx.text, s, e);
    }
    return quoteFromString(idx.text, String(sel));
  }

  function runCheck() {
    checkTimer = 0;
    var force = forceNext;
    forceNext = false;
    try {
      var q = readSelection();
      if (!q) {
        if (hasSelection) {
          hasSelection = false;
          lastKey = null;
          post({ type: "supasites:clear" });
        }
        return;
      }
      var key = q.exact + "\u0000" + q.prefix + "\u0000" + q.suffix;
      if (!force && hasSelection && key === lastKey) return;
      hasSelection = true;
      lastKey = key;
      post({ type: "supasites:selection", exact: q.exact, prefix: q.prefix, suffix: q.suffix });
    } catch (e) {
      log(e);
    }
  }

  function scheduleCheck(delay, force) {
    try {
      // A quick check (after mouseup/keyup/touchend) reads the latest
      // selection when it runs; a later selectionchange must not postpone it.
      if (!force && checkTimer && forceNext) return;
      if (force) forceNext = true;
      if (checkTimer) clearTimeout(checkTimer);
      checkTimer = setTimeout(runCheck, delay);
    } catch (e) {
      log(e);
    }
  }

  // Keep the reader's selection across a re-highlight (moving text nodes in
  // and out of marks would otherwise collapse it).
  function saveSelection() {
    try {
      var sel = window.getSelection();
      if (!sel || sel.rangeCount === 0 || sel.isCollapsed || fieldFocused()) return null;
      var r = root();
      var first = sel.getRangeAt(0);
      var last = sel.getRangeAt(sel.rangeCount - 1);
      if (!r || !r.contains(first.startContainer) || !r.contains(last.endContainer)) return null;
      var idx = buildIndex(false);
      var s = boundaryToOffset(idx, first.startContainer, first.startOffset);
      var e = boundaryToOffset(idx, last.endContainer, last.endOffset);
      var backward = false;
      if (sel.anchorNode && sel.focusNode) {
        if (sel.anchorNode === sel.focusNode) backward = sel.focusOffset < sel.anchorOffset;
        else backward = !!(sel.anchorNode.compareDocumentPosition(sel.focusNode) & 2);
      }
      return { s: Math.min(s, e), e: Math.max(s, e), backward: backward };
    } catch (e) {
      log(e);
      return null;
    }
  }

  function pointAt(idx, g) {
    var count = idx.nodes.length;
    if (!count) return null;
    var i = lastAtOrBefore(idx.starts, g);
    if (i < 0) return { node: idx.nodes[0], offset: 0 };
    var local = g - idx.starts[i];
    if (local <= idx.lens[i]) return { node: idx.nodes[i], offset: local };
    if (i + 1 < count) return { node: idx.nodes[i + 1], offset: 0 };
    return { node: idx.nodes[i], offset: idx.lens[i] };
  }

  function restoreSelection(saved) {
    if (!saved) return;
    try {
      var idx = buildIndex(false);
      var a = pointAt(idx, saved.s);
      var b = pointAt(idx, saved.e);
      if (!a || !b) return;
      var sel = window.getSelection();
      if (typeof sel.setBaseAndExtent === "function") {
        if (saved.backward) sel.setBaseAndExtent(b.node, b.offset, a.node, a.offset);
        else sel.setBaseAndExtent(a.node, a.offset, b.node, b.offset);
      } else {
        var range = document.createRange();
        range.setStart(a.node, a.offset);
        range.setEnd(b.node, b.offset);
        sel.removeAllRanges();
        sel.addRange(range);
      }
    } catch (e) {
      log(e);
    }
  }

  // ---------------------------------------------------------------------------
  // Highlights

  function ensureStyle() {
    if (document.getElementById(STYLE_ID)) return;
    var style = document.createElementNS(HTML_NS, "style");
    style.id = STYLE_ID;
    style.textContent = CSS;
    (document.head || document.documentElement).appendChild(style);
  }

  function stopFlash() {
    if (flashTimer) clearTimeout(flashTimer);
    flashTimer = 0;
    for (var i = 0; i < flashed.length; i++) {
      try {
        flashed[i].classList.remove(FLASH_CLASS);
      } catch (e) {
        log(e);
      }
    }
    flashed = [];
  }

  function removeMarks() {
    stopFlash();
    own.forEach(function (mark) {
      try {
        var parent = mark.parentNode;
        if (!parent) return;
        while (mark.firstChild) parent.insertBefore(mark.firstChild, mark);
        parent.removeChild(mark);
      } catch (e) {
        log(e);
      }
    });
    own.clear();
    // Merge the text nodes split by wrapping back into the original node, so
    // the page gets its own text nodes back (instead of normalize(), which
    // would also merge adjacent text nodes the page created itself).
    for (var i = 0; i < splits.length; i++) {
      var base = splits[i].node;
      var parts = splits[i].parts;
      for (var j = 0; j < parts.length; j++) {
        var part = parts[j];
        try {
          if (base.parentNode && part.parentNode && base.nextSibling === part) {
            base.appendData(part.data);
            part.parentNode.removeChild(part);
          } else {
            base = part;
          }
        } catch (e) {
          log(e);
          base = part;
        }
      }
    }
    splits = [];
  }

  function sanitize(list) {
    var out = [];
    if (!Array.isArray(list)) return out;
    for (var i = 0; i < list.length && out.length < MAX_ANCHORS; i++) {
      var a = list[i];
      if (!a || typeof a !== "object") continue;
      if (typeof a.id !== "string" && typeof a.id !== "number") continue;
      if (typeof a.exact !== "string" || !/\S/.test(a.exact)) continue;
      out.push({
        id: String(a.id),
        exact: a.exact.slice(0, 10000),
        prefix: typeof a.prefix === "string" ? a.prefix.slice(-256) : "",
        suffix: typeof a.suffix === "string" ? a.suffix.slice(0, 256) : "",
      });
    }
    return out;
  }

  function commonSuffix(a, b) {
    var n = 0;
    while (n < a.length && n < b.length && a.charCodeAt(a.length - 1 - n) === b.charCodeAt(b.length - 1 - n)) n++;
    return n;
  }

  function commonPrefix(a, b) {
    var n = 0;
    while (n < a.length && n < b.length && a.charCodeAt(n) === b.charCodeAt(n)) n++;
    return n;
  }

  // Find an anchor in a view. Prefers the occurrence whose surroundings match
  // both prefix and suffix, then either, then the closest partial match, then
  // the first. Returns a raw [start, end) range or null.
  function locate(view, anchor, strip) {
    var needle = normalize(anchor.exact, strip).trim();
    if (!needle) return null;
    var prefix = normalize(anchor.prefix, strip).replace(/\s+$/, "");
    var suffix = normalize(anchor.suffix, strip).replace(/^\s+/, "");
    var hay = view.text;
    var maxScore = (prefix ? 1000 + prefix.length : 0) + (suffix ? 1000 + suffix.length : 0);
    var best = -1;
    var bestScore = -1;
    var count = 0;
    var i = hay.indexOf(needle);
    while (i !== -1 && count < MAX_OCCURRENCES) {
      var score = 0;
      if (prefix) {
        var b = i;
        if (b > 0 && hay.charCodeAt(b - 1) === 32) b--;
        var before = hay.slice(Math.max(0, b - prefix.length), b);
        if (before === prefix) score += 1000;
        score += commonSuffix(before, prefix);
      }
      if (suffix) {
        var a = i + needle.length;
        if (a < hay.length && hay.charCodeAt(a) === 32) a++;
        var after = hay.slice(a, a + suffix.length);
        if (after === suffix) score += 1000;
        score += commonPrefix(after, suffix);
      }
      if (score > bestScore) {
        best = i;
        bestScore = score;
        if (score >= maxScore) break;
      }
      count++;
      i = hay.indexOf(needle, i + 1);
    }
    if (best < 0) return null;
    return [toRaw(view, best), toRaw(view, best + needle.length - 1) + 1];
  }

  function wrapText(textNode, ids) {
    if (!/\S/.test(textNode.data)) return; // never wrap bare whitespace (tables, lists)
    var parent = textNode.parentNode;
    if (!parent || parent.namespaceURI !== HTML_NS) return; // e.g. SVG <text>
    var outer = null;
    var inner = null;
    for (var i = 0; i < ids.length; i++) {
      var mark = document.createElementNS(HTML_NS, "mark");
      mark.setAttribute(ATTR, ids[i]);
      own.add(mark);
      if (inner) inner.appendChild(mark);
      else outer = mark;
      inner = mark;
    }
    parent.insertBefore(outer, textNode);
    inner.appendChild(textNode);
  }

  // Wrap the parts of one text node covered by segments ({ start, end, id },
  // local offsets). Overlapping anchors produce nested marks.
  function wrapNode(node, segs) {
    var parent = node.parentNode;
    if (!parent || parent.namespaceURI !== HTML_NS) return;
    if (!/\S/.test(node.data)) return;
    var len = node.data.length;
    var bounds = [0, len];
    for (var i = 0; i < segs.length; i++) bounds.push(segs[i].start, segs[i].end);
    bounds.sort(function (x, y) {
      return x - y;
    });
    var uniq = [];
    for (var u = 0; u < bounds.length; u++) {
      if (bounds[u] >= 0 && bounds[u] <= len && (uniq.length === 0 || uniq[uniq.length - 1] !== bounds[u])) {
        uniq.push(bounds[u]);
      }
    }
    var parts = [];
    var cur = node;
    var curStart = 0;
    for (var k = 1; k < uniq.length; k++) {
      var from = uniq[k - 1];
      var to = uniq[k];
      var piece = cur;
      if (to < len) {
        cur = piece.splitText(to - curStart);
        parts.push(cur);
      }
      curStart = to;
      var ids = [];
      for (var s = 0; s < segs.length; s++) {
        if (segs[s].start <= from && segs[s].end >= to) ids.push(segs[s].id);
      }
      if (ids.length) wrapText(piece, ids);
    }
    if (parts.length) splits.push({ node: node, parts: parts });
  }

  function applyHighlights(list, isRetry) {
    var anchors = isRetry ? list : sanitize(list);
    var key = JSON.stringify(anchors);
    if (!isRetry) {
      for (var t = 0; t < retryTimers.length; t++) clearTimeout(retryTimers[t]);
      retryTimers = [];
      if (key === current.key && current.missing === 0 && allMarksConnected()) return;
    }

    var saved = saveSelection();
    removeMarks();
    var idx = buildIndex(true);
    var segsByNode = new Map();
    var missing = 0;
    var view = null;
    var stripView = null;

    for (var i = 0; i < anchors.length; i++) {
      var anchor = anchors[i];
      try {
        if (!view) view = makeView(idx.text, false);
        var range = locate(view, anchor, false);
        if (!range && normalize(anchor.exact, true).length >= STRIP_MIN) {
          if (!stripView) stripView = makeView(idx.text, true);
          range = locate(stripView, anchor, true);
        }
        if (!range) {
          missing++;
          continue;
        }
        var start = range[0];
        var end = range[1];
        var n = lastAtOrBefore(idx.starts, start);
        if (n < 0) n = 0;
        for (; n < idx.nodes.length && idx.starts[n] < end; n++) {
          var ns = idx.starts[n];
          var a = Math.max(start, ns);
          var b = Math.min(end, ns + idx.lens[n]);
          if (b <= a) continue;
          var segs = segsByNode.get(n);
          if (!segs) {
            segs = [];
            segsByNode.set(n, segs);
          }
          segs.push({ start: a - ns, end: b - ns, id: anchor.id });
        }
      } catch (e) {
        log(e);
        missing++;
      }
    }

    if (segsByNode.size) {
      try {
        ensureStyle();
      } catch (e) {
        log(e);
      }
    }
    segsByNode.forEach(function (segs, n) {
      try {
        wrapNode(idx.nodes[n], segs);
      } catch (e) {
        log(e);
      }
    });

    restoreSelection(saved);
    current = { key: key, anchors: anchors, text: idx.text, missing: missing };

    if (missing && !isRetry) {
      for (var r = 0; r < RETRY_MS.length; r++) retryTimers.push(setTimeout(retryMissing, RETRY_MS[r]));
    }
  }

  function allMarksConnected() {
    var ok = true;
    own.forEach(function (mark) {
      if (!mark.isConnected) ok = false;
    });
    return ok;
  }

  // Pages that render their text late: re-apply if the text changed.
  function retryMissing() {
    try {
      if (!current.missing) return;
      if (buildIndex(false).text === current.text) return;
      applyHighlights(current.anchors, true);
    } catch (e) {
      log(e);
    }
  }

  function focusAnchor(id) {
    var r = root();
    if (!r) return;
    var marks = [];
    var all = r.querySelectorAll(MARK_SELECTOR);
    for (var i = 0; i < all.length; i++) {
      if (own.has(all[i]) && all[i].getAttribute(ATTR) === id) marks.push(all[i]);
    }
    if (!marks.length) return;
    try {
      marks[0].scrollIntoView({ block: "center", behavior: "smooth" });
    } catch (e) {
      log(e);
      try {
        marks[0].scrollIntoView();
      } catch (e2) {
        log(e2);
      }
    }
    stopFlash();
    for (var j = 0; j < marks.length; j++) marks[j].classList.add(FLASH_CLASS);
    flashed = marks;
    flashTimer = setTimeout(stopFlash, FLASH_MS);
  }

  // ---------------------------------------------------------------------------
  // Events

  function onMessage(event) {
    try {
      if (event.source !== parentWin) return;
      var data = event.data;
      if (!data || typeof data !== "object") return;
      if (typeof data.type !== "string" || data.type.indexOf(TYPE_PREFIX) !== 0) return;
      if (data.type === "supasites:highlight") {
        if (!started) pendingAnchors = data.anchors || [];
        else applyHighlights(data.anchors, false);
      } else if (data.type === "supasites:focus") {
        if (typeof data.id !== "string" && typeof data.id !== "number") return;
        if (!started) pendingFocus = String(data.id);
        else focusAnchor(String(data.id));
      }
    } catch (e) {
      log(e);
    }
  }

  function onClick(event) {
    try {
      var target = event.target;
      if (target && target.nodeType === 3) target = target.parentNode;
      if (!target || typeof target.closest !== "function") return;
      var mark = target.closest(MARK_SELECTOR);
      while (mark && !own.has(mark)) {
        mark = mark.parentElement ? mark.parentElement.closest(MARK_SELECTOR) : null;
      }
      if (!mark) return;
      // A drag that selected text inside a mark is a selection, not a click.
      var sel = window.getSelection();
      if (sel && !sel.isCollapsed && /\S/.test(String(sel))) return;
      var id = mark.getAttribute(ATTR);
      if (id) post({ type: "supasites:anchor-click", id: id });
    } catch (e) {
      log(e);
    }
  }

  function start() {
    try {
      if (started || !root()) return;
      started = true;
      document.addEventListener("selectionchange", function () {
        scheduleCheck(DEBOUNCE_MS, false);
      });
      var quick = function () {
        scheduleCheck(QUICK_MS, true);
      };
      var opts = { capture: true, passive: true };
      window.addEventListener("mouseup", quick, opts);
      window.addEventListener("keyup", quick, opts);
      window.addEventListener("touchend", quick, opts);
      document.addEventListener("click", onClick, true);
      post({ type: "supasites:ready" });
      if (pendingAnchors !== null) {
        var anchors = pendingAnchors;
        pendingAnchors = null;
        applyHighlights(anchors, false);
      }
      if (pendingFocus !== null) {
        var id = pendingFocus;
        pendingFocus = null;
        focusAnchor(id);
      }
    } catch (e) {
      log(e);
    }
  }

  try {
    window.addEventListener("message", onMessage);
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", start);
    } else {
      start();
    }
  } catch (e) {
    log(e);
  }
})();
