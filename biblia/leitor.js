(() => {
  const panel = document.getElementById('cdoBible');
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
  const planView = byId('cdoBiblePlan');
  const testaments = byId('cdoBibleTestaments');
  const bookGrid = byId('cdoBibleBooks');
  const chapterGrid = byId('cdoBibleChapters');
  let chapterBook;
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
  let studyEntries, currentStudy;

  function showView(view) {
    for (const section of [menu, testaments, bookGrid, chapterGrid, reader, studies, planView]) section.hidden = section !== view;
    byId('cdoBibleBackToStudy').hidden = true;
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
    if (!plan || planView.hidden === false) byId('cdoBibleBackToPlan').hidden = true;
    byId('cdoBibleChapterTitle').textContent = book.name + ' ' + position.chapter;
    selecting = false;
    selected.clear();
    shareText.hidden = true;
    shareText.value = '';
    loadNote();
    byId('cdoBibleNotes').hidden = false;
    select.disabled = false;
    byId('cdoBibleOpenChapters').disabled = false;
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
    try { reading = JSON.parse(localStorage.getItem(readingKey)); } catch (_) {}
  }

  async function openReading(reference = '') {
    const request = ++renderRequest;
    byId('cdoBibleBackToPlan').hidden = true;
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
    byId('cdoBibleBackToPlan').hidden = true;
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
      card.onclick = () => openChapterGrid(index);
      grid.append(card);
    }
    message.hidden = true;
  }

  function openChapterGrid(bookIndex, returnId) {
    const book = books?.[bookIndex];
    if (!book) return;
    chapterBook = bookIndex;
    showView(chapterGrid);
    const heading = byId('cdoBibleChaptersTitle');
    heading.textContent = book.name + ' · Capítulos';
    const grid = byId('cdoBibleChapterGrid');
    grid.replaceChildren(...Object.keys(book.chapters).map(number => {
      const chapter = Number(number);
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = number;
      button.setAttribute('aria-label', book.name + ', capítulo ' + number);
      if (reading?.book === bookIndex && reading.chapter === chapter) button.setAttribute('aria-current', 'true');
      button.onclick = () => {
        showView(reader);
        showChapter({book:bookIndex, chapter});
        if (returnId) byId(returnId).hidden = false;
        byId('cdoBibleChapterTitle').focus();
      };
      return button;
    }));
    heading.focus();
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

  byId('cdoBibleChaptersBack').onclick = () => openBookGrid(chapterBook >= 39);
  byId('cdoBibleOpenChapters').onclick = () => {
    if (!reading) return;
    const returnId = ['cdoBibleBackToPlan', 'cdoBibleBackToStudy'].find(id => !byId(id).hidden);
    openChapterGrid(reading.book, returnId);
  };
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
  function openStudy(entry) {
    const dialog = byId('cdoBibleStudyDialog');
    const title = byId('cdoBibleStudyTitle');
    currentStudy = entry;
    title.textContent = entry.title;
    byId('cdoBibleStudyCopy').replaceChildren(...entry.paragraphs.flatMap((text, index) => {
      if (text.startsWith('### ')) {
        const heading = document.createElement('h4');
        heading.textContent = text.slice(4);
        return [heading];
      }
      const paragraph = document.createElement('p');
      const label = /^(Leitura principal|Leia também|Para refletir|Referência consultada) — (.*)$/.exec(text);
      if (!label) {
        paragraph.textContent = text;
        return [paragraph];
      }
      const heading = document.createElement('h4');
      heading.textContent = label[1];
      const references = entry.references?.[index];
      if (references?.length) {
        const links = document.createElement('div');
        links.className = 'cdo-study-references';
        for (const reference of references) {
          const button = document.createElement('button');
          button.type = 'button';
          button.textContent = reference;
          button.dataset.bibleRef = reference;
          button.onclick = () => dialog.close();
          links.append(button);
        }
        return [heading, links];
      }
      paragraph.textContent = label[2];
      return [heading, paragraph];
    }));
    if (!dialog.open) dialog.showModal();
    title.focus();
    dialog.scrollTop = 0;
  }

  const planKey = 'cdoBibleAnnualPlan:v1';
  const millisecondsPerDay = 86400000;
  const lisbonDate = new Intl.DateTimeFormat('pt-PT', {
    timeZone:'Europe/Lisbon', year:'numeric', month:'2-digit', day:'2-digit'
  });
  const planDateLabel = new Intl.DateTimeFormat('pt-PT', {
    timeZone:'UTC', day:'numeric', month:'short', year:'numeric'
  });
  const planStatus = byId('cdoBiblePlanStatus');
  let plan, planChapters, weekStart, pendingAdjustment;

  function todayForPlan() {
    const parts = Object.fromEntries(lisbonDate.formatToParts(new Date()).map(({type,value}) => [type,value]));
    return Math.floor(Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day)) / millisecondsPerDay);
  }

  function spreadReading(indices, firstDay, lastDay, dates) {
    const days = lastDay - firstDay + 1;
    for (let day = 0; day < days; day++) {
      const first = Math.floor(day * indices.length / days);
      const end = Math.floor((day + 1) * indices.length / days);
      for (let index = first; index < end; index++) dates[indices[index]] = firstDay + day;
    }
  }

  function describePlanDate(day) {
    return planDateLabel.format(new Date(day * millisecondsPerDay));
  }

  function savePlan() {
    try {
      localStorage.setItem(planKey, JSON.stringify(plan));
      planStatus.textContent = '';
    } catch (_) {
      planStatus.textContent = 'Não foi possível guardar o plano neste dispositivo.';
    }
  }

  function showPlanWeek(day) {
    const lastWeek = plan.start + Math.floor((plan.end - plan.start) / 7) * 7;
    weekStart = Math.max(plan.start, Math.min(lastWeek, plan.start + Math.floor((day - plan.start) / 7) * 7));
    pendingAdjustment = null;
    byId('cdoBiblePlanConfirm').hidden = true;
    byId('cdoBiblePlanAdjustment').textContent = '';
    renderPlan();
  }

  function renderPlan() {
    const complete = new Set(plan.done);
    const total = planChapters.length;
    const today = todayForPlan();
    byId('cdoBiblePlanStart').hidden = true;
    byId('cdoBiblePlanActive').hidden = false;
    const progress = byId('cdoBiblePlanProgress');
    progress.max = total;
    progress.value = complete.size;
    byId('cdoBiblePlanSummary').textContent = complete.size + ' de ' + total + ' capítulos lidos · Meta: ' + describePlanDate(plan.end);
    byId('cdoBiblePlanPrev').disabled = weekStart === plan.start;
    byId('cdoBiblePlanNext').disabled = weekStart + 7 > plan.end;
    byId('cdoBiblePlanAdjust').disabled = complete.size === total || today > plan.end
      || !plan.dates.some((day, index) => day < today && !complete.has(index));
    const days = [];
    for (let day = weekStart; day < weekStart + 7 && day <= plan.end; day++) {
      const indices = plan.dates.flatMap((scheduled, index) => scheduled === day ? [index] : []);
      const daySection = document.createElement('section');
      daySection.className = 'cdo-bible-plan-day';
      const done = indices.length > 0 && indices.every(index => complete.has(index));
      daySection.dataset.done = String(done);
      const heading = document.createElement('h4');
      heading.textContent = describePlanDate(day) + (day === today ? ' · Hoje' : '') + (done ? ' · Concluído' : '');
      daySection.append(heading);
      if (!indices.length) daySection.append('Sem capítulos programados.');
      for (const index of indices) {
        const position = planChapters[index];
        const reference = books[position.book].name + ' ' + position.chapter;
        const row = document.createElement('div');
        row.className = 'cdo-bible-controls';
        const read = document.createElement('button');
        read.type = 'button';
        read.textContent = reference;
        read.onclick = () => {
          showView(reader);
          showChapter(position);
          byId('cdoBibleBackToPlan').hidden = false;
          byId('cdoBibleChapterTitle').focus();
        };
        const markChapter = document.createElement('label');
        const check = document.createElement('input');
        check.type = 'checkbox';
        check.id = 'cdoPlanChapter-' + index;
        check.checked = complete.has(index);
        check.onchange = () => {
          const doneChapters = new Set(plan.done);
          if (check.checked) doneChapters.add(index);
          else doneChapters.delete(index);
          plan.done = [...doneChapters];
          savePlan();
          if (pendingAdjustment) showPlanWeek(weekStart);
          else renderPlan();
          byId(check.id)?.focus();
        };
        markChapter.append(check, ' Lido');
        check.setAttribute('aria-label', reference + ' lido');
        row.append(read, markChapter);
        daySection.append(row);
      }
      days.push(daySection);
    }
    byId('cdoBiblePlanDays').replaceChildren(...days);
  }

  byId('cdoBiblePlanOpen').onclick = async () => {
    const request = ++renderRequest;
    showView(planView);
    planStatus.textContent = 'A carregar a Bíblia…';
    try {
      await ensureBooks();
    } catch (_) {
      if (request === renderRequest) planStatus.textContent = 'Não foi possível carregar o plano. Volte ao submenu para tentar novamente.';
      return;
    }
    if (request !== renderRequest) return;
    planChapters ||= books.flatMap((book, index) => Object.keys(book.chapters).map(chapter => ({book:index, chapter:Number(chapter)})));
    if (!plan) {
      try { plan = JSON.parse(localStorage.getItem(planKey)); } catch (_) {}
    }
    planStatus.textContent = '';
    if (plan?.dates?.length === planChapters.length) {
      showPlanWeek(todayForPlan());
    } else {
      byId('cdoBiblePlanDate').value = new Date(todayForPlan() * millisecondsPerDay).toISOString().slice(0,10);
      byId('cdoBiblePlanBegin').disabled = false;
    }
  };

  byId('cdoBiblePlanStart').onsubmit = event => {
    event.preventDefault();
    const start = Date.parse(byId('cdoBiblePlanDate').value) / millisecondsPerDay;
    if (!Number.isInteger(start) || !planChapters) return;
    const end = start + 364;
    plan = {start, end, done:[], dates:[]};
    spreadReading(planChapters.map((_, index) => index), start, end, plan.dates);
    savePlan();
    showPlanWeek(todayForPlan());
  };
  byId('cdoBiblePlanPrev').onclick = () => showPlanWeek(weekStart - 7);
  byId('cdoBiblePlanNext').onclick = () => showPlanWeek(weekStart + 7);
  byId('cdoBiblePlanToday').onclick = () => showPlanWeek(todayForPlan());
  byId('cdoBibleBackToPlan').onclick = () => {
    showView(planView);
    byId('cdoBibleBackToPlan').hidden = true;
    showPlanWeek(weekStart);
  };
  byId('cdoBiblePlanAdjust').onclick = () => {
    const today = todayForPlan();
    if (today > plan.end) return;
    const complete = new Set(plan.done);
    const remaining = plan.dates.flatMap((_, index) => complete.has(index) ? [] : [index]);
    if (!remaining.length) return;
    const days = plan.end - today + 1;
    const min = Math.floor(remaining.length / days);
    const max = Math.ceil(remaining.length / days);
    pendingAdjustment = {today, remaining};
    byId('cdoBiblePlanAdjustment').textContent = 'Pendentes: ' + remaining.length + ' capítulos. Para manter a meta, a nova carga será de '
      + (min === max ? max : min + ' a ' + max) + ' capítulos por dia a partir de hoje. O progresso será preservado.';
    byId('cdoBiblePlanConfirm').hidden = false;
  };
  byId('cdoBiblePlanConfirm').onclick = () => {
    if (!pendingAdjustment) return;
    if (pendingAdjustment.today !== todayForPlan()) {
      byId('cdoBiblePlanAdjust').onclick();
      return;
    }
    spreadReading(pendingAdjustment.remaining, pendingAdjustment.today, plan.end, plan.dates);
    savePlan();
    showPlanWeek(todayForPlan());
  };

  const studySearch = byId('cdoBibleStudySearch');
  const studyStatus = byId('cdoBibleStudyStatus');

  function renderStudies() {
    const query = normalizeBook(studySearch.value);
    const matches = studyEntries.filter(entry => normalizeBook(entry.title).includes(query));
    byId('cdoBibleStudyContent').replaceChildren(...matches.map(entry => {
      const card = document.createElement('button');
      card.type = 'button';
      card.textContent = entry.title;
      card.onclick = () => openStudy(entry);
      return card;
    }));
    studyStatus.textContent = !matches.length ? 'Nenhum estudo encontrado.'
      : (query ? matches.length + ' de ' + studyEntries.length + ' estudos' : studyEntries.length + ' estudos');
  }

  studySearch.oninput = () => { if (studyEntries) renderStudies(); };
  byId('cdoBibleStudies').onclick = async () => {
    showView(studies);
    if (studyEntries) return;
    studyStatus.textContent = 'A carregar os estudos…';
    try {
      const response = await fetch(new URL('estudos.json?v=2', editionUrl));
      if (!response.ok) throw new Error('Studies unavailable');
      studyEntries = await response.json();
      studySearch.disabled = false;
      renderStudies();
    } catch (_) {
      studyStatus.textContent = 'Não foi possível carregar os estudos. Volte ao submenu para tentar novamente.';
    }
  };

  byId('cdoBibleBackToStudy').onclick = () => {
    if (!currentStudy) return;
    showView(studies);
    openStudy(currentStudy);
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
      const fromStudy = Boolean(link.closest('#cdoBibleStudyDialog'));
      showView(reader);
      byId('cdoBibleBackToStudy').hidden = !fromStudy;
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
