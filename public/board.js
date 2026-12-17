(function () {
  var LS = "hoaIssuesHome";
  var cfg = {
    name: "Community issues",
    footer: "Neighbor-run page, not an official HOA site",
    requireEmail: false,
    requireHomeApproval: false,
    streets: [],
  };
  var cfgLoaded = false;
  var home = null;
  var session = { signedIn: false, hasHome: false, homeLabel: "", pending: false, rejected: false };
  var issues = [];
  var $ = function (id) { return document.getElementById(id); };

  function show(el, on) { if (el) el.classList.toggle("hidden", !on); }
  function say(el, text, kind) {
    el.textContent = text || "";
    el.classList.toggle("err", kind === "err");
    el.classList.toggle("ok", kind === "ok");
    show(el, !!text);
  }

  function loadStoredHome() {
    try {
      var v = JSON.parse(localStorage.getItem(LS) || "null");
      if (v && v.house && v.street) return v;
    } catch (e) { /* ignore broken storage */ }
    return null;
  }
  function saveStoredHome(h) {
    try { localStorage.setItem(LS, JSON.stringify(h)); } catch (e) { /* private mode */ }
  }
  function clearStoredHome() {
    try { localStorage.removeItem(LS); } catch (e) { /* ignore */ }
  }

  function streetLabel(h) {
    if (!h) return "";
    if (h.street === "other") return h.other || "Other street";
    var s = cfg.streets.find(function (x) { return x.key === h.street; });
    return s ? s.label : h.street;
  }
  function queryString() {
    if (!cfgLoaded || cfg.requireEmail || !home) return "";
    var q = "house=" + encodeURIComponent(home.house) + "&street=" + encodeURIComponent(home.street);
    if (home.street === "other") q += "&other=" + encodeURIComponent(home.other || "");
    return "?" + q;
  }

  function api(path, opts) {
    var options = { method: (opts && opts.method) || "GET", headers: {} };
    if (opts && opts.body) {
      options.headers["content-type"] = "application/json";
      options.body = JSON.stringify(opts.body);
    }
    return fetch(path, options).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        j._status = r.status;
        return j;
      });
    });
  }

  function option(value, text) {
    var o = document.createElement("option");
    o.value = value;
    o.textContent = text;
    return o;
  }
  function fillStreets(list) {
    cfg.streets = list || cfg.streets;
    var sel = $("street");
    var cur = sel.value;
    sel.replaceChildren();
    sel.append(option("", "Pick your street"));
    cfg.streets.forEach(function (s) { sel.append(option(s.key, s.label)); });
    sel.append(option("other", "Other street"));
    var ok = Array.prototype.some.call(sel.options, function (o) { return o.value === cur; });
    sel.value = ok ? cur : "";
  }

  function tag(className, text) {
    var s = document.createElement("span");
    s.className = "tag " + className;
    s.textContent = text;
    return s;
  }
  function voteButton(kind, value, it) {
    var b = document.createElement("button");
    var on = it.my_vote === value;
    b.type = "button";
    b.className = "vote " + kind + (on ? " on" : "");
    b.dataset.v = String(value);
    b.setAttribute("aria-pressed", on ? "true" : "false");
    b.setAttribute("aria-label", (kind === "up" ? "Up vote: " : "Down vote: ") + it.title);
    var word = document.createElement("span");
    word.textContent = kind === "up" ? "Up" : "Down";
    var n = document.createElement("span");
    n.className = "n";
    n.textContent = String(kind === "up" ? it.up : it.down);
    b.append(word, n);
    return b;
  }
  function netEl(net) {
    var d = document.createElement("div");
    d.className = "net";
    d.append(document.createTextNode((net > 0 ? "+" : "") + net));
    var s = document.createElement("small");
    s.textContent = "net";
    d.append(s);
    return d;
  }
  function renderList() {
    var list = $("list");
    list.replaceChildren();
    if (!issues.length) {
      var empty = document.createElement("p");
      empty.className = "note";
      empty.textContent = "No issues yet. Suggest one below.";
      list.append(empty);
      return;
    }
    issues.forEach(function (it, i) {
      var card = document.createElement("article");
      card.className = "card issue";
      card.dataset.id = String(it.id);
      var tags = document.createElement("div");
      tags.className = "tags";
      tags.append(tag("rank", "#" + (i + 1)));
      if (it.example) tags.append(tag("example", "Example"));
      var h3 = document.createElement("h3");
      h3.textContent = it.title;
      card.append(tags, h3);
      if (it.description) {
        var p = document.createElement("p");
        p.className = "desc";
        p.textContent = it.description;
        card.append(p);
      }
      var votes = document.createElement("div");
      votes.className = "votes";
      votes.append(voteButton("up", 1, it), netEl(it.net), voteButton("down", -1, it));
      var msg = document.createElement("p");
      msg.className = "msg hidden";
      card.append(votes, msg);
      list.append(card);
    });
  }

  function applySite(site) {
    if (!site) return;
    cfg.name = site.name || cfg.name;
    cfg.footer = site.footer || cfg.footer;
    cfg.requireEmail = !!site.requireEmail;
    cfg.requireHomeApproval = !!site.requireHomeApproval;
    if (site.streets) fillStreets(site.streets);
    document.title = cfg.name;
    $("siteName").textContent = cfg.name;
    $("footer").textContent = cfg.footer;
    $("homeNote").textContent = cfg.requireEmail
      ? "Your email and address stay off the public list. Neighbors never see how you voted."
      : "We use your address only to keep it to one vote per home. Neighbors never see how you voted.";
  }

  function renderChrome() {
    var emailOn = !!cfg.requireEmail;
    show($("authCard"), emailOn && !session.signedIn);
    show($("sessionBar"), emailOn && session.signedIn);
    if (emailOn && session.signedIn) {
      $("sessionText").textContent = session.hasHome && !session.rejected
        ? "You are signed in."
        : "You are signed in. Add your home to vote.";
    }
    var showForm = emailOn ? (session.signedIn && (!session.hasHome || session.rejected)) : !home;
    var showSaved = emailOn ? (session.signedIn && session.hasHome && !session.rejected) : !!home;
    show($("homeCard"), !emailOn || session.signedIn);
    show($("homeForm"), showForm);
    show($("homeSaved"), showSaved);
    show($("changeHome"), !emailOn);
    if (showSaved) $("homeText").textContent = emailOn ? session.homeLabel : (home.house + " " + streetLabel(home));
    $("sHome").textContent = emailOn
      ? (session.hasHome && !session.rejected ? "Sent from " + session.homeLabel + "." : "Sign in and add your home first.")
      : (home ? "Sent from " + home.house + " " + streetLabel(home) + "." : "Save your home above first.");
    $("pendingNote").textContent = "Thanks. Your address is being checked. Your votes will count after an admin approves it.";
    show($("pendingNote"), !!session.pending && !session.rejected);
    if (session.rejected) {
      say($("homeErr"), "This address could not be confirmed. Enter it again, or ask an admin for help.", "err");
    }
  }

  function applyList(j) {
    applySite(j.site);
    cfgLoaded = true;
    if (cfg.requireEmail) {
      session = {
        signedIn: !!j.signed_in,
        hasHome: !!j.has_home,
        homeLabel: j.home_label || "",
        pending: !!j.home_pending,
        rejected: !!j.home_rejected,
      };
    } else {
      session = {
        signedIn: false,
        hasHome: false,
        homeLabel: "",
        pending: !!j.home_pending,
        rejected: false,
      };
    }
    issues = j.issues || [];
    renderChrome();
    renderList();
  }

  function load() {
    return api("/api/config").then(function (c) {
      if (c._status === 200) applySite(c);
      cfgLoaded = true;
      return api("/api/issues" + queryString());
    }).then(function (j) {
      if (j._status !== 200) {
        say($("listErr"), j.error || "Could not load the list. Please try again.", "err");
        return;
      }
      show($("listErr"), false);
      applyList(j);
    }).catch(function () {
      say($("listErr"), "Could not load the list. Please check your connection.", "err");
    });
  }

  function readHomeForm() {
    return { house: $("house").value.trim(), street: $("street").value, other: $("other").value.trim() };
  }
  function checkHome(h) {
    if (!/^\d{1,5}$/.test(h.house) || String(parseInt(h.house, 10)) === "0") {
      return "Please enter your house number using numbers only.";
    }
    if (!h.street) return "Please pick your street.";
    if (h.street === "other" && h.other.length < 3) return "Please type your street name.";
    return "";
  }
  function canAct() {
    if (cfg.requireEmail) {
      if (!session.signedIn) return "signin";
      if (!session.hasHome || session.rejected) return "home";
      return "";
    }
    return home ? "" : "home";
  }

  $("street").addEventListener("change", function () {
    show($("otherWrap"), $("street").value === "other");
  });
  $("saveHome").addEventListener("click", function () {
    var h = readHomeForm();
    var err = checkHome(h);
    if (err) { say($("homeErr"), err, "err"); return; }
    if (cfg.requireEmail) {
      api("/api/auth/home", { method: "POST", body: h }).then(function (j) {
        if (j._status !== 200) { say($("homeErr"), j.error || "Could not save your home.", "err"); return; }
        say($("homeErr"), "", "");
        load();
      });
      return;
    }
    home = h;
    saveStoredHome(h);
    say($("homeErr"), "", "");
    load();
  });
  $("changeHome").addEventListener("click", function () {
    if (cfg.requireEmail) return;
    if (home) {
      $("house").value = home.house;
      $("street").value = home.street;
      $("other").value = home.other || "";
      show($("otherWrap"), home.street === "other");
    }
    home = null;
    clearStoredHome();
    renderChrome();
  });

  function sendCode() {
    say($("signInNote"), "", "");
    api("/api/auth/request", { method: "POST", body: { email: $("email").value } }).then(function (j) {
      if (j._status !== 200) { say($("signInNote"), j.error || "Could not send the code.", "err"); return; }
      show($("authEmailStep"), false);
      show($("authCodeStep"), true);
      say($("signInNote"), j.message || "Check your email for a 6-digit code.", "ok");
      $("code").focus();
    });
  }
  $("sendCode").addEventListener("click", sendCode);
  $("resendCode").addEventListener("click", function () {
    show($("authEmailStep"), true);
    show($("authCodeStep"), false);
    sendCode();
  });
  $("verifyCode").addEventListener("click", function () {
    api("/api/auth/verify", { method: "POST", body: { email: $("email").value, code: $("code").value } }).then(function (j) {
      if (j._status !== 200) { say($("signInNote"), j.error || "That code is not right.", "err"); return; }
      $("code").value = "";
      say($("signInNote"), "", "");
      show($("authCodeStep"), false);
      show($("authEmailStep"), true);
      load();
    });
  });
  $("signOut").addEventListener("click", function () {
    api("/api/auth/logout", { method: "POST", body: {} }).then(function () { load(); });
  });

  $("list").addEventListener("click", function (e) {
    var b = e.target.closest(".vote");
    if (!b) return;
    var card = b.closest(".issue");
    var msg = card.querySelector(".msg");
    var gate = canAct();
    if (gate === "signin") {
      say($("signInNote"), "Please sign in first, then vote.", "err");
      $("authCard").scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    if (gate === "home") {
      say($("homeErr"), "Please save your home first, then vote.", "err");
      $("homeCard").scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    var body = { issue_id: Number(card.dataset.id), value: Number(b.dataset.v) };
    if (!cfg.requireEmail) {
      body.house = home.house;
      body.street = home.street;
      body.other = home.other || "";
    }
    api("/api/issues/vote", { method: "POST", body: body }).then(function (j) {
      if (j._status !== 200) { say(msg, j.error || "Could not save your vote.", "err"); return; }
      return load();
    });
  });

  $("showSuggest").addEventListener("click", function () {
    show($("suggestForm"), true);
    show($("showSuggest"), false);
    $("sTitle").focus();
  });
  $("cancelSuggest").addEventListener("click", function () {
    show($("suggestForm"), false);
    show($("showSuggest"), true);
  });
  $("suggestForm").addEventListener("submit", function (e) {
    e.preventDefault();
    var gate = canAct();
    if (gate) { say($("sMsg"), gate === "signin" ? "Please sign in first." : "Please save your home above first.", "err"); return; }
    if ($("sTitle").value.trim().length < 4) { say($("sMsg"), "Please write a short title.", "err"); return; }
    var body = { title: $("sTitle").value, description: $("sDesc").value };
    if (!cfg.requireEmail) {
      body.house = home.house;
      body.street = home.street;
      body.other = home.other || "";
    }
    api("/api/issues/suggest", { method: "POST", body: body }).then(function (j) {
      if (j._status !== 200) { say($("sMsg"), j.error || "Could not send. Please try again.", "err"); return; }
      say($("sMsg"), j.message || "Thank you.", "ok");
      $("sTitle").value = "";
      $("sDesc").value = "";
    });
  });

  home = loadStoredHome();
  load();
})();
