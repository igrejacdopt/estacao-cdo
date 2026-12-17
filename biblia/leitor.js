(() => {
  const panel = document.getElementById('cdoBible');
  const chapterSelect = document.getElementById('cdoBibleChapter');
  const content = document.getElementById('cdoBibleText');
  const status = document.getElementById('cdoBibleStatus');
  const previous = document.getElementById('cdoBiblePrevious');
  const next = document.getElementById('cdoBibleNext');
  const editionUrl = new URL('portugues-mundial.json', document.currentScript.src).href;
  const readingKey = 'cdoBibleReading';
  const byId = id => document.getElementById(id);
  const menu = byId('cdoBibleMenu');
  const reader = byId('cdoBibleReader');
  const studies = byId('cdoBibleStudyList');
  const testaments = byId('cdoBibleTestaments');
  const bookGrid = byId('cdoBibleBooks');
  const select = byId('cdoBibleSelect');
  const mark = byId('cdoBibleMark');
  const share = byId('cdoBibleShare');
  const shareText = byId('cdoBibleShareText');
  const note = byId('cdoBibleNote');
  const noteStatus = byId('cdoBibleNoteStatus');
  const deleteNote = byId('cdoBibleDeleteNote');
  const importNote = byId('cdoBibleImportNote');
  const selected = new Set();
  let books, download, reading;
  let selecting = false;
  let studiesLoaded = false;

  function showView(view) {
    for (const section of [menu, testaments, bookGrid, reader, studies]) section.hidden = section !== view;
    byId('appContentScroll').scrollTop = 0;
  }

  function chapterKey(position = reading) {
    return 'cdoBibleChapter:' + books[position.book].name + ':' + position.chapter;
  }

  function chapterData() {
    try {
      return JSON.parse(localStorage.getItem(chapterKey())) || {};
    } catch (_) {
      return {};
    }
  }

  function saveChapterData(data) {
    try {
      localStorage.setItem(chapterKey(), JSON.stringify(data));
      return true;
    } catch (_) {
      return false;
    }
  }


  function updateSelection() {
    select.setAttribute('aria-pressed', String(selecting));
    select.textContent = selecting ? 'Cancelar seleção' : 'Selecionar versículos';
    mark.hidden = share.hidden = !selecting;
    mark.disabled = share.disabled = selected.size === 0;
    const read = new Set(chapterData().read || []);
    mark.textContent = selected.size && [...selected].every(number => read.has(number))
      ? 'Desmarcar leitura' : 'Marcar como lido';
    const reference = books[reading.book].name + ' ' + reading.chapter;
    for (const row of content.querySelectorAll('[data-verse]')) {
      const button = row.querySelector('button');
      const number = row.dataset.verse;
      row.classList.toggle('cdo-bible-read', read.has(number));
      button.hidden = !selecting;
      row.querySelector('.cdo-bible-verse-copy').hidden = selecting;
      button.setAttribute('aria-pressed', String(selected.has(number)));
      button.setAttribute('aria-label', reference + ':' + number + (read.has(number) ? ', lido. ' : '. ') + button.textContent);
    }
  }

  let renderRequest = 0;

  async function getEdition() {
    const cache = await window.caches?.open('cdo-bible-v1').catch(() => null);
    const cached = await cache?.match(editionUrl).catch(() => null);
    if (cached) return cached;
    const response = await fetch(editionUrl);
    if (!response.ok) throw new Error('Bible download failed');
    await cache?.put(editionUrl, response.clone()).catch(() => {});
    return response;
  }

  function downloadEdition() {
    download ||= getEdition().catch(error => {
      download = null;
      throw error;
    });
    return download;
  }

  function normalizeBook(name) {
    return name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
  }

  function findReference(reference) {
    const match = /^(.+?)\s+(\d+):(\d+)(?:[-–](\d+))?$/.exec(reference);
    if (!match) return null;
    const book = books.findIndex(entry => normalizeBook(entry.name) === normalizeBook(match[1]));
    if (book < 0 || !books[book].chapters[match[2]]) return null;
    return {book, chapter:Number(match[2]), verse:Number(match[3]), end:Number(match[4] || match[3])};
  }

  function showChapter(position, highlight = false) {
    const book = books[position.book];
    const chapter = book?.chapters[position.chapter];
    if (!chapter) return;
    reading = position;
    byId('cdoBibleChapterTitle').textContent = book.name + ' ' + position.chapter;
    selecting = false;
    selected.clear();
    shareText.hidden = true;
    shareText.value = '';
    loadNote();
    byId('cdoBibleNotes').hidden = false;
    select.disabled = false;
    chapterSelect.replaceChildren(...Object.keys(book.chapters).map(number => new Option(number, number)));
    chapterSelect.value = String(position.chapter);
    previous.disabled = position.book === 0 && position.chapter === 1;
    next.disabled = position.book === books.length - 1 && position.chapter === Object.keys(book.chapters).length;
    status.textContent = '';
    content.replaceChildren(...Object.entries(chapter).map(([number, verse]) => {
      const row = document.createElement('p');
      row.dataset.verse = number;
      const label = document.createElement('sup');
      label.textContent = number;
      const verseText = document.createElement('span');
      verseText.className = 'cdo-bible-verse-copy';
      verseText.append(label, ' ', verse);
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = number + ' ' + verse;
      button.onclick = () => {
        if (selected.has(number)) selected.delete(number);
        else selected.add(number);
        updateSelection();
      };
      row.append(verseText, button);
      if (highlight && Number(number) >= position.verse && Number(number) <= position.end) row.classList.add('cdo-bible-selected');
      return row;
    }));
    updateSelection();
    try { localStorage.setItem(readingKey, JSON.stringify(position)); } catch (_) {}
    if (highlight) content.querySelector('.cdo-bible-selected')?.scrollIntoView({block:'center'});
    else document.getElementById('appContentScroll').scrollTop = 0;
  }

  async function ensureBooks() {
    if (books) return;
    const response = await downloadEdition();
    const edition = await response.clone().json();
    if (books) return;
    books = edition;
    chapterSelect.disabled = false;
    try { reading = JSON.parse(localStorage.getItem(readingKey)); } catch (_) {}
  }

  async function openReading(reference = '') {
    const request = ++renderRequest;
    if (!books) {
      status.textContent = 'A carregar a Bíblia…';
      try {
        await ensureBooks();
      } catch (_) {
        if (request === renderRequest) status.textContent = 'Não foi possível carregar a Bíblia. Verifique a ligação e volte a abrir esta secção.';
        return;
      }
    }
    if (request !== renderRequest) return;
    const position = reference ? findReference(reference) : reading;
    showChapter(books[position?.book]?.chapters[position.chapter] ? position : {book:0, chapter:1}, Boolean(reference && position));
    if (reference && !position) status.textContent = 'Referência indisponível nesta edição.';
  }

  async function openBookGrid(isNew) {
    const request = ++renderRequest;
    const title = byId('cdoBibleBooksTitle');
    const message = byId('cdoBibleBooksStatus');
    const grid = byId('cdoBibleBookGrid');
    showView(bookGrid);
    title.textContent = isNew ? 'Novo Testamento' : 'Antigo Testamento';
    title.focus();
    grid.replaceChildren();
    message.textContent = 'A carregar os livros…';
    message.hidden = false;
    try {
      await ensureBooks();
    } catch (_) {
      if (request === renderRequest) message.textContent = 'Não foi possível carregar os livros. Verifique a ligação e volte a tentar.';
      return;
    }
    if (request !== renderRequest) return;
    for (const [index, book] of books.entries()) {
      if ((index >= 39) !== isNew) continue;
      const card = document.createElement('button');
      card.type = 'button';
      card.textContent = book.name;
      card.onclick = () => {
        showView(reader);
        showChapter(reading?.book === index && book.chapters[reading.chapter] ? reading : {book:index, chapter:1});
        byId('cdoBibleChapterTitle').focus();
      };
      grid.append(card);
    }
    message.hidden = true;
  }

  function moveChapter(step) {
    let {book, chapter} = reading;
    chapter += step;
    if (chapter < 1) {
      book--;
      chapter = Object.keys(books[book].chapters).length;
    } else if (!books[book].chapters[chapter]) {
      book++;
      chapter = 1;
    }
    showChapter({book, chapter});
  }

  chapterSelect.onchange = () => showChapter({book:reading.book, chapter:Number(chapterSelect.value)});
  previous.onclick = () => moveChapter(-1);
  next.onclick = () => moveChapter(1);
  select.onclick = () => {
    selecting = !selecting;
    if (!selecting) selected.clear();
    shareText.hidden = true;
    updateSelection();
  };
  mark.onclick = () => {
    const data = chapterData();
    const read = new Set(data.read || []);
    const remove = [...selected].every(number => read.has(number));
    for (const number of selected) {
      if (remove) read.delete(number);
      else read.add(number);
    }
    const saved = saveChapterData({...data, read:[...read]});
    status.textContent = saved ? (remove ? 'Marcação removida.' : 'Leitura marcada.') : 'Não foi possível guardar a marcação neste dispositivo.';
    updateSelection();
  };
  share.onclick = async () => {
    const book = books[reading.book];
    const chapter = book.chapters[reading.chapter];
    const text = Object.entries(chapter).filter(([number]) => selected.has(number))
      .map(([number, verse]) => book.name + ' ' + reading.chapter + ':' + number + ' — ' + verse)
      .join('\n') + '\nBíblia Portuguesa Mundial';
    if (navigator.share) {
      try {
        await navigator.share({text});
        return;
      } catch (error) {
        if (error.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      status.textContent = 'Versículos copiados.';
    } catch (_) {
      shareText.value = text;
      shareText.hidden = false;
      shareText.focus();
      shareText.select();
    }
  };

  const syncingNoteAccounts = new Set();
  let noteRequest = 0;

  function accountNoteStore(uid) {
    try {
      return JSON.parse(localStorage.getItem('cdoBibleNotes:' + uid)) || {};
    } catch (_) {
      return {};
    }
  }

  function storeAccountNotes(uid, data) {
    try {
      localStorage.setItem('cdoBibleNotes:' + uid, JSON.stringify(data));
      return true;
    } catch (_) {
      return false;
    }
  }

  function currentNoteContext(account, chapter) {
    return reading && chapterKey() === chapter && window.cdoBibleNoteAccount?.()?.uid === account.uid;
  }

  function displayNote(value) {
    note.value = value;
    deleteNote.hidden = !value;
  }

  async function loadNote() {
    const request = ++noteRequest;
    const account = window.cdoBibleNoteAccount?.();
    noteStatus.textContent = '';
    importNote.hidden = true;
    if (!account) {
      displayNote(chapterData().note || '');
      return;
    }
    const chapter = chapterKey();
    const local = accountNoteStore(account.uid)[chapter];
    const visible = local?.text || '';
    displayNote(visible);
    if (local?.pending) {
      noteStatus.textContent = 'Observação guardada neste dispositivo. A sincronizar…';
      syncNotes(account);
      return;
    }
    try {
      const text = await account.read(chapter);
      if (request !== noteRequest || !currentNoteContext(account, chapter)) return;
      const data = accountNoteStore(account.uid);
      if (data[chapter]?.pending) return;
      data[chapter] = {text, pending:false};
      storeAccountNotes(account.uid, data);
      if (note.value === visible) {
        displayNote(text);
        importNote.hidden = Boolean(text) || !chapterData().note;
      }
    } catch (_) {
      if (request === noteRequest && currentNoteContext(account, chapter)) {
        noteStatus.textContent = 'Não foi possível consultar a conta. As observações guardadas neste dispositivo continuam disponíveis.';
      }
    }
  }

  async function syncNotes(account = window.cdoBibleNoteAccount?.()) {
    if (!account || syncingNoteAccounts.has(account.uid)) return;
    syncingNoteAccounts.add(account.uid);
    try {
      while (window.cdoBibleNoteAccount?.()?.uid === account.uid) {
        const queued = Object.entries(accountNoteStore(account.uid)).find(([, item]) => item.pending);
        if (!queued) break;
        const [chapter, item] = queued;
        try {
          await account.write(chapter, item.text);
        } catch (_) {
          if (currentNoteContext(account, chapter)) {
            noteStatus.textContent = 'Observação guardada neste dispositivo. A sincronização será tentada novamente.';
          }
          break;
        }
        const data = accountNoteStore(account.uid);
        if (data[chapter]?.revision !== item.revision) continue;
        data[chapter] = {text:item.text, pending:false};
        if (!storeAccountNotes(account.uid, data)) break;
        if (currentNoteContext(account, chapter)) noteStatus.textContent = item.text ? 'Observação sincronizada.' : 'Observação apagada da conta.';
      }
    } finally {
      syncingNoteAccounts.delete(account.uid);
    }
  }

  function refreshNotesAccount() {
    if (reading) loadNote();
    syncNotes();
  }

  window.addEventListener('cdoBibleAccountChanged', refreshNotesAccount);
  window.addEventListener('online', refreshNotesAccount);

  function saveNote(value) {
    const account = window.cdoBibleNoteAccount?.();
    if (account) {
      const chapter = chapterKey();
      const data = accountNoteStore(account.uid);
      data[chapter] = {text:value, pending:true, revision:crypto.randomUUID()};
      if (!storeAccountNotes(account.uid, data)) {
        noteStatus.textContent = 'Não foi possível guardar neste dispositivo.';
        return;
      }
      noteRequest++;
      importNote.hidden = true;
      displayNote(value);
      noteStatus.textContent = 'Observação guardada neste dispositivo. A sincronizar…';
      syncNotes(account);
      return;
    }
    if (saveChapterData({...chapterData(), note:value})) {
      note.value = value;
      deleteNote.hidden = !value;
      noteStatus.textContent = value ? 'Observação guardada neste dispositivo.' : 'Observação apagada.';
    } else {
      noteStatus.textContent = 'Não foi possível guardar neste dispositivo.';
    }
  }

  byId('cdoBibleSaveNote').onclick = () => saveNote(note.value.trim());
  deleteNote.onclick = () => saveNote('');
  importNote.onclick = () => {
    const text = chapterData().note;
    if (window.cdoBibleNoteAccount?.() && text && !note.value) saveNote(text);
  };
  for (const back of panel.querySelectorAll('[data-bible-menu]')) back.onclick = () => {
    renderRequest++;
    showView(menu);
    byId('cdoBibleTitle').focus();
  };
  function openTestaments() {
    renderRequest++;
    showView(testaments);
    byId('cdoBibleTestamentsTitle').focus();
  }

  byId('cdoBibleRead').onclick = openTestaments;
  byId('cdoBibleBooksBack').onclick = openTestaments;
  byId('cdoBibleChangeTestament').onclick = () => {
    if (reading) openBookGrid(reading.book >= 39);
    else openTestaments();
  };
  byId('cdoBibleNewTestament').onclick = () => openBookGrid(true);
  byId('cdoBibleOldTestament').onclick = () => openBookGrid(false);
  byId('cdoBibleStudies').onclick = async () => {
    showView(studies);
    if (studiesLoaded) return;
    const studyStatus = byId('cdoBibleStudyStatus');
    studyStatus.textContent = 'A carregar os estudos…';
    try {
      const response = await fetch(new URL('estudos.json', editionUrl));
      if (!response.ok) throw new Error('Studies unavailable');
      const entries = await response.json();
      byId('cdoBibleStudyContent').replaceChildren(...entries.map(entry => {
        const article = document.createElement('details');
        const title = document.createElement('summary');
        title.textContent = entry.title;
        article.append(title);
        for (const text of entry.paragraphs) {
          const paragraph = document.createElement('p');
          paragraph.textContent = text;
          article.append(paragraph);
        }
        return article;
      }));
      studiesLoaded = true;
      studyStatus.textContent = '';
    } catch (_) {
      studyStatus.textContent = 'Não foi possível carregar os estudos. Volte ao submenu para tentar novamente.';
    }
  };
  byId('cdoDailyBackToBible').onclick = () => document.querySelector('#bottomDock [data-target="cdoBible"]')?.click();

  let requestedReference = '';
  new MutationObserver(() => {
    if (!panel.classList.contains('active')) { renderRequest++; return; }
    const reference = requestedReference;
    requestedReference = '';
    showView(reference ? reader : menu);
    if (reference) openReading(reference);
  }).observe(panel, {attributes:true, attributeFilter:['class']});
  document.addEventListener('click', event => {
    const link = event.target.closest('[data-bible-ref]');
    if (!link) return;
    const reference = link.dataset.bibleRef;
    if (!reference) return;
    if (panel.classList.contains('active')) {
      showView(reader);
      openReading(reference);
    }
    else {
      requestedReference = reference;
      document.querySelector('#bottomDock [data-target="cdoBible"]')?.click();
    }
  });

  function prefetchEdition() { downloadEdition().catch(() => {}); }
  window.addEventListener('load', () => {
    setTimeout(() => { if (navigator.onLine) prefetchEdition(); }, 6000);
  }, {once:true});
  window.addEventListener('online', prefetchEdition);
})();
