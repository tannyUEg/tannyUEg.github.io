/* guide.js — interactive bits for the Unreal caveman guide.
   Plain JavaScript, no libraries. Every storage call is wrapped:
   the page must still work with storage blocked or a file:// origin. */
(function(){
  'use strict';

  /* ---------- tiny storage helpers (never throw) ---------- */
  var KEY = 'ueguide:';
  function load(k){ try{ return JSON.parse(localStorage.getItem(KEY + k)); }catch(e){ return null; } }
  function save(k, v){ try{ localStorage.setItem(KEY + k, JSON.stringify(v)); }catch(e){} }

  var page = 'page'; // set on DOMContentLoaded: this script loads in <head>, before <body> exists

  /* ---------- 1. quest steps: tick boxes, remembered per page ---------- */
  function initQuests(){
    var done = load('done:' + page) || {};
    var lists = document.querySelectorAll('ol.quest');
    var total = 0, count = 0;
    lists.forEach(function(ol, li){
      ol.querySelectorAll(':scope > li').forEach(function(item, i){
        var id = (ol.id || ('q' + li)) + '-' + i;
        var box = document.createElement('input');
        box.type = 'checkbox'; box.className = 'tick';
        box.setAttribute('aria-label', 'Mark step ' + (i + 1) + ' done');
        box.checked = !!done[id];
        item.classList.toggle('done', box.checked);
        box.addEventListener('change', function(){
          done[id] = box.checked; item.classList.toggle('done', box.checked);
          save('done:' + page, done); updateProg();
        });
        // the label is the big square you can hit; clicking anywhere on it ticks the box (2026-11-29)
        var hit = document.createElement('label');
        hit.className = 'tick-hit';
        hit.appendChild(box);
        item.appendChild(hit);
        total++;
      });
    });
    function updateProg(){
      count = 0; Object.keys(done).forEach(function(k){ if(done[k]) count++; });
      save('total:' + page, total);
      document.querySelectorAll('.page-prog').forEach(function(el){
        el.innerHTML = 'steps done on this page: <b>' + Math.min(count, total) + ' / ' + total + '</b>';
      });
    }
    if(total) updateProg();
  }

  /* index + hub cards show progress of the page they point at */
  function initCardProgress(){
    document.querySelectorAll('a.card[data-page]').forEach(function(card){
      // reference cards (the video library) have nothing to tick, so they show no progress at all
      if(card.getAttribute('data-prog') === 'off') return;
      var p = card.getAttribute('data-page');
      var d = load('done:' + p) || {}, t = load('total:' + p);
      var n = 0; Object.keys(d).forEach(function(k){ if(d[k]) n++; });
      var el = card.querySelector('.prog');
      if(!el){ el = document.createElement('span'); el.className = 'prog'; card.appendChild(el); }
      el.textContent = t ? (n >= t ? 'DONE ' + n + '/' + t : 'progress ' + n + '/' + t) : 'not started';
      // chapter cards with a team page get a second line (2026-12-01). "done" only once its Finish line is ticked.
      var tp = card.getAttribute('data-team');
      if(tp){
        var td = load('done:' + tp) || {}, tt = load('total:' + tp), tn = 0;
        Object.keys(td).forEach(function(k){ if(td[k]) tn++; });
        var line = card.querySelector('.team-prog');
        if(!line){ line = document.createElement('span'); line.className = 'team-prog'; card.appendChild(line); }
        line.textContent = (tt && tn >= tt) ? 'team side: done' : 'team side: not yet';
      }
    });
  }

  /* ---------- 2. video cards: play inline when served over http(s), else open YouTube ---------- */
  function initVideos(){
    var served = location.protocol === 'http:' || location.protocol === 'https:';
    document.querySelectorAll('.vid[data-yt]').forEach(function(card){
      var id = card.getAttribute('data-yt');
      var a = card.querySelector('a.thumb');
      if(!a) return;
      a.href = 'https://www.youtube.com/watch?v=' + id;
      a.target = '_blank'; a.rel = 'noopener';
      var img = a.querySelector('img');
      if(img && !img.getAttribute('src')){ img.src = 'https://i.ytimg.com/vi/' + id + '/hqdefault.jpg'; }
      // every card on a lesson page also links to its notes page (summary + chapter times)
      if(!card.querySelector('.notes-link') && document.body.getAttribute('data-page').indexOf('video') !== 0){
        var meta = card.querySelector('.meta');
        var prefix = document.body.hasAttribute('data-root') ? document.body.getAttribute('data-root') : '../';
        if(meta){
          var notesUrl = prefix + 'videos/v-' + id + '.html';
          var nl = document.createElement('a'); nl.className = 'notes-link';
          nl.href = notesUrl; nl.textContent = 'notes + skip-to times →';
          meta.appendChild(nl);
          // the title opens the same notes page, like a YouTube title opens the video's page (chosen 2026-11-29)
          var t = meta.querySelector('span.title');
          if(t){
            var ta = document.createElement('a'); ta.className = 'title'; ta.href = notesUrl;
            ta.innerHTML = t.innerHTML; t.replaceWith(ta);
          }
        }
      }
      if(!served) return; // double-clicked file: YouTube refuses embeds without a web address, so just link out
      a.addEventListener('click', function(e){ e.preventDefault(); embed(card, id, 0); });
    });
    // chapter links on video notes pages: jump the player when served, else open YouTube at that time
    document.querySelectorAll('ol.chapters a[data-t]').forEach(function(link){
      if(!served) return;
      link.addEventListener('click', function(e){
        var card = document.querySelector('.vid[data-yt]');
        if(!card) return;
        e.preventDefault();
        embed(card, card.getAttribute('data-yt'), +link.getAttribute('data-t'));
        card.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    });
  }
  /* inline snapshot under each video card: the gist + starred chapter jumps (data from videos/notes.js) */
  function ts(s){ s = +s; var h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60;
    return (h ? h + ':' + (m < 10 ? '0' : '') : '') + m + ':' + (x < 10 ? '0' : '') + x; }
  function initSnapshots(){
    var cards = document.querySelectorAll('.vid[data-yt]');
    if(!cards.length || (document.body.getAttribute('data-page') || '').indexOf('video') === 0) return;
    var root = document.body.hasAttribute('data-root') ? document.body.getAttribute('data-root') : '../';
    var s = document.createElement('script');
    s.src = root + 'videos/notes.js';
    s.onload = function(){
      var N = window.VIDEO_NOTES || {};
      var served = location.protocol === 'http:' || location.protocol === 'https:';
      cards.forEach(function(card){
        var id = card.getAttribute('data-yt'), n = N[id], meta = card.querySelector('.meta');
        if(!n || !meta || card.querySelector('.snap')) return;
        var box = document.createElement('div'); box.className = 'snap';
        var html = '<ul>' + n.gist.map(function(g){ return '<li>' + g.replace(/</g, '&lt;') + '</li>'; }).join('') + '</ul>';
        if(n.stars.length){
          html += '<div class="jumps"><span>skip to:</span>' + n.stars.map(function(p){
            return '<a href="https://www.youtube.com/watch?v=' + id + '&t=' + p[0] + 's" data-t="' + p[0] + '" target="_blank" rel="noopener"><b>' + ts(p[0]) + '</b> ' + p[1].replace(/</g, '&lt;') + '</a>';
          }).join('') + '</div>';
        }
        box.innerHTML = html;
        meta.appendChild(box);
        if(served){
          box.querySelectorAll('a[data-t]').forEach(function(a){
            a.addEventListener('click', function(e){ e.preventDefault(); embed(card, id, +a.getAttribute('data-t')); });
          });
        }
      });
    };
    document.head.appendChild(s);
  }
  function embed(card, id, start){
    var old = card.querySelector('a.thumb, iframe');
    var f = document.createElement('iframe');
    f.src = 'https://www.youtube-nocookie.com/embed/' + id + '?autoplay=1&rel=0' + (start ? '&start=' + start : '');
    f.title = (card.querySelector('.title') || {}).textContent || 'video';
    f.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture';
    f.allowFullscreen = true;
    if(old) old.replaceWith(f); else card.insertBefore(f, card.firstChild);
  }

  /* ---------- 3. quizzes: click an answer, get told why ---------- */
  function initQuizzes(){
    document.querySelectorAll('.quiz').forEach(function(q){
      var btns = q.querySelectorAll('.opts button');
      var why = q.querySelector('.why');
      btns.forEach(function(b){
        b.addEventListener('click', function(){
          var right = b.hasAttribute('data-ok');
          btns.forEach(function(x){ x.classList.remove('picked'); });
          b.classList.add('picked', right ? 'right' : 'wrong');
          if(right){
            btns.forEach(function(x){ x.disabled = true; });
            q.classList.add('solved');
            if(why) why.hidden = false;
          } else {
            b.disabled = true;
          }
        });
      });
    });
  }

  /* ---------- 4. flip cards: Unity word on front, Unreal word on back ---------- */
  function initFlips(){
    document.querySelectorAll('.flips').forEach(function(box){
      var cards = box.querySelectorAll('button.flip');
      var all = box.parentElement.querySelector('.flip-all');
      // the "flip all" label always tells the truth, however the cards were flipped (2026-11-29:
      // it used to update only when the button itself was pressed)
      function sync(){
        if(!all) return;
        var anyClosed = Array.prototype.some.call(cards, function(c){ return !c.classList.contains('flipped'); });
        all.textContent = anyClosed ? 'flip all' : 'hide all answers';
      }
      cards.forEach(function(b){
        b.setAttribute('aria-pressed', 'false');
        b.addEventListener('click', function(){
          var on = b.classList.toggle('flipped');
          b.setAttribute('aria-pressed', on ? 'true' : 'false');
          sync();
        });
      });
      if(all){
        all.addEventListener('click', function(){
          var anyClosed = Array.prototype.some.call(cards, function(c){ return !c.classList.contains('flipped'); });
          cards.forEach(function(c){ c.classList.toggle('flipped', anyClosed); c.setAttribute('aria-pressed', anyClosed ? 'true' : 'false'); });
          sync();
        });
        sync();
      }
    });
  }

  /* ---------- topic cards (2026-12-01): tabs What? / Why? / How? / Alone, joining, starting ----------
     Markup: .topic > .qtabs[role=tablist] > button[role=tab][aria-controls=panelId], then div.qpanel[role=tabpanel].
     Without JS every panel shows. With JS the others get hidden="until-found", so the browser's find (Ctrl+F)
     can still reach their text: Chrome opens the panel and fires "beforematch", and we switch the tab to match. */
  function initTopics(){
    document.querySelectorAll('.topic').forEach(function(topic){
      // short form (2026-12-01): panels carry data-tab="What?" and the tab row is built here
      if(!topic.querySelector('.qtabs')){
        var ps = topic.querySelectorAll(':scope > .qpanel[data-tab]');
        if(ps.length){
          var row = document.createElement('div');
          row.className = 'qtabs'; row.setAttribute('role', 'tablist');
          var h = topic.querySelector(':scope > h3');
          row.setAttribute('aria-label', h ? h.textContent : 'Questions');
          ps.forEach(function(p){
            var b = document.createElement('button');
            b.type = 'button'; b.setAttribute('role', 'tab');
            b.id = p.id + '-tab'; b.setAttribute('aria-controls', p.id);
            b.textContent = p.getAttribute('data-tab');
            p.setAttribute('role', 'tabpanel'); p.setAttribute('aria-labelledby', b.id);
            row.appendChild(b);
          });
          topic.insertBefore(row, ps[0]);
        }
      }
      wireTabs(Array.prototype.slice.call(topic.querySelectorAll('.qtabs [role="tab"]')));
    });
  }

  /* one tab row: click, arrow keys / Home / End (roving tabindex), Ctrl+F opens a hidden panel (beforematch),
     and panel.__selectTab() for links to a panel. Used by the card tabs and the Alone / Joining / Starting sub-tabs. */
  function wireTabs(tabs){
    var panels = tabs.map(function(t){ return document.getElementById(t.getAttribute('aria-controls')); });
    function select(i, focus){
      tabs.forEach(function(t, j){
        var on = j === i;
        t.setAttribute('aria-selected', on ? 'true' : 'false');
        t.tabIndex = on ? 0 : -1;
        t.classList.toggle('on', on);
        var p = panels[j];
        if(!p) return;
        if(on) p.removeAttribute('hidden'); else p.setAttribute('hidden', 'until-found');
      });
      if(focus) tabs[i].focus();
    }
    tabs.forEach(function(t, i){
      t.addEventListener('click', function(){ select(i); });
      t.addEventListener('keydown', function(e){
        var n = tabs.length, k = e.key, to = null;
        if(k === 'ArrowRight') to = (i + 1) % n;
        else if(k === 'ArrowLeft') to = (i - 1 + n) % n;
        else if(k === 'Home') to = 0;
        else if(k === 'End') to = n - 1;
        if(to !== null){ e.preventDefault(); select(to, true); }
      });
      if(panels[i]){
        panels[i].addEventListener('beforematch', function(){ select(i); });
        panels[i].__selectTab = function(){ select(i); };
      }
    });
    if(tabs.length) select(0);
  }

  /* sub-tabs (2026-12-03): every card's table.who (rows ALONE / JOINING / STARTING) becomes three tabs.
     Without JS the plain table stays, which also keeps the page easy for other tools and AI agents to read.
     Panel ids are <panel id>-alone / -joining / -starting, so #commit-who-starting opens that one. */
  function initSubTabs(){
    document.querySelectorAll('.topic table.who').forEach(function(tb){
      var host = tb.closest('.qpanel'), base = host ? host.id : 'who';
      var wrap = document.createElement('div'); wrap.className = 'who-sub';
      var bar = document.createElement('div'); bar.className = 'subtabs'; bar.setAttribute('role', 'tablist');
      bar.setAttribute('aria-label', 'Alone, joining or starting');
      wrap.appendChild(bar);
      var tabs = [];
      Array.prototype.forEach.call(tb.querySelectorAll('tr'), function(r){
        var th = r.querySelector('th'), td = r.querySelector('td');
        if(!th || !td) return;
        var label = th.textContent.trim(), key = label.toLowerCase().replace(/[^a-z]+/g, '-');
        var b = document.createElement('button');
        b.type = 'button'; b.setAttribute('role', 'tab');
        b.id = base + '-' + key + '-tab'; b.setAttribute('aria-controls', base + '-' + key);
        b.textContent = label.charAt(0) + label.slice(1).toLowerCase();
        var pane = document.createElement('div');
        pane.className = 'subpanel'; pane.id = base + '-' + key;
        pane.setAttribute('role', 'tabpanel'); pane.setAttribute('aria-labelledby', b.id);
        while(td.firstChild) pane.appendChild(td.firstChild);
        bar.appendChild(b); wrap.appendChild(pane); tabs.push(b);
      });
      if(tabs.length < 2) return;
      tb.parentNode.replaceChild(wrap, tb);
      wireTabs(tabs);
    });
  }

  /* a link to a fold opens it: the browser scrolls to a closed <details> and leaves it shut.
     A link to one tab of a topic card (#lock-how) selects that tab and scrolls to the card. */
  function openTarget(){
    var id = decodeURIComponent(location.hash.slice(1));
    var el = id && document.getElementById(id);
    if(!el) return;
    var tabbed = false;  // open every fold and select every tab (card tab, then sub-tab) on the way up
    for(var e = el; e; e = e.parentElement){
      if(e.tagName === 'DETAILS') e.open = true;
      if(e.__selectTab){ e.__selectTab(); tabbed = true; }
    }
    var card = tabbed && el.closest('.topic');
    if(card){ card.scrollIntoView(); return; }
    el.scrollIntoView();
  }
  function initTargets(){
    window.addEventListener('hashchange', openTarget);
    document.addEventListener('click', function(e){
      var a = e.target.closest && e.target.closest('a[href^="#"]');
      if(a && a.getAttribute('href') === location.hash) setTimeout(openTarget, 0);
    });
    openTarget();
    // the browser's own jump to #id can land after this script ran (it put a tab panel at the top and hid the
    // card's title and tabs above the screen, 2026-12-01). Run once more after the page has fully loaded.
    window.addEventListener('load', function(){ setTimeout(openTarget, 0); });
  }

  /* ---------- 5. jump playground: real UE units (cm, cm/s), world gravity 980 cm/s^2 ---------- */
  function initJump(){
    var root = document.getElementById('jumplab');
    if(!root) return;
    var vz = root.querySelector('#jl-vz'), gs = root.querySelector('#jl-gs'), ws = root.querySelector('#jl-ws');
    var out = root.querySelector('.jl-out'), path = root.querySelector('#jl-path'), dude = root.querySelector('#jl-dude');
    var ruler = root.querySelector('#jl-ruler');
    function fmt(n, d){ return Number(n).toFixed(d === undefined ? 0 : d); }
    function draw(){
      var v = +vz.value, g = 980 * (+gs.value), w = +ws.value;
      root.querySelector('[data-show="vz"]').textContent = fmt(v);
      root.querySelector('[data-show="gs"]').textContent = fmt(gs.value, 2);
      root.querySelector('[data-show="ws"]').textContent = fmt(w);
      var h = g > 0 ? (v * v) / (2 * g) : 9999;     // apex height, cm
      var t = g > 0 ? (2 * v) / g : 0;               // airtime, s
      var dist = w * t;                              // running jump length, cm
      // svg: 600 x 220 viewBox, ground at y=190, 1 px = 1 cm horizontally scaled to fit 1200 cm
      var sx = 560 / 1200, sy = 150 / 400, x0 = 30, y0 = 190, pts = [];
      for(var i = 0; i <= 40; i++){
        var tt = t * i / 40;
        var x = x0 + Math.min(w * tt, 1200) * sx;
        var y = y0 - Math.min(v * tt - 0.5 * g * tt * tt, 400) * sy;
        pts.push((i ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1));
      }
      path.setAttribute('d', pts.join(' '));
      dude.setAttribute('y', (y0 - Math.min(h, 400) * sy - 18).toFixed(1));
      dude.setAttribute('x', (x0 + Math.min(w * t / 2, 1200) * sx - 6).toFixed(1));
      var vs = h < 30 ? 'a hop' : h < 60 ? 'a step-up' : h < 100 ? 'a crate (~1 m is tall for a jump)' : h < 160 ? 'over a waist-high wall' : h < 260 ? 'superhero' : 'moon man';
      out.innerHTML = 'Peak height <b>' + fmt(h) + ' cm</b> (' + vs + ') &middot; airtime <b>' + fmt(t, 2) + ' s</b> &middot; running jump length <b>' + fmt(dist) + ' cm</b>';
    }
    [vz, gs, ws].forEach(function(r){ r.addEventListener('input', draw); });
    root.querySelectorAll('[data-preset]').forEach(function(b){
      b.addEventListener('click', function(){
        var p = b.getAttribute('data-preset').split(',');
        vz.value = p[0]; gs.value = p[1]; ws.value = p[2]; draw();
      });
    });
    if(ruler){
      var s = '';
      for(var c = 0; c <= 400; c += 100){ var yy = 190 - c * (150 / 400); s += '<line x1="22" x2="590" y1="' + yy + '" y2="' + yy + '" class="d-zone"/><text x="2" y="' + (yy + 4) + '" class="d-s">' + c + '</text>'; }
      ruler.innerHTML = s;
    }
    draw();
  }

  /* ---------- 6. net-mode simulator: what exists on THIS machine ---------- */
  var NET = {
    rows: ['GameMode (the rules)', 'GameState (score, match clock)', 'PlayerController', 'PlayerState (name, kills)', 'Pawn / Character (bodies)', 'HUD + widgets (UI)', 'Draws a picture (has a window)'],
    modes: {
      standalone: { label: 'Standalone (single player)', cells: ['yes', 'yes', 'yours', 'yes', 'yes', 'yes', 'yes'],
        say: 'One machine, no network. Everything lives here. This is where Unity habits feel at home.' },
      listen: { label: 'Listen server (the host player)', cells: ['yes (only here)', 'yes', 'EVERYONE\'s', 'everyone\'s', 'everyone\'s', 'yours only', 'yes'],
        say: 'The host is the server AND a player. It holds every player\'s controller. If the host quits, the match ends.' },
      dedicated: { label: 'Dedicated server (no player)', cells: ['yes (only here)', 'yes', 'EVERYONE\'s', 'everyone\'s', 'everyone\'s', 'none', 'no'],
        say: 'A headless machine in a data center. No screen, no UI, no local player. It only runs the rules.' },
      client: { label: 'Client (a joined player)', cells: ['NO', 'yes (a copy)', 'yours only', 'everyone\'s (copies)', 'nearby ones (copies)', 'yours only', 'yes'],
        say: 'A client never has the GameMode. It gets copies of things from the server and can only ask the server to do stuff.' }
    }
  };
  function initNetSim(){
    var root = document.getElementById('netsim');
    if(!root) return;
    var tbody = root.querySelector('tbody'), say = root.querySelector('.ns-say');
    function show(k){
      var m = NET.modes[k];
      root.querySelectorAll('[data-mode]').forEach(function(b){ b.classList.toggle('on', b.getAttribute('data-mode') === k); b.setAttribute('aria-pressed', b.getAttribute('data-mode') === k ? 'true' : 'false'); });
      tbody.innerHTML = NET.rows.map(function(r, i){
        var c = m.cells[i], cls = /^(NO|no|none)$/.test(c) ? 'ns-no' : 'ns-yes';
        return '<tr><td>' + r + '</td><td class="' + cls + '">' + c + '</td></tr>';
      }).join('');
      say.textContent = m.say;
    }
    root.querySelectorAll('[data-mode]').forEach(function(b){ b.addEventListener('click', function(){ show(b.getAttribute('data-mode')); }); });
    show('listen');
  }

  /* ---------- 7. provider picker: three questions, one answer ---------- */
  var PICK = {
    start: { q: 'Where will players get your game?', a: [['Steam only', 'steam1'], ['Epic store, or several stores / consoles', 'eos1'], ['Just me and friends for now (LAN / testing)', 'r_lan']] },
    steam1: { q: 'How many players in one match?', a: [['2 to 8 friends (co-op)', 'r_steam'], ['16+ or competitive (cheating matters)', 'ded1']] },
    eos1: { q: 'How many players in one match?', a: [['2 to 8 friends (co-op)', 'r_eos'], ['16+ or competitive (cheating matters)', 'ded1']] },
    ded1: { q: 'Can you handle C++, a source-built engine and a monthly server bill?', a: [['Not yet', 'r_notyet'], ['Yes, want the simplest host', 'r_edgegap'], ['Yes, already live in Amazon AWS', 'r_gamelift'], ['Yes, already live in Microsoft Azure / PlayFab', 'r_playfab']] },
    r_lan: { r: 'LAN / direct IP', href: 'online/lan.html', why: 'Free, no accounts. Learn replication here first; every other option builds on it.' },
    r_steam: { r: 'Steam (listen server through the Steam relay)', href: 'online/steam.html', why: 'One player hosts; Steam handles friends, invites and NAT for free. Cost: the $100 Steam Direct fee per game.' },
    r_eos: { r: 'Epic Online Services (EOS) P2P', href: 'online/eos.html', why: 'Free, works across stores and platforms. A little more setup in the Epic Developer Portal.' },
    r_notyet: { r: 'Start with Steam or EOS listen servers', href: 'learn/10-online-options.html', why: 'Ship co-op with a player host first. Dedicated servers are a second project, not a first one.' },
    r_edgegap: { r: 'Edgegap', href: 'online/edgegap.html', why: 'Pay per minute, free tier, Unreal plugin and a Docker route. Fewest cloud concepts to learn.' },
    r_gamelift: { r: 'Amazon GameLift Servers', href: 'online/gamelift.html', why: 'Plugin 3.4.x supports UE 5.8. Most knobs, most AWS concepts to learn.' },
    r_playfab: { r: 'Azure PlayFab Multiplayer Servers', href: 'online/playfab.html', why: 'Free evaluation hours, lobbies and matchmaking in the same service. GSDK plugin for Unreal.' }
  };
  function initPicker(){
    var root = document.getElementById('picker');
    if(!root) return;
    var base = root.getAttribute('data-base') || '';
    var stage = root.querySelector('.pk-stage'), trail = [];
    function go(k){
      var n = PICK[k];
      if(n.r){
        stage.innerHTML = '<p class="pk-res">Go with: <b>' + n.r + '</b></p><p>' + n.why + '</p>' +
          '<p><a href="' + base + n.href + '">Open that page</a></p>';
      } else {
        stage.innerHTML = '<p class="pk-q">' + n.q + '</p><div class="opts">' + n.a.map(function(x){
          return '<button type="button" data-go="' + x[1] + '">' + x[0] + '</button>'; }).join('') + '</div>';
        stage.querySelectorAll('[data-go]').forEach(function(b){ b.addEventListener('click', function(){ trail.push(k); go(b.getAttribute('data-go')); }); });
      }
      var back = root.querySelector('.pk-back');
      back.hidden = trail.length === 0;
    }
    root.querySelector('.pk-back').addEventListener('click', function(){ if(trail.length) go(trail.pop()); });
    root.querySelector('.pk-reset').addEventListener('click', function(){ trail = []; go('start'); });
    go('start');
  }

  /* ---------- map: reset my progress, in two steps (2026-11-30) ----------
     Step 1 "Reset my progress" -> step 2 shows [Keep my ticks] [Yes, wipe all ticks].
     "Keep" sits where the first button was and takes focus, so a double-click lands on the safe one.
     Step 2 times out back to step 1. Only keys starting with 'ueguide:' are removed. */
  function savedKeys(){
    var out = [];
    try{ for(var i = 0; i < localStorage.length; i++){ var k = localStorage.key(i); if(k && k.indexOf(KEY) === 0) out.push(k); } }
    catch(e){ return null; }
    return out;
  }
  function countTicks(keys){
    var ticks = 0, pages = 0;
    keys.forEach(function(k){
      if(k.indexOf(KEY + 'done:') !== 0) return;
      var d = load(k.slice(KEY.length)) || {}, n = 0;
      Object.keys(d).forEach(function(x){ if(d[x]) n++; });
      if(n){ ticks += n; pages++; }
    });
    return { ticks: ticks, pages: pages };
  }
  function initReset(){
    var box = document.querySelector('[data-reset]');
    if(!box) return;
    box.innerHTML = '<div class="opts" role="group" aria-label="Reset progress"></div><p class="reset-status" role="status" aria-live="polite"></p>';
    var row = box.querySelector('.opts'), status = box.querySelector('.reset-status'), timer = null;
    function btn(label, cls){ var b = document.createElement('button'); b.type = 'button'; b.textContent = label; if(cls) b.className = cls; return b; }

    function idle(msg){
      clearTimeout(timer);
      row.innerHTML = '';
      var keys = savedKeys();
      var start = btn('Reset my progress');
      row.appendChild(start);
      if(keys === null){
        start.disabled = true;
        status.textContent = msg || 'This browser is blocking saved progress, so there is nothing to reset.';
        return start;
      }
      var c = countTicks(keys);
      if(!c.ticks){
        start.disabled = true;
        status.textContent = msg || 'Nothing saved yet. Tick a step on any page and it shows up here.';
      } else {
        status.textContent = msg || (c.ticks + (c.ticks === 1 ? ' tick' : ' ticks') + ' saved on ' + c.pages + (c.pages === 1 ? ' page' : ' pages') + ', in this browser only.');
      }
      start.addEventListener('click', function(){ armed(c); });
      return start;
    }
    // after a step the button that had focus is gone; put focus on the new button, or on the message if it is disabled
    function land(b){
      if(b && !b.disabled){ b.focus(); return; }
      status.tabIndex = -1; status.focus();
    }
    function armed(c){
      row.innerHTML = '';
      var keep = btn('Keep my ticks'), wipe = btn('Yes, wipe all ticks', 'wipe');
      row.appendChild(keep); row.appendChild(wipe);
      status.textContent = 'This removes ' + (c.ticks === 1 ? 'your 1 tick' : 'all ' + c.ticks + ' ticks') + ' and cannot be undone. Nothing is wiped unless you press the red button.';
      keep.focus();
      keep.addEventListener('click', function(){ land(idle('Kept. Nothing was wiped.')); });
      wipe.addEventListener('click', function(){
        var keys = savedKeys() || [];
        keys.forEach(function(k){ try{ localStorage.removeItem(k); }catch(e){} });
        initCardProgress();
        var left = savedKeys();
        land(idle(left && left.length ? 'Some ticks could not be removed. Reload the page and try again.' : 'Wiped. Every card is back to "not started".'));
      });
      timer = setTimeout(function(){
        var hadFocus = box.contains(document.activeElement); // only move focus if it was in here; never steal it
        var s = idle('Timed out. Nothing was wiped.');
        if(hadFocus) land(s);
      }, 8000);
    }
    idle();
  }

  document.addEventListener('DOMContentLoaded', function(){
    page = document.body.getAttribute('data-page') || 'page';
    initQuests(); initCardProgress(); initVideos(); initSnapshots(); initQuizzes(); initFlips(); initJump(); initNetSim(); initPicker(); initSubTabs(); initTopics(); initTargets(); initReset();
  });
})();
