/* Turbo Tides compatibility layer. Inlined as a classic script ahead of the
 * game, so it must stay plain ES5: no arrows, let/const, classes or template
 * strings. It (1) stops unsupported browsers with a plain explanation and what
 * to use instead, (2) fills the few gaps in Safari 15.0-15.3, and (3) teaches
 * browsers without CSS :has() the game's :has() rules. */
(function () {
  var w = window,
    d = document;

  // ---------- 1. Friendly stop for browsers that cannot run the game ----------
  function browserName() {
    var ua = navigator.userAgent,
      m;
    if ((m = ua.match(/Edg\/(\d+)/))) return "Microsoft Edge " + m[1];
    if ((m = ua.match(/(?:Chrome|CriOS)\/(\d+)/))) return "Chrome " + m[1];
    if ((m = ua.match(/(?:Firefox|FxiOS)\/(\d+)/))) return "Firefox " + m[1];
    if ((m = ua.match(/Version\/(\d+(?:\.\d+)?).*Safari/)))
      return "Safari " + m[1];
    return "this browser";
  }
  var shown = false;
  function tooOld(reason) {
    if (shown || w.__ttStarted) return;
    shown = true;
    function render() {
      var card = d.createElement("div");
      card.id = "tooOld";
      card.setAttribute("role", "alert");
      card.style.cssText =
        "position:fixed;top:0;left:0;right:0;bottom:0;z-index:2147483647;" +
        "background:#12204a;color:#fff;font:18px/1.45 -apple-system,Helvetica,Arial,sans-serif;" +
        "overflow:auto;padding:24px;box-sizing:border-box;text-align:center";
      var why =
        reason === "graphics"
          ? " can't draw the game's 3D race track."
          : reason === "slow"
            ? " didn't finish starting the game."
            : " is too old to run this game.";
      card.innerHTML =
        '<div style="max-width:640px;margin:6vh auto 0;background:#1b2d63;border:4px solid #fff;border-radius:24px;padding:28px 30px;box-shadow:0 10px #081029">' +
        '<div style="font-size:54px;line-height:1">&#127950;&#65039;</div>' +
        '<h1 style="font-size:30px;margin:10px 0 6px;color:#ffe84e">Turbo Tides needs a newer browser</h1>' +
        '<p style="margin:0 0 18px;opacity:.9"><b>' +
        browserName() +
        "</b>" +
        why +
        "</p>" +
        '<p style="margin:0 0 10px;font-weight:bold">Open this page in one of these instead:</p>' +
        '<div style="text-align:left;display:inline-block;margin:0 0 16px">' +
        '&#9989; <a style="color:#8ff" href="https://www.google.com/chrome/">Google Chrome</a> (newest)<br>' +
        '&#9989; <a style="color:#8ff" href="https://www.mozilla.org/firefox/">Firefox</a> (newest)<br>' +
        "&#9989; Microsoft Edge (newest)<br>" +
        "&#9989; Safari 15 or newer (Apple menu &rsaquo; Software Update)</div>" +
        '<p style="margin:0 0 18px;font-size:16px;opacity:.85">Older Mac that can\'t update Safari? Chrome or Firefox often still install and run it.</p>' +
        '<p style="margin:0 0 20px;font-size:16px">Game link: <b style="user-select:all;-webkit-user-select:all">' +
        location.href.split("#")[0] +
        "</b></p>" +
        '<button id="tooOldTry" style="font:bold 16px -apple-system,Helvetica,Arial,sans-serif;background:transparent;color:#fff;border:2px solid #fff;border-radius:14px;padding:8px 18px;cursor:pointer">Try anyway</button>' +
        "</div>";
      d.body.appendChild(card);
      d.getElementById("tooOldTry").onclick = function () {
        card.parentNode.removeChild(card);
      };
    }
    if (d.body) render();
    else d.addEventListener("DOMContentLoaded", render);
  }
  w.__ttTooOld = tooOld;

  var gl = null;
  try {
    gl = d.createElement("canvas").getContext("webgl2");
  } catch (e) {}
  var modules = "noModule" in d.createElement("script");
  if (!modules) tooOld("old");
  else if (!gl) tooOld("graphics");
  else {
    // A script the browser cannot parse, or a game that never becomes ready.
    w.addEventListener("error", function (event) {
      var message = (event && event.message) || "";
      if (
        /SyntaxError|Unexpected|Invalid|is not a function|not defined/.test(
          message,
        )
      )
        tooOld("old");
    });
    setTimeout(function () {
      var play = d.getElementById("play");
      if (play && play.disabled) tooOld("slow");
    }, 25000);
  }
  if (gl) {
    var lose = gl.getExtension("WEBGL_lose_context");
    if (lose) lose.loseContext();
  }

  // ---------- 2. Small gaps in Safari 15.0-15.3 ----------
  function define(target, name, value) {
    if (!target[name])
      Object.defineProperty(target, name, {
        value: value,
        writable: true,
        configurable: true,
      });
  }
  function at(index) {
    var n = Math.trunc(index) || 0;
    if (n < 0) n += this.length;
    return n < 0 || n >= this.length ? undefined : this[n];
  }
  define(Array.prototype, "at", at);
  define(String.prototype, "at", at);
  if (w.Float32Array)
    define(Object.getPrototypeOf(Float32Array.prototype), "at", at);
  define(Object, "hasOwn", function (object, key) {
    return Object.prototype.hasOwnProperty.call(object, key);
  });
  if (w.crypto && !crypto.randomUUID && crypto.getRandomValues)
    crypto.randomUUID = function () {
      var b = crypto.getRandomValues(new Uint8Array(16)),
        h = [];
      b[6] = (b[6] & 15) | 64;
      b[8] = (b[8] & 63) | 128;
      for (var i = 0; i < 16; i++) h.push((b[i] + 256).toString(16).slice(1));
      h = h.join("");
      return (
        h.slice(0, 8) +
        "-" +
        h.slice(8, 12) +
        "-" +
        h.slice(12, 16) +
        "-" +
        h.slice(16, 20) +
        "-" +
        h.slice(20)
      );
    };

  // <dialog> arrived in Safari 15.4. Without it the guide would sit open on
  // the page, so give it the same open/close behavior and a modal look.
  if (!w.HTMLDialogElement) {
    var dialogStyle = d.createElement("style");
    dialogStyle.textContent =
      "dialog{display:none;position:fixed;top:50%;left:50%;-webkit-transform:translate(-50%,-50%);" +
      "transform:translate(-50%,-50%);margin:0;z-index:1000;overflow:auto}" +
      "dialog[open]{display:block}" +
      ".ttBackdrop{position:fixed;top:0;left:0;right:0;bottom:0;z-index:999;background:#111538a6}";
    (d.head || d.documentElement).appendChild(dialogStyle);
    var backdrop = null;
    var proto = HTMLElement.prototype;
    Object.defineProperty(proto, "open", {
      configurable: true,
      get: function () {
        return this.tagName === "DIALOG"
          ? this.hasAttribute("open")
          : undefined;
      },
    });
    proto.showModal = function () {
      if (!backdrop) {
        backdrop = d.createElement("div");
        backdrop.className = "ttBackdrop";
      }
      this.parentNode.insertBefore(backdrop, this);
      this.setAttribute("open", "");
    };
    proto.show = function () {
      this.setAttribute("open", "");
    };
    proto.close = function () {
      if (!this.hasAttribute("open")) return;
      this.removeAttribute("open");
      if (backdrop && backdrop.parentNode)
        backdrop.parentNode.removeChild(backdrop);
      var event = d.createEvent("Event");
      event.initEvent("close", false, false);
      this.dispatchEvent(event);
    };
    d.addEventListener("keydown", function (event) {
      if (event.key !== "Escape") return;
      var open = d.querySelector("dialog[open]");
      if (open) open.close();
    });
  }

  // ---------- 3. CSS :has() for browsers without it ----------
  var hasSupport = false;
  try {
    hasSupport = CSS.supports("selector(:has(*))");
  } catch (e) {}
  if (hasSupport && !w.__ttForceHasShim) return;

  // Split a selector list at top-level commas.
  function splitList(text) {
    var out = [],
      depth = 0,
      start = 0;
    for (var i = 0; i < text.length; i++) {
      var c = text[i];
      if (c === "(" || c === "[") depth++;
      else if (c === ")" || c === "]") depth--;
      else if (c === "," && !depth) {
        out.push(text.slice(start, i).trim());
        start = i + 1;
      }
    }
    out.push(text.slice(start).trim());
    return out;
  }
  var patterns = [];
  // Rewrite each X:has(Y) as X.ttHasN and remember how to compute it.
  function rewrite(selector) {
    var index = selector.indexOf(":has(");
    if (index < 0) return selector;
    var depth = 0,
      end = index + 5;
    for (; end < selector.length; end++) {
      if (selector[end] === "(") depth++;
      else if (selector[end] === ")") {
        if (!depth) break;
        depth--;
      }
    }
    var cls = "ttHas" + patterns.length;
    patterns.push({
      subject: selector.slice(0, index),
      relative: selector.slice(index + 5, end).trim(),
      cls: cls,
    });
    return rewrite(
      selector.slice(0, index) + "." + cls + selector.slice(end + 1),
    );
  }
  // The minifier packs some lists as one :is(a,b,c); unpack those.
  function expand(list) {
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var item = list[i],
        depth = 0,
        whole = item.indexOf(":is(") === 0;
      for (var c = 3; whole && c < item.length; c++) {
        if (item[c] === "(") depth++;
        else if (item[c] === ")" && !--depth) whole = c === item.length - 1;
      }
      if (whole) out = out.concat(expand(splitList(item.slice(4, -1))));
      else out.push(item);
    }
    return out;
  }
  // Walk the CSS text: rules with :has() get a class-based twin, keeping any
  // enclosing @media/@supports wrapper.
  function convert(css) {
    var out = "",
      i = 0;
    while (i < css.length) {
      var open = css.indexOf("{", i);
      if (open < 0) break;
      var prelude = css.slice(i, open).trim(),
        depth = 1,
        j = open + 1;
      for (; j < css.length && depth; j++) {
        if (css[j] === "{") depth++;
        else if (css[j] === "}") depth--;
      }
      var body = css.slice(open + 1, j - 1);
      if (prelude.charAt(0) === "@") {
        if (/^@(media|supports)/.test(prelude) && body.indexOf(":has(") >= 0) {
          var inner = convert(body);
          if (inner) out += prelude + "{" + inner + "}";
        }
      } else if (prelude.indexOf(":has(") >= 0) {
        var list = expand(splitList(prelude)),
          kept = [];
        for (var k = 0; k < list.length; k++)
          if (list[k].indexOf(":has(") >= 0) kept.push(rewrite(list[k]));
        out += kept.join(",") + "{" + body + "}";
      }
      i = j;
    }
    return out;
  }
  function matches(element, relative) {
    var first = relative.charAt(0);
    if (first === "~" || first === "+") {
      var target = relative.slice(1).trim(),
        sibling = element.nextElementSibling;
      while (sibling) {
        if (sibling.matches(target)) return true;
        if (first === "+") return false;
        sibling = sibling.nextElementSibling;
      }
      return false;
    }
    if (first === ">") return !!element.querySelector(":scope " + relative);
    return !!element.querySelector(relative);
  }
  var queued = false;
  function apply() {
    queued = false;
    for (var p = 0; p < patterns.length; p++) {
      var pattern = patterns[p],
        subject = pattern.subject.replace(/\.ttHas\d+/g, "") || "*",
        nodes;
      try {
        nodes = d.querySelectorAll(subject);
      } catch (e) {
        continue;
      }
      for (var n = 0; n < nodes.length; n++) {
        var on = false;
        try {
          on = matches(nodes[n], pattern.relative);
        } catch (e) {}
        if (nodes[n].classList.contains(pattern.cls) !== on)
          nodes[n].classList.toggle(pattern.cls, on);
      }
    }
  }
  function schedule() {
    if (queued) return;
    queued = true;
    (w.requestAnimationFrame || setTimeout)(apply);
  }
  function start() {
    var styles = d.querySelectorAll("style"),
      css = "";
    for (var s = 0; s < styles.length; s++)
      css += styles[s].textContent.replace(/\/\*[\s\S]*?\*\//g, "");
    var extra = convert(css);
    if (!patterns.length) return;
    var sheet = d.createElement("style");
    sheet.id = "ttHasShim";
    sheet.textContent = extra;
    d.head.appendChild(sheet);
    apply();
    new MutationObserver(schedule).observe(d.body, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ["hidden", "class", "open"],
    });
  }
  w.__ttHasPatterns = patterns;
  if (d.readyState === "loading") d.addEventListener("DOMContentLoaded", start);
  else start();
})();
