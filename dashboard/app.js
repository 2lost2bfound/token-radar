// Token Radar's dashboard. Everything rendered here comes from data.js: the ranked board, the
// calibration ledger, each protocol's model breakdown and its structured farm plan. No network.
(function () {
  'use strict';

  var D = window.RADAR;
  var app = document.getElementById('app');
  if (!D || !app) return;

  var state = { q: '', category: 'all', chain: 'all', growth: 'all', tvl: 'all', preOnly: true, sort: 'implied', dir: -1, selected: null };
  var tableHost;
  var countHost;
  var dialog;

  function h(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (key) {
      var value = attrs[key];
      if (value === null || value === undefined || value === false) return;
      if (key === 'class') node.className = value;
      else if (key === 'text') node.textContent = value;
      else if (key.slice(0, 2) === 'on') node.addEventListener(key.slice(2), value);
      else if (value === true) node.setAttribute(key, '');
      else node.setAttribute(key, value);
    });
    for (var i = 2; i < arguments.length; i++) append(node, arguments[i]);
    return node;
  }

  function append(node, child) {
    if (child === null || child === undefined || child === false) return;
    if (Array.isArray(child)) child.forEach(function (item) { append(node, item); });
    else if (typeof child === 'string' || typeof child === 'number') node.appendChild(document.createTextNode(String(child)));
    else node.appendChild(child);
  }

  function money(value) {
    if (value === null || value === undefined || !isFinite(value)) return '—';
    var n = Number(value);
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return '$' + Math.round(n).toLocaleString('en-US');
  }

  function exactMoney(value) {
    if (value === null || value === undefined || !isFinite(value)) return 'null';
    return '$' + Number(value).toLocaleString('en-US');
  }

  function percent(value) {
    if (value === null || value === undefined || !isFinite(value)) return '—';
    return (value > 0 ? '+' : '') + Number(value).toFixed(2) + '%';
  }

  function age(value) {
    if (value === null || value === undefined) return 'unknown age';
    if (value >= 365) return (value / 365).toFixed(1) + ' years';
    return Math.max(0, Math.round(value)) + ' days';
  }

  function categoryOf(row) {
    return row.category || 'Other';
  }

  function chainsOf(row, limit) {
    var chains = row.chains || [];
    if (!chains.length) return 'Unnamed chain';
    var shown = chains.slice(0, limit || 3).join(', ');
    return chains.length > (limit || 3) ? shown + ' +' + (chains.length - (limit || 3)) : shown;
  }

  function rankText(rank) {
    return String(rank).padStart(2, '0');
  }

  function allRows(includeLive) {
    var rows = D.rows.slice();
    if (includeLive || !state.preOnly) {
      rows = rows.concat(D.live.map(function (r) {
        return {
          rank: 0,
          slug: r.slug,
          name: r.name,
          category: r.category,
          chains: r.chains,
          tvl_usd: r.tvl_usd,
          change_7d: r.change_7d,
          mcap_usd: r.mcap_usd,
          listed_at: r.listed_at,
          gecko_id: r.gecko_id,
          symbol: r.symbol,
          token_status: 'already-trading',
          age_days: null,
          implied_value_usd: r.mcap_usd,
          base_multiple: null,
          category_sample_size: 0,
          multiple_source: null,
          growth_pct: null,
          growth_multiplier: 1,
          maturity_multiplier: 1,
          farm_steps: []
        };
      }));
    }
    return rows;
  }

  function uniqueOptions(key) {
    var values = {};
    allRows(true).forEach(function (row) {
      if (key === 'chain') (row.chains || []).forEach(function (chain) { values[chain] = true; });
      else values[categoryOf(row)] = true;
    });
    return Object.keys(values).sort(function (a, b) { return a.localeCompare(b); });
  }

  function tvlBand(row) {
    if (row.tvl_usd < 50e6) return 'under50';
    if (row.tvl_usd < 250e6) return '50to250';
    if (row.tvl_usd < 1e9) return '250to1b';
    return 'over1b';
  }

  function growthBand(row) {
    if (row.change_7d === null || row.change_7d === undefined) return 'unknown';
    if (row.change_7d > 10) return 'up';
    if (row.change_7d >= 0) return 'steady';
    return 'down';
  }

  function filteredRows() {
    var query = state.q.trim().toLowerCase();
    return allRows(false).filter(function (row) {
      if (state.category !== 'all' && categoryOf(row) !== state.category) return false;
      if (state.chain !== 'all' && (row.chains || []).indexOf(state.chain) < 0) return false;
      if (state.growth !== 'all' && growthBand(row) !== state.growth) return false;
      if (state.tvl !== 'all' && tvlBand(row) !== state.tvl) return false;
      if (!query) return true;
      return [row.name, row.slug, row.category, row.symbol, (row.chains || []).join(' ')].join(' ').toLowerCase().indexOf(query) >= 0;
    });
  }

  function sortValue(row, key) {
    if (key === 'rank') return row.rank || 1e9;
    if (key === 'name') return row.name.toLowerCase();
    if (key === 'category') return categoryOf(row).toLowerCase();
    if (key === 'tvl') return row.tvl_usd;
    if (key === 'growth') return row.change_7d === null || row.change_7d === undefined ? -Infinity : row.change_7d;
    return row.implied_value_usd === null ? -Infinity : row.implied_value_usd;
  }

  function sortedRows(rows) {
    return rows.slice().sort(function (a, b) {
      var av = sortValue(a, state.sort);
      var bv = sortValue(b, state.sort);
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }

  function readHash() {
    var params = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    if (params.get('q')) state.q = params.get('q');
    if (params.get('category')) state.category = params.get('category');
    if (params.get('chain')) state.chain = params.get('chain');
    if (params.get('growth')) state.growth = params.get('growth');
    if (params.get('tvl')) state.tvl = params.get('tvl');
    if (params.get('pre') === '0') state.preOnly = false;
    if (params.get('sort')) state.sort = params.get('sort');
    if (params.get('dir') === '1') state.dir = 1;
    if (params.get('p')) state.selected = params.get('p');
  }

  function writeHash() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.chain !== 'all') params.set('chain', state.chain);
    if (state.growth !== 'all') params.set('growth', state.growth);
    if (state.tvl !== 'all') params.set('tvl', state.tvl);
    if (!state.preOnly) params.set('pre', '0');
    if (state.sort !== 'implied') params.set('sort', state.sort);
    if (state.dir === 1) params.set('dir', '1');
    if (state.selected) params.set('p', state.selected);
    var next = params.toString();
    window.history.replaceState(null, '', next ? '#' + next : window.location.pathname + window.location.search);
  }

  function masthead() {
    return h('header', { class: 'masthead' },
      h('div', { class: 'topline' },
        h('span', { class: 'brand' }, h('span', { class: 'radar-mark', 'aria-hidden': 'true' }), h('span', { text: 'Token Radar' })),
        h('span', { class: 'issue', text: 'Issue 01 · snapshot ' + D.as_of })
      ),
      h('section', { class: 'hero' },
        h('div', null,
          h('p', { class: 'kicker', text: 'Pre-token intelligence' }),
          h('h1', null, 'Find the protocol', h('br'), h('em', null, 'before'), ' the token.'),
          h('p', { class: 'thesis' }, 'Every pre-token protocol is valued as its ',
            h('strong', null, 'TVL × the median market-cap multiple its category already earns'), ', adjusted for 7-day growth and time without a token.')
        ),
        h('aside', { class: 'signal-card' },
          h('h2', { text: 'Model / calibrated from snapshot' }),
          h('div', { class: 'signal-formula' }, 'TVL ', h('span', null, '×'), ' category ', h('span', null, '×'), ' growth ', h('span', null, '×'), ' maturity'),
          h('p', { text: 'Token-bearing protocols define what the market pays per dollar of TVL. Thin categories inherit the all-token median, then every multiple is clamped to a sane band.' }),
          h('dl', null,
            h('dt', { text: 'Observed tokens' }), h('dd', { text: String(D.calibration.sample_size) }),
            h('dt', { text: 'All-token median' }), h('dd', { text: D.calibration.all_token_median.toFixed(3) + '×' }),
            h('dt', { text: 'Sample floor' }), h('dd', { text: String(D.calibration.minimum_category_sample) + ' tokens' }),
            h('dt', { text: 'Clamp band' }), h('dd', { text: D.calibration.multiple_floor.toFixed(2) + '–' + D.calibration.multiple_cap.toFixed(2) + '×' })
          )
        )
      )
    );
  }

  function stats() {
    var items = [
      ['Protocols scanned', String(D.scanned_size), 'whole snapshot'],
      ['Pre-token universe', String(D.pre_token_size), D.board_size + ' ranked below'],
      ['Watchlist covered', D.watchlist_covered + ' / ' + D.watchlist_size, 'every slug accounted for'],
      ['Total implied value', money(D.total_implied_value_usd), 'model estimate, not price']
    ];
    return h('section', { class: 'stats', 'aria-label': 'Radar summary' }, items.map(function (item) {
      return h('div', { class: 'stat' },
        h('span', { class: 'stat-label', text: item[0] }),
        h('strong', { class: 'stat-value', text: item[1] }),
        h('span', { class: 'stat-note', text: item[2] })
      );
    }));
  }

  function sortButton(key, label) {
    var active = state.sort === key;
    return h('th', { scope: 'col', 'aria-sort': active ? (state.dir < 0 ? 'descending' : 'ascending') : 'none' },
      h('button', { type: 'button', onclick: function () {
        if (state.sort === key) state.dir = -state.dir;
        else { state.sort = key; state.dir = key === 'name' || key === 'category' || key === 'rank' ? 1 : -1; }
        writeHash();
        renderRows();
      } }, label, h('span', { class: 'sort-arrow', 'aria-hidden': 'true', text: active ? (state.dir < 0 ? '↓' : '↑') : '' }))
    );
  }

  function renderRows() {
    var list = sortedRows(filteredRows());
    var preCount = D.rows.length;
    countHost.textContent = list.length + ' of ' + (state.preOnly ? preCount : preCount + D.live.length) + ' rows' + (state.preOnly ? ' · pre-token' : ' · live marked');
    tableHost.textContent = '';
    if (!list.length) {
      tableHost.appendChild(h('div', { class: 'empty' },
        h('h3', { text: 'No protocol on this bearing.' }),
        h('p', { text: 'Loosen a filter or clear the search to bring the radar back.' })
      ));
      return;
    }
    var top = Math.max.apply(null, list.map(function (row) { return row.implied_value_usd || 1; }));
    var body = h('tbody');
    list.forEach(function (row) {
      var live = row.token_status === 'already-trading';
      var growthClass = row.change_7d === null || row.change_7d === undefined ? '' : row.change_7d >= 0 ? 'up' : 'down';
      var width = Math.max(2, Math.round(((row.implied_value_usd || 0) / top) * 100));
      var tr = h('tr', {
        tabindex: '0',
        'aria-selected': state.selected === row.slug ? 'true' : 'false',
        onclick: function () { openDetail(row.slug); },
        onkeydown: function (event) {
          if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); openDetail(row.slug); }
        }
      },
        h('td', { class: 'rank' }, live ? '—' : h('strong', { text: rankText(row.rank) })),
        h('td', null, h('div', { class: 'protocol' },
          h('span', { class: 'protocol-name', text: row.name }),
          h('span', { class: 'protocol-meta' }, h('span', { class: 'status-dot' }), textStatus(row))
        )),
        h('td', null, h('span', { class: 'tag', text: categoryOf(row) })),
        h('td', null, h('span', { class: 'chains', title: (row.chains || []).join(', '), text: chainsOf(row, 3) })),
        h('td', { class: 'num', text: money(row.tvl_usd) }),
        h('td', { class: 'num ' + growthClass, text: percent(row.change_7d) }),
        h('td', { class: 'implied', text: money(row.implied_value_usd) }),
        h('td', { class: 'bar-cell' }, h('div', { class: 'bar-track', 'aria-hidden': 'true' }, h('span', { class: 'bar-fill', style: 'width:' + width + '%' })))
      );
      body.appendChild(tr);
    });
    tableHost.appendChild(h('div', { class: 'table-wrap' },
      h('table', null,
        h('caption', { class: 'sr-only', text: 'Pre-token protocols ranked by calibrated implied value' }),
        h('thead', null, h('tr', null,
          sortButton('rank', 'Rank'), sortButton('name', 'Protocol'), sortButton('category', 'Category'),
          h('th', { scope: 'col', text: 'Chains' }), sortButton('tvl', 'TVL'), sortButton('growth', '7d'),
          sortButton('implied', 'Implied value'), h('th', { scope: 'col', text: 'Relative value' })
        )),
        body
      )
    ));
  }

  function textStatus(row) {
    return row.token_status === 'already-trading'
      ? 'ALREADY TRADING' + (row.symbol ? ' · ' + row.symbol : '')
      : 'PRE-TOKEN' + (row.symbol ? ' · ' + row.symbol : '');
  }

  function board() {
    tableHost = h('div');
    countHost = h('span', { class: 'filter-count', id: 'count' });
    return h('main', { class: 'board', id: 'board' },
      h('div', { class: 'board-head' },
        h('h2', { text: 'The launch board' }),
        h('p', { text: 'Ranked by implied value. Click any row for the category multiple, growth and maturity behind the number, plus a chain-specific farm plan.' })
      ),
      h('section', { class: 'filters', 'aria-label': 'Filter the radar' },
        h('div', { class: 'filter-top' }, h('span', { class: 'filter-title', text: 'Radar controls' }), countHost),
        h('div', { class: 'filter-grid' },
          h('div', { class: 'field field-wide' }, h('label', { for: 'search', text: 'Search' }), searchInput()),
          categorySelect(), chainSelect(), growthSelect(), tvlSelect(), preToggle()
        )
      ),
      tableHost
    );
  }

  function searchInput() {
    var input = h('input', { id: 'search', type: 'search', placeholder: 'Name, slug, chain or symbol', value: state.q, 'aria-label': 'Search the radar' });
    input.addEventListener('input', function () { state.q = input.value; writeHash(); renderRows(); });
    return input;
  }

  function selectField(id, label, value, options, onChange) {
    var select = h('select', { id: id, 'aria-label': label }, options.map(function (option) {
      return h('option', { value: option[0], text: option[1], selected: option[0] === value ? 'selected' : null });
    }));
    select.addEventListener('change', function () { onChange(select.value); });
    return h('div', { class: 'field' }, h('label', { for: id, text: label }), select);
  }

  function categorySelect() {
    var items = uniqueOptions('category').map(function (value) { return [value, value]; });
    items.unshift(['all', 'All categories']);
    return selectField('category', 'Category', state.category, items, function (value) { state.category = value; writeHash(); renderRows(); });
  }

  function chainSelect() {
    var items = uniqueOptions('chain').map(function (value) { return [value, value]; });
    items.unshift(['all', 'All chains']);
    return selectField('chain', 'Chain', state.chain, items, function (value) { state.chain = value; writeHash(); renderRows(); });
  }

  function growthSelect() {
    return selectField('growth', '7-day growth', state.growth, [
      ['all', 'Any growth'], ['up', 'Growing > 10%'], ['steady', 'Flat 0–10%'], ['down', 'Falling < 0%'], ['unknown', 'No reading']
    ], function (value) { state.growth = value; writeHash(); renderRows(); });
  }

  function tvlSelect() {
    return selectField('tvl', 'TVL band', state.tvl, [
      ['all', 'Any TVL'], ['under50', '< $50M'], ['50to250', '$50–250M'], ['250to1b', '$250M–1B'], ['over1b', '> $1B']
    ], function (value) { state.tvl = value; writeHash(); renderRows(); });
  }

  function preToggle() {
    var input = h('input', { id: 'pre-token', type: 'checkbox', checked: state.preOnly ? 'checked' : null });
    input.addEventListener('change', function () { state.preOnly = input.checked; writeHash(); renderRows(); });
    return h('label', { class: 'pre-toggle', for: 'pre-token' }, input, h('span', { text: 'Pre-token only' }));
  }

  function ledger() {
    var categories = D.calibration.categories.filter(function (c) { return c.source === 'category'; })
      .sort(function (a, b) { return b.multiple - a.multiple || b.sample_size - a.sample_size; }).slice(0, 12);
    var top = categories.length ? categories[0].multiple : 1;
    var fallbackCount = D.calibration.categories.filter(function (c) { return c.source === 'all-token'; }).length;
    return h('section', { class: 'ledger', 'aria-label': 'Calibration ledger' },
      h('div', { class: 'ledger-intro' },
        h('h2', { text: 'The market’s own multiples.' }),
        h('p', { text: 'Median market cap ÷ TVL for every category with at least ' + D.calibration.minimum_category_sample + ' token-bearing protocols. ' + fallbackCount + ' thin categories use the all-token median of ' + D.calibration.all_token_median.toFixed(3) + '×.' })
      ),
      h('div', { class: 'ledger-grid' }, categories.map(function (category) {
        return h('div', { class: 'multiple-row' },
          h('span', { class: 'multiple-name', title: category.category, text: category.category }),
          h('span', { class: 'multiple-bar', 'aria-hidden': 'true' }, h('i', { style: 'width:' + Math.max(4, Math.round(category.multiple / top * 100)) + '%' })),
          h('span', { class: 'multiple-value' }, category.multiple.toFixed(2) + '×', h('small', { text: 'n=' + category.sample_size }))
        );
      }))
    );
  }

  function footer() {
    return h('footer', { class: 'foot' },
      h('span', { text: 'Source: ' + D.source + ' · snapshot ' + D.as_of + ' · model ' + D.model_version }),
      h('span', { text: 'Static page. Every figure is rendered from data.js. Implied value is an estimate, not an offer or a price.' })
    );
  }

  function rawList(row) {
    var fields = [
      ['slug', row.slug], ['name', row.name], ['category', categoryOf(row)], ['chains', (row.chains || []).join(', ') || 'null'],
      ['tvl_usd', exactMoney(row.tvl_usd)], ['change_7d', percent(row.change_7d)], ['mcap_usd', exactMoney(row.mcap_usd)],
      ['listed_at', row.listed_at || 'null'], ['gecko_id', row.gecko_id || 'null'], ['symbol', row.symbol || 'null']
    ];
    return h('dl', { class: 'raw' }, fields.map(function (field) {
      return [h('dt', { text: field[0] }), h('dd', { text: field[1] })];
    }));
  }

  function modelCells(row) {
    return h('div', { class: 'model-grid' },
      h('div', { class: 'model-cell' },
        h('span', { text: 'Base multiple' }), h('b', { text: row.base_multiple.toFixed(3) + '×' }),
        h('small', { text: row.category_sample_size + ' token observations · ' + (row.multiple_source === 'category' ? 'category median' : 'all-token fallback') })
      ),
      h('div', { class: 'model-cell' },
        h('span', { text: 'Growth factor' }), h('b', { text: row.growth_multiplier.toFixed(3) + '×' }),
        h('small', { text: percent(row.change_7d) + ' 7d · clamped ' + D.model.growth_floor + ' to +' + D.model.growth_cap + '%' })
      ),
      h('div', { class: 'model-cell' },
        h('span', { text: 'Maturity factor' }), h('b', { text: row.maturity_multiplier.toFixed(3) + '×' }),
        h('small', { text: age(row.age_days) + ' with no token record' })
      )
    );
  }

  function openDetail(slug, write) {
    var row = D.rows.find(function (item) { return item.slug === slug; });
    if (!row) row = allRows(true).find(function (item) { return item.slug === slug && item.token_status === 'already-trading'; });
    if (!row) return;
    state.selected = slug;
    if (write !== false) { writeHash(); renderRows(); }
    var live = row.token_status === 'already-trading';
    dialog.textContent = '';
    var shell = h('div', { class: 'detail-shell' },
      h('div', { class: 'detail-rule' }),
      h('div', { class: 'detail-top' },
        h('span', { text: live ? 'Market record · already trading' : 'Rank ' + rankText(row.rank) + ' · pre-token' }),
        h('button', { class: 'close', type: 'button', text: 'Close', onclick: function () { dialog.close(); } })
      ),
      h('div', { class: 'detail-heading' },
        h('h2', { id: 'detail-heading', text: row.name }),
        h('p', { class: 'detail-sub', text: categoryOf(row) + ' · ' + chainsOf(row, 6) })
      ),
      h('div', { class: 'detail-value' },
        h('span', { text: live ? 'Market cap' : 'Calibrated implied value' }),
        h('strong', { text: money(live ? row.mcap_usd : row.implied_value_usd) })
      )
    );
    if (live) {
      shell.appendChild(h('p', { class: 'detail-note', text: 'This record shows a token, so it is kept out of the pre-token ranking and marked as already trading. Its market cap is the market’s own value, not a model estimate.' }));
    } else {
      shell.appendChild(modelCells(row));
      shell.appendChild(h('div', { class: 'formula', text: 'implied = ' + money(row.tvl_usd) + ' × ' + row.base_multiple.toFixed(3) + ' × ' + row.growth_multiplier.toFixed(3) + ' × ' + row.maturity_multiplier.toFixed(3) + ' = ' + money(row.implied_value_usd) }));
      shell.appendChild(h('section', { class: 'detail-section' },
        h('h3', { text: 'Farm plan · ' + row.farm_steps.length + ' steps' }),
        h('ol', { class: 'steps' }, row.farm_steps.map(function (step, index) {
          return h('li', null,
            h('span', { class: 'step-no', text: String(index + 1).padStart(2, '0') }),
            h('div', null, h('p', { class: 'step-text', text: step.text }), h('p', { class: 'step-meta', text: 'Cost: ' + step.cost + ' · Time: ' + step.time }))
          );
        }))
      ));
    }
    shell.appendChild(h('section', { class: 'detail-section' }, h('h3', { text: 'Raw snapshot fields' }), rawList(row)));
    dialog.appendChild(shell);
    if (typeof dialog.showModal === 'function') { if (!dialog.open) dialog.showModal(); }
    else dialog.setAttribute('open', '');
  }

  function render() {
    app.textContent = '';
    dialog = h('dialog', { class: 'detail', 'aria-labelledby': 'detail-heading' });
    dialog.addEventListener('click', function (event) { if (event.target === dialog) dialog.close(); });
    dialog.addEventListener('close', function () { state.selected = null; writeHash(); renderRows(); });
    app.appendChild(h('div', { class: 'page' }, masthead(), stats(), board(), ledger(), footer()));
    app.appendChild(dialog);
    app.setAttribute('aria-busy', 'false');
    renderRows();
    if (state.selected) openDetail(state.selected, false);
  }

  readHash();
  render();
})();
