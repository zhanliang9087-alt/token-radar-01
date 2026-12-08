// Token Radar's dashboard. It reads window.RADAR (written beside dashboard/
// by main.ts) and renders the ranked board, a filterable table, a
// per-protocol detail view with the model's own inputs and the protocol's
// farm plan, the live-token comparables, and the methodology. No network:
// every byte it shows is in data.js.
//
// Hash routes, so a view can be linked and screenshotted:
//   (empty)            the board
//   #detail/<slug>     one protocol's detail view
//   #filter/<params>   the board with filters applied, e.g.
//                      #filter/category=Lending&watchlist=1
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('board');
  app.setAttribute('aria-busy', 'false');

  var state = {
    q: '', category: 'all', chain: 'all', minTvl: 0, watchlist: false,
    tab: 'pre-token', sort: 'implied', dir: -1, selected: null, shown: 50,
  };

  var usd0 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd0.format(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }
  function fmtMult(n) { return 'x' + n.toFixed(2); }

  // The model in one function: the page recomputes a row from the snapshot
  // figures and checks the number board.json carries, so the page's code and
  // the board's data are visibly the same arithmetic.
  function impliedOf(row, model) {
    var growth = Math.min(model.growth_cap, Math.max(model.growth_floor, row.change_7d === null ? 0 : row.change_7d));
    var growthMult = 1 + (growth / 100) * model.growth_weight;
    var age = row.age_days === null ? null : row.age_days;
    var maturity = age === null ? model.unknown_age_multiplier
      : model.maturity_floor + (Math.min(Math.max(age, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
    var chainMult = 1 + model.chain_step * Math.min(Math.max(row.chains.length - 1, 0), model.chain_max_extra);
    return Math.max(1, Math.round(row.tvl_usd * row.category_multiple * growthMult * maturity * chainMult));
  }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k === 'html') node.innerHTML = attrs[k];
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
      else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    }
    return node;
  }

  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;'); }

  function categoriesOf(rows) {
    var seen = {};
    rows.forEach(function (r) { if (r.category) seen[r.category] = true; });
    return Object.keys(seen).sort();
  }
  function chainsOf(rows) {
    var seen = {};
    rows.forEach(function (r) { r.chains.forEach(function (c) { seen[c] = true; }); });
    return Object.keys(seen).sort();
  }

  function filteredRows() {
    var rows = DATA.rows.filter(function (r) {
      if (state.watchlist && DATA.watchlist.indexOf(r.slug) < 0) return false;
      if (state.category !== 'all' && r.category !== state.category) return false;
      if (state.chain !== 'all' && r.chains.indexOf(state.chain) < 0) return false;
      if (r.tvl_usd < state.minTvl) return false;
      if (state.q) {
        var q = state.q.toLowerCase();
        if (r.name.toLowerCase().indexOf(q) < 0 && r.slug.toLowerCase().indexOf(q) < 0
          && (r.category || '').toLowerCase().indexOf(q) < 0) return false;
      }
      return true;
    });
    var key = state.sort;
    rows.sort(function (a, b) {
      var va = key === 'implied' ? a.implied_value_usd : key === 'tvl' ? a.tvl_usd
        : key === 'growth' ? (a.change_7d === null ? -999 : a.change_7d)
        : key === 'age' ? (a.age_days === null ? -1 : a.age_days) : a.rank;
      var vb = key === 'implied' ? b.implied_value_usd : key === 'tvl' ? b.tvl_usd
        : key === 'growth' ? (b.change_7d === null ? -999 : b.change_7d)
        : key === 'age' ? (b.age_days === null ? -1 : b.age_days) : b.rank;
      return (va - vb) * state.dir;
    });
    return rows;
  }

  function sortButton(label, key) {
    var arrow = state.sort === key ? (state.dir === -1 ? ' ▼' : ' ▲') : '';
    return el('button', { type: 'button', onclick: function () {
      if (state.sort === key) state.dir = -state.dir;
      else { state.sort = key; state.dir = -1; }
      render();
    } }, label + arrow);
  }

  function boardTable(rows) {
    var shown = rows.slice(0, state.shown);
    var table = el('table', {},
      el('thead', {},
        el('tr', {},
          el('th', {}, sortButton('Rank', 'rank')),
          el('th', {}, 'Protocol'),
          el('th', {}, 'Category'),
          el('th', {}, 'Chains'),
          el('th', { class: 'num' }, sortButton('TVL', 'tvl')),
          el('th', { class: 'num' }, sortButton('7d', 'growth')),
          el('th', { class: 'num' }, sortButton('Age', 'age')),
          el('th', { class: 'num' }, sortButton('Implied value', 'implied')),
          el('th', { class: 'num' }, 'Multiple'))),
      el('tbody', {}, shown.map(function (r) {
        var watch = DATA.watchlist.indexOf(r.slug) >= 0;
        var change = el('span', { class: (r.change_7d === null ? '' : r.change_7d >= 0 ? 'up' : 'down') }, fmtPct(r.change_7d));
        return el('tr', { class: r.rank <= 3 ? 'top3' : '', onclick: function () { location.hash = '#detail/' + r.slug; } },
          el('td', {}, el('span', { class: 'rank-badge' }, String(r.rank))),
          el('td', {}, el('span', { class: 'name' }, r.name), watch ? el('span', { class: 'tag' }, 'watchlist') : null,
            el('div', { class: 'sub' }, r.slug)),
          el('td', {}, r.category || '—'),
          el('td', {}, r.chains.slice(0, 2).join(', ') + (r.chains.length > 2 ? ' +' + (r.chains.length - 2) : '')),
          el('td', { class: 'num' }, fmtUsd(r.tvl_usd)),
          el('td', { class: 'num' }, change),
          el('td', { class: 'num' }, fmtAge(r.age_days)),
          el('td', { class: 'num' }, el('b', {}, fmtUsd(r.implied_value_usd))),
          el('td', { class: 'num' }, fmtMult(r.category_multiple)));
      })));
    var wrap = el('div', { class: 'panel' }, table,
      el('div', { class: 'foot' },
        el('span', {}, 'Showing ' + shown.length + ' of ' + rows.length + ' protocols · click a row for its detail view and farm plan.'),
        el('span', {}, 'Implied value is this radar\u2019s own claim, not a prediction.')));
    if (rows.length > state.shown) {
      wrap.appendChild(el('button', { class: 'more', type: 'button', onclick: function () { state.shown += 50; render(); } },
        'Show 50 more (' + (rows.length - state.shown) + ' left)'));
    }
    return wrap;
  }

  function liveTable() {
    var table = el('table', {},
      el('thead', {},
        el('tr', {},
          el('th', {}, '#'), el('th', {}, 'Protocol'), el('th', {}, 'Category'), el('th', {}, 'Chains'),
          el('th', { class: 'num' }, 'TVL'), el('th', { class: 'num' }, 'Market cap'), el('th', { class: 'num' }, 'MCap / TVL'))),
      el('tbody', {}, DATA.live.map(function (r, i) {
        return el('tr', { onclick: function () {} },
          el('td', {}, el('span', { class: 'rank-badge' }, String(i + 1))),
          el('td', {}, el('span', { class: 'name' }, r.name), el('div', { class: 'sub' }, r.slug)),
          el('td', {}, r.category || '—'),
          el('td', {}, r.chains.slice(0, 2).join(', ') + (r.chains.length > 2 ? ' +' + (r.chains.length - 2) : '')),
          el('td', { class: 'num' }, fmtUsd(r.tvl_usd)),
          el('td', { class: 'num' }, fmtUsd(r.mcap_usd)),
          el('td', { class: 'num' }, r.mcap_tvl === null ? 'n/a' : fmtMult(r.mcap_tvl)));
      })));
    return el('div', { class: 'panel' }, table,
      el('div', { class: 'foot' },
        el('span', {}, 'These protocols already trade. Their market cap over TVL is the comparable the model prices pre-token protocols against.'),
        el('span', {}, 'Global median multiple: ' + fmtMult(DATA.global_multiple))));
  }

  function modelCell(label, value, note, frac) {
    var cell = el('div', { class: 'model-cell' },
      el('b', {}, value), el('span', {}, label + (note ? ' · ' + note : '')));
    if (frac !== undefined && frac !== null) {
      cell.appendChild(el('div', { class: 'bar' }, el('i', { style: 'width:' + Math.round(Math.max(0, Math.min(1, frac)) * 100) + '%' })));
    }
    return cell;
  }

  function detailView(row) {
    var m = DATA.model;
    var recomputed = impliedOf(row, m);
    var match = recomputed === row.implied_value_usd;
    var section = el('section', { class: 'detail', 'aria-label': 'Protocol detail' },
      el('button', { class: 'back', type: 'button', onclick: function () { location.hash = ''; } }, '← Back to the board'),
      el('h2', {}, row.name),
      el('div', { class: 'meta' }, row.slug + ' · ' + (row.category || 'Uncategorized') + ' · ' + row.chains.join(', ')
        + ' · listed ' + (row.listed_at || 'unknown') + ' · ' + fmtAge(row.age_days) + ' old'),
      el('h3', {}, 'Implied value: ' + fmtUsd(row.implied_value_usd)),
      el('div', { class: 'model-grid' },
        modelCell('TVL', fmtUsd(row.tvl_usd), 'the base', Math.min(1, row.tvl_usd / 3e9)),
        modelCell('Category multiple', fmtMult(row.category_multiple),
          row.comparables > 0 ? row.comparables + ' live comparables' : 'global fallback', row.category_multiple / 1.5),
        modelCell('7-day growth', fmtPct(row.change_7d), 'growth ×' + row.growth_multiplier.toFixed(2),
          row.change_7d === null ? 0.5 : Math.min(1, Math.max(0, (row.change_7d + 50) / 150))),
        modelCell('Maturity', '×' + row.maturity_multiplier.toFixed(2), fmtAge(row.age_days) + ' with no token',
          (row.maturity_multiplier - 0.7) / 0.3),
        modelCell('Chains', '×' + row.chain_multiplier.toFixed(2), row.chains.length + ' chain' + (row.chains.length === 1 ? '' : 's'),
          Math.min(1, row.chains.length / 6)),
        modelCell('Recomputed', fmtUsd(recomputed), match ? 'matches the board' : 'differs from the board', null)),
      el('h3', {}, 'How to farm it'),
      el('ol', { class: 'steps' }, row.farm_steps.map(function (s, i) {
        return el('li', {}, el('b', {}, 'Step ' + (i + 1) + '. '), document.createTextNode(s));
      })),
      el('p', { class: 'note' }, 'This radar records no token for ' + row.name
        + ' in the snapshot; that is DefiLlama\u2019s record, not proof it has none. '
        + 'A launch is never guaranteed, and the implied value is this radar\u2019s own claim.'));
    return section;
  }

  function methodSection() {
    var m = DATA.model;
    return el('section', { class: 'method' },
      el('h2', {}, 'How the model works'),
      el('p', {}, 'Implied value = TVL × category multiple × growth × maturity × chains. '
        + 'The category multiple is the median market-cap-to-TVL ratio of the live-token protocols in the same category '
        + '(at least ' + m.min_comparables + ' of them), clamped to ' + m.multiple_floor + '–' + m.multiple_cap
        + '; categories with too few comparables use the global median of ' + fmtMult(DATA.global_multiple) + '. '
        + 'Growth is the 7-day TVL change, clamped to ' + m.growth_floor + '%–' + m.growth_cap + '%, weighted ×' + m.growth_weight + '. '
        + 'Maturity runs from ×' + m.maturity_floor + ' to ×' + (m.maturity_floor + m.maturity_range) + ' over '
        + m.maturity_days + ' days tracked with no token; an unknown listing date scores ×' + m.unknown_age_multiplier + '. '
        + 'Each extra chain adds ×' + m.chain_step + ', up to ' + m.chain_max_extra + ' extra chains. '
        + 'No protocol name is ever special-cased: the same function scores every row.'),
      el('div', { class: 'panel' },
        el('table', {},
          el('thead', {}, el('tr', {}, el('th', {}, 'Category'), el('th', { class: 'num' }, 'Live comparables'), el('th', { class: 'num' }, 'Multiple'))),
          el('tbody', {}, DATA.categories.map(function (c) {
            return el('tr', { onclick: function () {} },
              el('td', {}, c.category), el('td', { class: 'num' }, String(c.comparables)), el('td', { class: 'num' }, fmtMult(c.multiple)));
          })))),
      el('p', { class: 'note' }, 'Snapshot: ' + esc(DATA.source) + ', as of ' + DATA.as_of
        + '. The watchlist is the floor ($' + (DATA.floor_usd / 1e6) + 'M TVL, no token recorded, not a wrapped or staked product of one that trades), '
        + 'never the ceiling: the board also ranks ' + DATA.early_size + ' pre-token protocols below it.'));
  }

  function render() {
    while (app.firstChild) app.removeChild(app.firstChild);
    var top = DATA.rows[0];
    var wrap = el('div', { class: 'wrap' });
    wrap.appendChild(el('header', { class: 'top' },
      el('div', {},
        el('div', { class: 'brand' }, el('span', { class: 'mark' }), el('span', { class: 'brand-name' }, 'Token Radar · ' + DATA.model_version)),
        el('h1', {}, 'Pre-token protocols, ranked by what their launch would be worth')),
      el('div', { class: 'top-meta' },
        el('span', {}, 'Snapshot ' + DATA.as_of), el('span', {}, 'DefiLlama protocols'))));
    wrap.appendChild(el('div', { class: 'lede' },
      el('p', {}, 'Every protocol DefiLlama tracks that records no token yet, ranked by an implied value '
        + 'priced off the tokens that already trade. ', el('b', {}, 'Top pick: ' + (top ? top.name : '—') + ' at ' + fmtUsd(top ? top.implied_value_usd : 0) + '.'),
        ' Click any row for its model breakdown and farm plan.')));
    wrap.appendChild(el('div', { class: 'facts' },
      el('div', { class: 'fact' }, el('b', {}, String(DATA.board_size)), el('span', {}, 'protocols ranked')),
      el('div', { class: 'fact' }, el('b', {}, String(DATA.watchlist_size)), el('span', {}, 'on the watchlist')),
      el('div', { class: 'fact' }, el('b', {}, String(DATA.early_size)), el('span', {}, 'early finds below the floor')),
      el('div', { class: 'fact' }, el('b', {}, fmtUsd(top ? top.implied_value_usd : 0)), el('span', {}, 'top implied value')),
      el('div', { class: 'fact' }, el('b', {}, fmtMult(DATA.global_multiple)), el('span', {}, 'global median MCap / TVL'))));

    var cats = categoriesOf(DATA.rows);
    var chains = chainsOf(DATA.rows);
    var controls = el('div', { class: 'controls' },
      el('div', { class: 'field' }, el('label', { for: 'q' }, 'Search'), el('input', { id: 'q', type: 'search', placeholder: 'name, slug or category', value: state.q, oninput: function (e) { state.q = e.target.value; state.shown = 50; render(); } })),
      el('div', { class: 'field' }, el('label', { for: 'cat' }, 'Category'),
        el('select', { id: 'cat', onchange: function (e) { state.category = e.target.value; state.shown = 50; render(); } },
          el('option', { value: 'all' }, 'All categories'),
          cats.map(function (c) { return el('option', { value: c, selected: state.category === c ? 'selected' : null }, c); }))),
      el('div', { class: 'field' }, el('label', { for: 'chain' }, 'Chain'),
        el('select', { id: 'chain', onchange: function (e) { state.chain = e.target.value; state.shown = 50; render(); } },
          el('option', { value: 'all' }, 'All chains'),
          chains.map(function (c) { return el('option', { value: c, selected: state.chain === c ? 'selected' : null }, c); }))),
      el('div', { class: 'field' }, el('label', { for: 'tvl' }, 'Min TVL'),
        el('select', { id: 'tvl', onchange: function (e) { state.minTvl = Number(e.target.value); state.shown = 50; render(); } },
          [['0', 'Any TVL'], ['50000000', '$50M+'], ['100000000', '$100M+'], ['500000000', '$500M+'], ['1000000000', '$1B+']].map(function (o) {
            return el('option', { value: o[0], selected: String(state.minTvl) === o[0] ? 'selected' : null }, o[1]);
          }))),
      el('label', { class: 'check' },
        el('input', { type: 'checkbox', checked: state.watchlist ? 'checked' : null, onchange: function (e) { state.watchlist = e.target.checked; state.shown = 50; render(); } }),
        ' Watchlist only'),
      el('div', { class: 'tabs', role: 'group', 'aria-label': 'Views' },
        el('button', { type: 'button', 'aria-pressed': String(state.tab === 'pre-token'), onclick: function () { state.tab = 'pre-token'; render(); } }, 'Pre-token board'),
        el('button', { type: 'button', 'aria-pressed': String(state.tab === 'live'), onclick: function () { state.tab = 'live'; render(); } }, 'Already trading'),
        el('button', { type: 'button', 'aria-pressed': String(state.tab === 'method'), onclick: function () { state.tab = 'method'; render(); } }, 'How the model works')),
      el('span', { class: 'count' }, state.tab === 'pre-token' ? filteredRows().length + ' shown' : ''));
    wrap.appendChild(controls);

    if (state.selected) {
      var row = null;
      DATA.rows.forEach(function (r) { if (r.slug === state.selected) row = r; });
      if (row) wrap.appendChild(detailView(row));
      else wrap.appendChild(el('div', { class: 'empty' }, 'No protocol with slug ' + state.selected + ' on this board.'));
    } else if (state.tab === 'pre-token') {
      wrap.appendChild(boardTable(filteredRows()));
    } else if (state.tab === 'live') {
      wrap.appendChild(liveTable());
    } else {
      wrap.appendChild(methodSection());
    }
    if (!state.selected && state.tab !== 'method') wrap.appendChild(methodSection());
    app.appendChild(wrap);
  }

  function readHash() {
    var h = location.hash || '';
    state.selected = null;
    if (h.indexOf('#detail/') === 0) {
      state.selected = decodeURIComponent(h.slice(8));
      return;
    }
    if (h.indexOf('#filter/') === 0) {
      var params = new URLSearchParams(h.slice(8));
      if (params.get('category')) state.category = params.get('category');
      if (params.get('chain')) state.chain = params.get('chain');
      if (params.get('minTvl')) state.minTvl = Number(params.get('minTvl'));
      if (params.get('watchlist')) state.watchlist = params.get('watchlist') === '1';
      if (params.get('q')) state.q = params.get('q');
      if (params.get('sort')) state.sort = params.get('sort');
      state.tab = 'pre-token';
    }
  }

  window.addEventListener('hashchange', function () { readHash(); render(); });
  readHash();
  render();
})();
