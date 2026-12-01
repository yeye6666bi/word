(() => {
  'use strict';
  const STORAGE_KEY = 'wordlight.words.v1';
  const PLACEHOLDER = '待补充释义';
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  let words = loadWords();
  let filter = 'all';
  let quiz = null;
  let toastTimer;

  function loadWords() {
    try {
      const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
      return Array.isArray(stored) ? stored.filter(w => w && w.id && w.word).map(w => ({ id: String(w.id), word: String(w.word), meaning: String(w.meaning || PLACEHOLDER), context: String(w.context || ''), mastered: Boolean(w.mastered), createdAt: Number(w.createdAt) || Date.now() })) : [];
    } catch { return []; }
  }
  function save() { try { localStorage.setItem(STORAGE_KEY, JSON.stringify(words)); } catch { showToast('保存失败：浏览器存储空间可能已满'); } }
  function escapeHtml(value) { return String(value).replace(/[&<>"']/g, ch => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[ch])); }
  function showToast(message) { const el = $('#toast'); el.textContent = message; el.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 2600); }
  function showView(name) { $$('.view').forEach(v => v.classList.remove('active')); $$('.nav-item').forEach(b => b.classList.toggle('active', b.dataset.view === name)); if (name === 'home') $('#home-view').classList.add('active'); else $('#library-view').classList.add('active'); render(); window.scrollTo({top:0,behavior:'smooth'}); }
  function openModal(word = null) { $('#word-form').dataset.editId = word ? word.id : ''; $('#modal-title').textContent = word ? '编辑单词' : '添加一个单词'; $('#word-input').value = word?.word || ''; $('#meaning-input').value = word?.meaning === PLACEHOLDER ? '' : (word?.meaning || ''); $('#meaning-input').placeholder = '例如：意外发现美好事物的能力'; $('#context-input').value = word?.context || ''; $('#word-modal').classList.remove('hidden'); setTimeout(() => $('#word-input').focus(), 30); }
  function closeModal() { $('#word-modal').classList.add('hidden'); $('#word-form').reset(); }
  function addOrUpdate(word, meaning, context, id = '') { const existing = id ? words.find(w => w.id === id) : null; if (existing) { existing.word = word; existing.meaning = meaning || PLACEHOLDER; existing.context = context; } else { words.unshift({ id: crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`, word, meaning: meaning || PLACEHOLDER, context, mastered:false, createdAt:Date.now() }); } save(); render(); }

  function render() {
    const mastered = words.filter(w => w.mastered).length;
    const remaining = words.length - mastered;
    $('#stat-total').textContent = words.length;
    $('#stat-mastered').textContent = mastered;
    $('#stat-review').textContent = remaining;
    $('#side-word-count').textContent = words.length;
    $('#all-remaining').textContent = `${remaining} 个单词`;
    $('#start-hint').textContent = words.length ? (remaining ? '准备好就开始吧 ✨' : '太棒了，所有单词都已掌握！') : '先添加一些单词，开始你的词汇之旅';
    $('#start-quiz').disabled = remaining === 0;
    $('#start-quiz').style.opacity = remaining ? '1' : '.55';
    const recent = $('#recent-words');
    if (!words.length) recent.innerHTML = '<div class="recent-empty">还没有单词，导入或添加单词后会显示在这里。</div>';
    else recent.innerHTML = words.slice(0, 6).map(w => `<div class="recent-word"><div><strong>${escapeHtml(w.word)}</strong><small>${escapeHtml(w.meaning)}</small></div><span class="word-pill ${w.mastered ? 'mastered' : ''}">${w.mastered ? '已掌握' : '待复习'}</span></div>`).join('');
    renderTable();
  }
  function renderTable() {
    const query = ($('#word-search')?.value || '').trim().toLowerCase();
    const visible = words.filter(w => (filter === 'all' || (filter === 'mastered' ? w.mastered : !w.mastered)) && (!query || `${w.word} ${w.meaning} ${w.context}`.toLowerCase().includes(query)));
    $('#word-table-body').innerHTML = visible.map(w => `<tr><td>${escapeHtml(w.word)}</td><td class="meaning-cell">${escapeHtml(w.meaning)}${w.context ? `<br><span style="color:#a1a2af;font-size:10px">${escapeHtml(w.context)}</span>` : ''}</td><td><span class="status-badge ${w.mastered ? 'done' : ''}">${w.mastered ? '✓ 已掌握' : '○ 待复习'}</span></td><td><button class="row-action" data-edit="${escapeHtml(w.id)}">编辑</button><button class="row-action delete" data-delete="${escapeHtml(w.id)}">删除</button></td></tr>`).join('');
    $('#library-empty').classList.toggle('hidden', visible.length > 0);
    $('.word-table').style.display = visible.length ? 'table' : 'none';
    if (words.length && !visible.length) { $('#library-empty').classList.remove('hidden'); $('#library-empty strong').textContent = '没有找到匹配的单词'; $('#library-empty p').textContent = '试试其他搜索词，或切换筛选条件。'; $('#empty-add-word').style.display = 'none'; }
    else { $('#library-empty strong').textContent = '这里还没有单词'; $('#library-empty p').textContent = '上传一份词汇表，或手动添加你的第一个单词。'; $('#empty-add-word').style.display = ''; }
  }
  function normalizeWord(value) { return String(value || '').trim().replace(/^[\s\uFEFF]+|[\s\uFEFF]+$/g, '').replace(/^["'“”‘’]+|["'“”‘’]+$/g, '').trim(); }
  function parseRows(rows) {
    const found = [];
    for (const row of rows) {
      if (!row) continue;
      let cells = Array.isArray(row) ? row : [row];
      cells = cells.map(x => String(x ?? '').trim()).filter(Boolean);
      if (!cells.length) continue;
      const joined = cells.join(' ').trim();
      if (/^(word|单词|英文|english|vocabulary)\s*[,\t|：:]/i.test(joined) || /^(释义|中文|meaning|translation)$/i.test(joined)) continue;
      let word = '', meaning = '', context = '';
      if (cells.length > 1 && /[A-Za-z]/.test(cells[0]) && cells[0].length < 100) {
        word = cells[0]; meaning = cells[1] || ''; context = cells.slice(2).join(' / ');
      } else {
        const line = joined;
        let match = line.match(/^([A-Za-z][A-Za-z\s'-]{0,60}?)(?:\s*[,，\t|：:;；–—-]\s+|\s{2,})(.+)$/);
        if (match) { word = match[1]; meaning = match[2]; }
        else {
          const token = line.match(/\b[A-Za-z][A-Za-z'-]{1,39}\b/);
          if (token) { word = token[0]; meaning = line.replace(token[0], '').replace(/^[\s:：,，;；|—–-]+/, '').trim(); }
        }
      }
      word = normalizeWord(word); meaning = normalizeWord(meaning); context = normalizeWord(context);
      if (!word || !/[A-Za-z]/.test(word) || word.length > 100) continue;
      if (!meaning) meaning = PLACEHOLDER;
      found.push({ word, meaning, context });
    }
    const dedupe = new Map();
    for (const item of found) { const key = item.word.toLowerCase(); if (!dedupe.has(key) || dedupe.get(key).meaning === PLACEHOLDER && item.meaning !== PLACEHOLDER) dedupe.set(key, item); }
    return [...dedupe.values()];
  }
  function parseText(text) { return parseRows(String(text).replace(/\r/g, '').split('\n').map(line => line.split(/\t|\s*,\s*|\s*\|\s*/))); }
  async function fileToWords(file) {
    const ext = file.name.split('.').pop().toLowerCase();
    if (['xlsx','xls'].includes(ext)) {
      if (!window.XLSX) throw new Error('Excel 解析组件尚未加载，请检查网络后重试。');
      const wb = XLSX.read(await file.arrayBuffer(), { type:'array' });
      return wb.SheetNames.flatMap(name => parseRows(XLSX.utils.sheet_to_json(wb.Sheets[name], { header:1, raw:false })));
    }
    if (ext === 'txt' || ext === 'csv') return parseText(await file.text());
    if (ext === 'pdf') {
      if (!window.pdfjsLib) throw new Error('PDF 解析组件尚未加载，请检查网络后重试。');
      pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
      const pdf = await pdfjsLib.getDocument({data: await file.arrayBuffer()}).promise; let text = '';
      for (let i=1;i<=pdf.numPages;i++) { const page=await pdf.getPage(i); const content=await page.getTextContent(); let line=''; let lastY=null; for(const item of content.items){ if(lastY!==null && Math.abs(item.transform[5]-lastY)>4) line+='\n'; line+=item.str+' '; lastY=item.transform[5]; } text+=line+'\n'; }
      return parseText(text);
    }
    if (ext === 'docx') {
      if (!window.mammoth) throw new Error('Word 解析组件尚未加载，请检查网络后重试。');
      const result = await mammoth.extractRawText({arrayBuffer: await file.arrayBuffer()}); return parseText(result.value);
    }
    if (ext === 'pptx') {
      if (!window.JSZip) throw new Error('PPT 解析组件尚未加载，请检查网络后重试。');
      const zip = await JSZip.loadAsync(await file.arrayBuffer()); const names=Object.keys(zip.files).filter(n=>/^ppt\/slides\/slide\d+\.xml$/.test(n)).sort((a,b)=>Number(a.match(/slide(\d+)/)[1])-Number(b.match(/slide(\d+)/)[1])); let text='';
      for(const name of names){const xml=await zip.file(name).async('text');const doc=new DOMParser().parseFromString(xml,'application/xml');text+=Array.from(doc.getElementsByTagName('a:t')).map(n=>n.textContent).join(' ')+'\n';}
      return parseText(text);
    }
    if (['doc','ppt'].includes(ext)) throw new Error(`暂不支持旧版 .${ext} 格式，请另存为 .${ext}x 后再上传。`);
    throw new Error(`暂不支持 .${ext} 格式。`);
  }
  async function importFiles(fileList) {
    const files=[...fileList]; if(!files.length)return; const status=$('#upload-status'); status.textContent=`正在解析 ${files.length} 个文件…`;
    let added=0, failed=[];
    for(const file of files){try{const parsed=await fileToWords(file);let fileAdded=0;for(const item of parsed){const existing=words.find(w=>w.word.toLowerCase()===item.word.toLowerCase());if(existing){if(existing.meaning===PLACEHOLDER&&item.meaning!==PLACEHOLDER)existing.meaning=item.meaning;if(!existing.context&&item.context)existing.context=item.context;}else{words.push({id:crypto.randomUUID?crypto.randomUUID():`${Date.now()}-${Math.random()}`,...item,mastered:false,createdAt:Date.now()});fileAdded++;}}added+=fileAdded;if(!parsed.length)failed.push(`${file.name}（未识别到英文单词）`);}catch(error){failed.push(`${file.name}（${error.message}）`);}}
    save();render();$('#file-input').value='';
    if(failed.length){status.textContent=`新增 ${added} 个单词。${failed.join('；')}`;}
    else{status.textContent=`导入完成！新增 ${added} 个单词${added===0?'（没有发现新词）':''}。`;}
    if(added)showToast(`成功收录 ${added} 个单词`);
  }
  function meaningSimilarity(a,b){const x=(a||'').replace(/[\s，。；、,.!?！？]/g,'');const y=(b||'').replace(/[\s，。；、,.!?！？]/g,'');if(!x||!y||x===PLACEHOLDER||y===PLACEHOLDER)return 0;let score=0;for(const ch of new Set(x))if(y.includes(ch))score++;return score/Math.max(1,Math.min(new Set(x).size,new Set(y).size));}
  function createQuiz(mode){const candidates=words.filter(w=>!w.mastered);if(!candidates.length){showToast('先添加待复习的单词吧');return;}let pool=candidates;if(mode==='related'&&candidates.length>1){const seed=candidates[Math.floor(Math.random()*candidates.length)];const related=candidates.filter(w=>w.id===seed.id||meaningSimilarity(seed.meaning,w.meaning)>0.15);if(related.length>1)pool=related;else showToast('暂时没有明显关联词组，先随机练习全部待复习词');}
    quiz={pool,order:shuffle(pool.map(w=>w.id)),index:0,current:null,answered:false,marked:false,sessionMarked:new Set()};$('#home-view').classList.remove('active');$('#library-view').classList.remove('active');$('#quiz-view').classList.add('active');$$('.nav-item').forEach(b=>b.classList.remove('active'));nextQuestion();window.scrollTo({top:0,behavior:'smooth'});}
  function shuffle(items){for(let i=items.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[items[i],items[j]]=[items[j],items[i]];}return items;}
  function getChoices(correct){let others=words.filter(w=>w.id!==correct.id&&w.meaning!==PLACEHOLDER&&w.meaning!==correct.meaning);others.sort((a,b)=>meaningSimilarity(correct.meaning,b.meaning)-meaningSimilarity(correct.meaning,a.meaning));let distractors=others.slice(0,3);if(distractors.length<3){const extra=words.filter(w=>w.id!==correct.id&&!distractors.some(d=>d.id===w.id)&&w.meaning!==correct.meaning);distractors=[...distractors,...shuffle(extra).slice(0,3-distractors.length)];}const options=shuffle([correct,...distractors].map(w=>({id:w.id,meaning:w.meaning})));return options;}
  function nextQuestion(){if(!quiz)return;if(quiz.index>=quiz.order.length){finishQuiz();return;}const word=words.find(w=>w.id===quiz.order[quiz.index]);if(!word){quiz.index++;nextQuestion();return;}quiz.current=word;quiz.answered=false;quiz.marked=false;$('#quiz-word').textContent=word.word;$('#quiz-pronunciation').textContent=word.context?`上下文：${word.context}`:'';$('#quiz-counter').textContent=`${quiz.index+1} / ${quiz.order.length}`;$('#progress-fill').style.width=`${quiz.index/quiz.order.length*100}%`;$('#answer-feedback').textContent='';$('#answer-feedback').className='answer-feedback';$('#next-word').disabled=true;$('#mark-word').classList.remove('marked');$('#mark-word').innerHTML='☆ <span>记住了，标记为已掌握</span>';const options=getChoices(word);$('#choices').innerHTML=options.map((option,i)=>`<button class="choice-button" data-choice="${escapeHtml(option.id)}"><span class="choice-letter">${String.fromCharCode(65+i)}</span>${escapeHtml(option.meaning)}</button>`).join('');}
  function answer(id,button){if(!quiz||quiz.answered)return;quiz.answered=true;const correct=id===quiz.current.id;$$('.choice-button').forEach(el=>{el.disabled=true;if(el.dataset.choice===quiz.current.id)el.classList.add('correct');});const feedback=$('#answer-feedback');if(correct){feedback.textContent='回答正确！记住了可以标记为已掌握。';feedback.classList.add('is-correct');}else{button.classList.add('wrong');feedback.textContent=`正确释义：${quiz.current.meaning}${quiz.current.meaning===PLACEHOLDER?'（请在词库中补充释义）':''}`;feedback.classList.add('is-wrong');}$('#next-word').disabled=false;}
  function finishQuiz(){const masteredNow=quiz.sessionMarked.size;$('#progress-fill').style.width='100%';$('#quiz-word').textContent='练习完成';$('#quiz-pronunciation').textContent='';$('#choices').innerHTML=`<div class="completion-card"><div class="completion-icon">✦</div><strong>这一轮完成啦！</strong><p>本轮标记掌握 ${masteredNow} 个单词，还有 ${words.filter(w=>!w.mastered).length} 个待复习。</p></div>`;$('#answer-feedback').textContent='';$('#quiz-actions').innerHTML='<button class="primary-button" id="quiz-home">返回学习首页 <span>→</span></button>';$('#quiz-counter').textContent='完成';$('#quiz-home').addEventListener('click',()=>{quiz=null;$('#quiz-actions').innerHTML='<button class="mark-button" id="mark-word">☆ <span>记住了，标记为已掌握</span></button><button class="next-button" id="next-word" disabled>下一题 <span>→</span></button>';$('#home-view').classList.add('active');$('#quiz-view').classList.remove('active');render();});}
  function markWord(){if(!quiz||!quiz.answered||!quiz.current||quiz.marked)return;quiz.current.mastered=true;quiz.marked=true;quiz.sessionMarked.add(quiz.current.id);save();render();$('#mark-word').classList.add('marked');$('#mark-word').innerHTML='✓ <span>已标记为掌握</span>';showToast('已加入已掌握词汇');}

  $('#today-label').textContent=new Intl.DateTimeFormat('zh-CN',{month:'long',day:'numeric',weekday:'short'}).format(new Date());
  $$('.nav-item').forEach(button=>button.addEventListener('click',()=>showView(button.dataset.view)));
  $$('[data-open-library]').forEach(button=>button.addEventListener('click',()=>showView('library')));
  $$('.study-option').forEach(button=>button.addEventListener('click',()=>{$$('.study-option').forEach(b=>b.classList.remove('selected'));button.classList.add('selected');}));
  $('#start-quiz').addEventListener('click',()=>createQuiz($('.study-option.selected')?.dataset.mode||'all'));
  $('#add-word-open').addEventListener('click',()=>openModal());$('#empty-add-word').addEventListener('click',()=>openModal());$('#close-modal').addEventListener('click',closeModal);$('#cancel-modal').addEventListener('click',closeModal);
  $('#word-modal').addEventListener('click',e=>{if(e.target===$('#word-modal'))closeModal();});
  $('#word-form').addEventListener('submit',e=>{e.preventDefault();const word=normalizeWord($('#word-input').value);const meaning=normalizeWord($('#meaning-input').value);const context=normalizeWord($('#context-input').value);const id=e.currentTarget.dataset.editId;const duplicate=words.find(w=>w.word.toLowerCase()===word.toLowerCase()&&w.id!==id);if(duplicate){showToast('这个单词已经在词库中了');return;}addOrUpdate(word,meaning,context,id);closeModal();showToast(id?'单词已更新':'单词已添加');});
  $$('.filter-tab').forEach(button=>button.addEventListener('click',()=>{$$('.filter-tab').forEach(b=>b.classList.remove('active'));button.classList.add('active');filter=button.dataset.filter;renderTable();}));
  $('#word-search').addEventListener('input',renderTable);
  $('#word-table-body').addEventListener('click',e=>{const edit=e.target.closest('[data-edit]');const del=e.target.closest('[data-delete]');if(edit){const w=words.find(item=>item.id===edit.dataset.edit);if(w)openModal(w);}if(del){const w=words.find(item=>item.id===del.dataset.delete);if(w&&confirm(`确定删除“${w.word}”吗？`)){words=words.filter(item=>item.id!==w.id);save();render();showToast('单词已删除');}}});
  $('#file-input').addEventListener('change',e=>importFiles(e.target.files));
  const drop=$('#drop-zone');drop.addEventListener('dragover',e=>{e.preventDefault();drop.classList.add('dragging');});drop.addEventListener('dragleave',()=>drop.classList.remove('dragging'));drop.addEventListener('drop',e=>{e.preventDefault();drop.classList.remove('dragging');importFiles(e.dataTransfer.files);});
  $('#choices').addEventListener('click',e=>{const button=e.target.closest('[data-choice]');if(button)answer(button.dataset.choice,button);});
  $('#mark-word').addEventListener('click',markWord);$('#next-word').addEventListener('click',()=>{if(!quiz?.answered)return;quiz.index++;nextQuestion();});
  $('#quit-quiz').addEventListener('click',()=>{if(confirm('退出本次自测？已标记的单词会保留。')){quiz=null;$('#quiz-view').classList.remove('active');$('#home-view').classList.add('active');render();}});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('#word-modal').classList.contains('hidden'))closeModal();});
  const style=document.createElement('style');style.textContent='.completion-card{grid-column:1/-1;background:#faf9ff;border:1px solid #eeebfc;border-radius:12px;padding:22px;color:#77758d}.completion-icon{font-size:26px;color:#8878e0;margin-bottom:9px}.completion-card strong{display:block;color:#38374a;font-size:14px}.completion-card p{font-size:11px;line-height:1.7;margin-bottom:0}';document.head.appendChild(style);
  render();
})();
