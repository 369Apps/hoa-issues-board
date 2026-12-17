(function () {
  var KEY = "hoaIssuesAdmin";
  var token = "";
  var $ = function (id) { return document.getElementById(id); };
  function show(el, on) { el.classList.toggle("hidden", !on); }
  function say(text, err) {
    var m = $("adminMsg");
    m.textContent = text || "";
    m.classList.toggle("err", !!err);
    show(m, !!text);
  }
  function el(tag, className, text) {
    var n = document.createElement(tag);
    if (className) n.className = className;
    if (text != null) n.textContent = text;
    return n;
  }
  function button(className, attrs, text) {
    var b = el("button", className, text);
    b.type = "button";
    Object.keys(attrs).forEach(function (k) { b.setAttribute(k, attrs[k]); });
    return b;
  }

  function call(method, body) {
    var opts = { method: method, headers: { authorization: "Bearer " + token } };
    if (body) {
      opts.headers["content-type"] = "application/json";
      opts.body = JSON.stringify(body);
    }
    return fetch("/api/issues/admin", opts).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        j._status = r.status;
        return j;
      });
    });
  }

  function render(j) {
    if (j.settings) {
      $("siteName").textContent = j.settings.name || "Community issues";
      if (j.settings.footer) $("footer").textContent = j.settings.footer;
      var bits = [];
      bits.push(j.settings.requireEmail
        ? "Email sign-in is on."
        : "Email sign-in is off. Neighbors vote with a house number and street.");
      bits.push(j.settings.requireHomeApproval
        ? "New homes need your approval before their votes count."
        : "Only streets that are not on your list need approval before their votes count.");
      $("modeNote").textContent = bits.join(" ");
    }
    $("stHomes").textContent = String(j.totals.homes_voted || 0);
    $("stVotes").textContent = String(j.totals.votes_counted || 0);
    var pendHomes = j.homes.filter(function (h) { return h.review_status === "pending"; }).length;
    var pendIssues = j.issues.filter(function (i) { return i.status === "pending"; }).length;
    $("stPending").textContent = String(pendHomes + pendIssues);

    var box = $("issues");
    box.replaceChildren();
    j.issues.forEach(function (it) {
      var d = el("div", "card");
      d.dataset.id = String(it.id);
      var tags = el("div", "tags");
      if (it.status === "pending") tags.append(el("span", "tag pending", "New suggestion"));
      else if (it.status === "hidden") tags.append(el("span", "tag hiddenst", "Hidden"));
      else tags.append(el("span", "tag", "Showing"));
      if (it.is_example) tags.append(el("span", "tag example", "Example"));
      d.append(tags, el("h3", "", it.title));
      if (it.description) d.append(el("p", "meta", it.description));
      var counts = "Up " + it.up + ", down " + it.down + ", net " + (it.up - it.down) + ", homes " + it.homes;
      if (it.waiting) counts += ". Waiting for an address check: " + it.waiting;
      d.append(el("p", "meta", counts));
      if (it.suggested_label) d.append(el("p", "meta", "From " + it.suggested_label));
      if (it.source_note) d.append(el("p", "meta", "Note: " + it.source_note));
      var acts = el("div", "actions");
      if (it.status === "pending" || it.status === "approved") {
        if (it.status === "pending") acts.append(button("btn small", { "data-a": "approve" }, "Approve"));
        acts.append(button("btn small danger", { "data-a": "hide" }, "Hide"));
      }
      if (it.status === "hidden") acts.append(button("btn small", { "data-a": "unhide" }, "Unhide"));
      d.append(acts);
      box.append(d);
    });

    var hb = $("homes");
    hb.replaceChildren();
    var watch = j.homes.filter(function (h) { return h.is_other || h.review_status !== "ok"; });
    if (!watch.length) hb.append(el("p", "meta", "None right now."));
    watch.forEach(function (h) {
      var d = el("div", "card");
      d.dataset.key = h.home_key;
      d.append(el("h3", "", h.label || h.home_key));
      d.append(el("p", "meta", "Status: " + h.review_status + ". Votes: " + h.votes));
      var acts = el("div", "actions");
      if (h.review_status !== "ok") acts.append(button("btn small", { "data-h": "approve_home" }, "Approve address"));
      if (h.review_status !== "rejected") acts.append(button("btn small danger", { "data-h": "reject_home" }, "Reject address"));
      d.append(acts);
      hb.append(d);
    });

    var tb = $("votes").querySelector("tbody");
    tb.replaceChildren();
    if (!j.votes.length) {
      var tr0 = document.createElement("tr");
      var td0 = el("td", "", "No votes yet.");
      td0.colSpan = 5;
      tr0.append(td0);
      tb.append(tr0);
    }
    j.votes.forEach(function (v) {
      var tr = document.createElement("tr");
      tr.dataset.id = String(v.issue_id);
      tr.dataset.key = v.home_key;
      tr.append(el("td", "", v.title));
      tr.append(el("td", "", v.home_label || v.home_key));
      tr.append(el("td", "", v.value === 1 ? "Up" : "Down"));
      tr.append(el("td", "", v.review_status === "ok" ? "Counted" : v.review_status));
      var td = document.createElement("td");
      td.append(button("btn small danger", { "data-v": "remove_vote" }, "Remove"));
      tr.append(td);
      tb.append(tr);
    });
  }

  function load() {
    return call("GET").then(function (j) {
      if (j._status !== 200) {
        token = "";
        try { sessionStorage.removeItem(KEY); } catch (e) { /* ignore */ }
        show($("panel"), false);
        show($("login"), true);
        $("loginErr").textContent = j._status === 429 ? "Too many tries. Please wait a bit." : "That token did not work.";
        show($("loginErr"), true);
        return;
      }
      try { sessionStorage.setItem(KEY, token); } catch (e) { /* ignore */ }
      show($("loginErr"), false);
      show($("login"), false);
      show($("panel"), true);
      render(j);
    });
  }

  function act(body, after) {
    call("POST", body).then(function (j) {
      if (j._status !== 200) { say(j.error || "Could not save.", true); return; }
      say("Saved.", false);
      if (after) after();
      load();
    });
  }

  $("loginBtn").addEventListener("click", function () {
    token = $("token").value.trim();
    show($("loginErr"), false);
    load();
  });
  $("token").addEventListener("keydown", function (e) {
    if (e.key === "Enter") $("loginBtn").click();
  });
  $("logoutBtn").addEventListener("click", function () {
    token = "";
    try { sessionStorage.removeItem(KEY); } catch (e) { /* ignore */ }
    $("token").value = "";
    show($("panel"), false);
    show($("login"), true);
    say("", false);
  });
  $("issues").addEventListener("click", function (e) {
    var b = e.target.closest("button[data-a]");
    if (!b) return;
    act({ action: b.getAttribute("data-a"), issue_id: Number(b.closest(".card").dataset.id) });
  });
  $("homes").addEventListener("click", function (e) {
    var b = e.target.closest("button[data-h]");
    if (!b) return;
    act({ action: b.getAttribute("data-h"), home_key: b.closest(".card").dataset.key });
  });
  $("votes").addEventListener("click", function (e) {
    var b = e.target.closest("button[data-v]");
    if (!b) return;
    var tr = b.closest("tr");
    act({ action: "remove_vote", issue_id: Number(tr.dataset.id), home_key: tr.dataset.key });
  });
  $("addBtn").addEventListener("click", function () {
    act({ action: "add", title: $("aTitle").value, description: $("aDesc").value }, function () {
      $("aTitle").value = "";
      $("aDesc").value = "";
    });
  });

  try { token = sessionStorage.getItem(KEY) || ""; } catch (e) { token = ""; }
  if (token) load();
})();
