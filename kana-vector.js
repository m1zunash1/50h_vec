const DICT_LABELS = {
  kobuta: '仔豚辞書',
  general: '一般語辞書',
  item: 'イラスト辞書',
};

const GOJUON_GRID = [
  ['ん', 'わ', 'ら', 'や', 'ま', 'は', 'な', 'た', 'さ', 'か', 'あ'],
  ['', '', 'り', '', 'み', 'ひ', 'に', 'ち', 'し', 'き', 'い'],
  ['', '', 'る', 'ゆ', 'む', 'ふ', 'ぬ', 'つ', 'す', 'く', 'う'],
  ['', '', 'れ', '', 'め', 'へ', 'ね', 'て', 'せ', 'け', 'え'],
  ['', 'を', 'ろ', 'よ', 'も', 'ほ', 'の', 'と', 'そ', 'こ', 'お'],
];

const DIRECTIONS_4 = [
  { label: '↑', dx: 0, dy: -1 },
  { label: '→', dx: 1, dy: 0 },
  { label: '↓', dx: 0, dy: 1 },
  { label: '←', dx: -1, dy: 0 },
];

const DIRECTIONS_8 = [
  { label: '↖', dx: -1, dy: -1 },
  { label: '↑', dx: 0, dy: -1 },
  { label: '↗', dx: 1, dy: -1 },
  { label: '→', dx: 1, dy: 0 },
  { label: '↘', dx: 1, dy: 1 },
  { label: '↓', dx: 0, dy: 1 },
  { label: '↙', dx: -1, dy: 1 },
  { label: '←', dx: -1, dy: 0 },
];

const state = {
  dictionaries: {},
  cache: {
    merged: new Map(),
  },
  kanaPositions: new Map(),
  lastSearch: null,
};

const sourceInputEl = document.getElementById('sourceInput');
const inputMetaEl = document.getElementById('inputMeta');
const maxResultsEl = document.getElementById('maxResults');
const sortOrderEl = document.getElementById('sortOrder');
const searchBtnEl = document.getElementById('searchBtn');
const errorBoxEl = document.getElementById('errorBox');
const summaryEl = document.getElementById('summary');
const resultsEl = document.getElementById('results');

function normalizeWord(value) {
  return String(value || '').normalize('NFKC').trim().toLowerCase();
}

function splitChars(value) {
  return Array.from(value);
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function parseDictionary(text) {
  const words = [];
  const seen = new Set();
  for (const raw of text.split(/\r?\n/)) {
    const word = normalizeWord(raw);
    if (!word || seen.has(word)) {
      continue;
    }
    seen.add(word);
    words.push(word);
  }
  return words;
}

function buildKanaPositions() {
  GOJUON_GRID.forEach((row, y) => {
    row.forEach((char, x) => {
      if (char) {
        state.kanaPositions.set(char, { x, y });
      }
    });
  });
}

function loadDictionaries() {
  if (typeof EMBEDDED_DICT_TEXT !== 'object' || EMBEDDED_DICT_TEXT === null) {
    throw new Error('dict-data.js を読み込めませんでした。');
  }

  for (const [key, label] of Object.entries(DICT_LABELS)) {
    const text = EMBEDDED_DICT_TEXT[key];
    if (typeof text !== 'string') {
      throw new Error(`${label} の辞書データが見つかりません。`);
    }
    state.dictionaries[key] = {
      label,
      words: parseDictionary(text),
    };
  }
}

function selectedDictIds() {
  return Array.from(document.querySelectorAll('input[name="targetDict"]:checked')).map((el) => el.value);
}

function selectedDirectionMode() {
  const checked = document.querySelector('input[name="directionMode"]:checked');
  return checked ? checked.value : '8';
}

function dictCacheKey(dictIds) {
  return [...new Set(dictIds)].sort().join('|');
}

function mergeDictionaries(dictIds) {
  const key = dictCacheKey(dictIds);
  if (state.cache.merged.has(key)) {
    return state.cache.merged.get(key);
  }

  const wordMap = new Map();
  for (const id of dictIds) {
    const dict = state.dictionaries[id];
    if (!dict) {
      continue;
    }
    for (const word of dict.words) {
      if (!wordMap.has(word)) {
        wordMap.set(word, new Set());
      }
      wordMap.get(word).add(id);
    }
  }

  const byLength = new Map();
  for (const [word, ids] of wordMap.entries()) {
    const entry = {
      word,
      chars: splitChars(word),
      dictIds: [...ids].sort(),
    };
    const length = entry.chars.length;
    if (!byLength.has(length)) {
      byLength.set(length, []);
    }
    byLength.get(length).push(entry);
  }

  const merged = { byLength };
  state.cache.merged.set(key, merged);
  return merged;
}

function neighborMapFor(inputChars, directionMode) {
  const directions = directionMode === '4' ? DIRECTIONS_4 : DIRECTIONS_8;
  return inputChars.map((char) => {
    const position = state.kanaPositions.get(char);
    if (!position) {
      throw new Error(`「${char}」は五十音表にありません。清音のひらがなで入力してください。`);
    }

    const neighbors = new Map();
    for (const direction of directions) {
      const row = GOJUON_GRID[position.y + direction.dy];
      const nextChar = row ? row[position.x + direction.dx] : '';
      if (!nextChar) {
        continue;
      }
      if (!neighbors.has(nextChar)) {
        neighbors.set(nextChar, direction.label);
      }
    }
    return neighbors;
  });
}

function validateForm() {
  const input = normalizeWord(sourceInputEl.value);
  const inputChars = splitChars(input);
  const dictIds = selectedDictIds();
  const directionMode = selectedDirectionMode();
  const maxResults = Number(maxResultsEl.value);

  if (!input) {
    throw new Error('入力欄にひらがな文字列を入れてください。');
  }
  if (dictIds.length === 0) {
    throw new Error('辞書を1つ以上選んでください。');
  }
  if (!Number.isInteger(maxResults) || maxResults < 1) {
    throw new Error('最大表示件数は1以上の整数で指定してください。');
  }

  neighborMapFor(inputChars, directionMode);
  return { input, inputChars, dictIds, directionMode, maxResults };
}

function searchVectorWords(settings) {
  const merged = mergeDictionaries(settings.dictIds);
  const entries = merged.byLength.get(settings.inputChars.length) || [];
  const maps = neighborMapFor(settings.inputChars, settings.directionMode);
  const results = [];
  let truncated = false;

  for (const entry of entries) {
    const directions = [];
    let matched = true;
    for (let index = 0; index < entry.chars.length; index += 1) {
      const direction = maps[index].get(entry.chars[index]);
      if (!direction) {
        matched = false;
        break;
      }
      directions.push(direction);
    }
    if (!matched) {
      continue;
    }
    results.push({
      word: entry.word,
      dictIds: entry.dictIds,
      directions,
      pattern: directions.join(''),
    });
    if (results.length >= settings.maxResults) {
      truncated = true;
      break;
    }
  }

  return { results, truncated };
}

function sortRows(rows, order) {
  const sorted = [...rows];
  sorted.sort((a, b) => {
    if (order === 'word') {
      return a.word.localeCompare(b.word, 'ja') || a.pattern.localeCompare(b.pattern, 'ja');
    }
    if (order === 'dict') {
      return a.dictIds.join('|').localeCompare(b.dictIds.join('|'), 'ja') || a.word.localeCompare(b.word, 'ja');
    }
    return a.pattern.localeCompare(b.pattern, 'ja') || a.word.localeCompare(b.word, 'ja');
  });
  return sorted;
}

function renderWordComparison(inputChars, wordChars, directions) {
  return inputChars
    .map((char, index) => `
      <span class="move-cell">
        <span class="from-char">${escapeHtml(char)}</span>
        <span class="dir-char">${escapeHtml(directions[index])}</span>
        <span class="to-char">${escapeHtml(wordChars[index])}</span>
      </span>
    `)
    .join('');
}

function renderResults(rows, truncated, settings) {
  if (rows.length === 0) {
    resultsEl.innerHTML = '<div class="empty">ヒットなし</div>';
    return;
  }

  resultsEl.innerHTML = rows
    .map((row, index) => {
      const dictTags = row.dictIds.map((id) => `<span class="dict-tag">${escapeHtml(DICT_LABELS[id])}</span>`).join('');
      return `
        <article class="result-item" style="--result-index: ${index}">
          <div class="result-head">
            <div class="result-title">${index + 1}. ${escapeHtml(row.word)}</div>
            <div class="pattern-badge">${escapeHtml(row.pattern)}</div>
          </div>
          <div class="move-line">${renderWordComparison(settings.inputChars, splitChars(row.word), row.directions)}</div>
          <div class="result-meta">${dictTags}</div>
        </article>
      `;
    })
    .join('');

  if (truncated) {
    resultsEl.insertAdjacentHTML('beforeend', '<div class="more-note">表示件数の上限に達したため、結果を途中で打ち切っています。</div>');
  }
}

function updateInputMeta() {
  const input = normalizeWord(sourceInputEl.value);
  const length = splitChars(input).length;
  if (!length) {
    inputMetaEl.textContent = '未入力';
    inputMetaEl.className = 'pill muted';
    return;
  }
  inputMetaEl.textContent = `${length}文字`;
  inputMetaEl.className = 'pill';
}

function rerenderLastResults() {
  if (!state.lastSearch) {
    return;
  }
  const sortedRows = sortRows(state.lastSearch.rows, sortOrderEl.value);
  renderResults(sortedRows, state.lastSearch.truncated, state.lastSearch.settings);
}

function runSearch() {
  errorBoxEl.textContent = '';
  resultsEl.innerHTML = '';

  try {
    const settings = validateForm();
    summaryEl.textContent = '検索中…';

    window.setTimeout(() => {
      try {
        const startedAt = performance.now();
        const { results, truncated } = searchVectorWords(settings);
        const elapsed = Math.round(performance.now() - startedAt);
        state.lastSearch = { rows: results, truncated, settings };
        summaryEl.textContent = `ヒット数: ${results.length} / ${settings.directionMode}方向 / ${elapsed}ms`;
        rerenderLastResults();
      } catch (error) {
        summaryEl.textContent = '検索エラー';
        errorBoxEl.textContent = error.message || String(error);
      }
    }, 20);
  } catch (error) {
    summaryEl.textContent = '入力エラー';
    errorBoxEl.textContent = error.message || String(error);
  }
}

function init() {
  buildKanaPositions();
  loadDictionaries();
  updateInputMeta();
  searchBtnEl.addEventListener('click', runSearch);
  sortOrderEl.addEventListener('change', rerenderLastResults);
  sourceInputEl.addEventListener('input', updateInputMeta);
  sourceInputEl.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      runSearch();
    }
  });
}

try {
  init();
} catch (error) {
  summaryEl.textContent = '初期化エラー';
  errorBoxEl.textContent = error.message || String(error);
}
