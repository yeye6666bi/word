(() => {
  'use strict';
  const STORAGE_KEY = 'wordlight.words.v1';
  const PLACEHOLDER = '待补充释义';
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  let words = loadWords(), filter = 'all', quiz = null, pendingImport = [], toastTimer;

  function loadWords() {
    try {
      const data = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
      return Array.isArray(data) ? data.filter(w => w && w.id && w.word).map(w => ({ id:String(w.id), word:String(w.word), meaning:String(w.meaning || PLACEHOLDER), context:String(w.context || ''), mastered:Boolean(w.mastered), createdAt:Number(w.createdAt) || Date.now() })) : [];
    } catch { return []; }
  }
  function save() { try { localStorage.setItem(STORAGE_KEY, JSON.stringify(words)); return true; } catch { showToast('保存失败：浏览器存储空间可能已满'); return false; } }
  function escapeHtml(value) { return String(value).replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch])); }
  function uid() { return globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`; }
  function showToast(message) { const el=$('#toast'); el.textContent=message; el.classList.add('show'); clearTimeout(toastTimer); toastTimer=setTimeout(()=>el.classList.remove('show'),2800); }
  function showView(name) { $$('.view').forEach(v=>v.classList.remove('active')); $$('.nav-item').forEach(b=>b.classList.toggle('active',b.dataset.view===name)); const view=$(`#${name}-view`); if(view)view.classList.add('active'); render(); window.scrollTo({top:0,behavior:'smooth'}); }
  function openModal(word=null) { const form=$('#word-form'); form.dataset.editId=word?.id||''; $('#modal-title').textContent=word?'编辑单词':'添加一个单词'; $('#word-input').value=word?.word||''; $('#meaning-input').value=word?.meaning===PLACEHOLDER?'':(word?.meaning||''); $('#context-input').value=word?.context||''; $('#word-modal').classList.remove('hidden'); setTimeout(()=>$('#word-input').focus(),30); }
  function closeModal() { $('#word-modal').classList.add('hidden'); $('#word-form').reset(); }
  function normalize(value) { return String(value??'').replace(/\uFEFF/g,'').trim().replace(/^["'“”‘’]+|["'“”‘’]+$/g,'').trim(); }
  function addOrUpdate(word,meaning,context,id='') { const existing=id?words.find(w=>w.id===id):null; if(existing){existing.word=word;existing.meaning=meaning||PLACEHOLDER;existing.context=context;}else words.unshift({id:uid(),word,meaning:meaning||PLACEHOLDER,context,mastered:false,createdAt:Date.now()}); save();render(); }

  function render() {
    const mastered=words.filter(w=>w.mastered).length, remaining=words.length-mastered;
    $('#stat-total').textContent=words.length; $('#stat-mastered').textContent=mastered; $('#stat-review').textContent=remaining; $('#side-word-count').textContent=words.length; $('#all-remaining').textContent=`${remaining} 个单词`;
    $('#start-hint').textContent=!words.length?'先导入或添加单词，开启第一次自测 ✨':remaining?'准备好就开始吧 ✨':'太棒了，所有单词都已掌握！'; $('#start-quiz').disabled=!remaining; $('#start-quiz').classList.toggle('is-disabled',!remaining);
    $('#recent-words').innerHTML=words.length?words.slice(0,6).map(w=>`<div class="recent-word"><div><strong>${escapeHtml(w.word)}</strong><small>${escapeHtml(w.meaning)}</small></div><span class="word-pill ${w.mastered?'mastered':''}">${w.mastered?'已掌握':'待复习'}</span></div>`).join(''):'<div class="recent-empty"><span class="recent-empty-icon">✦</span><strong>你的词库还空空的</strong><span>上传词汇文件或手动添加，单词会显示在这里。</span></div>';
    renderTable();
  }
  function renderTable() {
    const q=($('#word-search')?.value||'').trim().toLowerCase(); const shown=words.filter(w=>(filter==='all'||(filter==='mastered'?w.mastered:!w.mastered))&&(!q||`${w.word} ${w.meaning} ${w.context}`.toLowerCase().includes(q)));
    $('#word-table-body').innerHTML=shown.map(w=>`<tr><td><span class="table-word-icon">Aa</span>${escapeHtml(w.word)}</td><td class="meaning-cell">${escapeHtml(w.meaning)}${w.context?`<br><span class="context-text">${escapeHtml(w.context)}</span>`:''}</td><td><span class="status-badge ${w.mastered?'done':''}">${w.mastered?'✓ 已掌握':'○ 待复习'}</span></td><td><button class="row-action" data-edit="${escapeHtml(w.id)}">编辑</button><button class="row-action delete" data-delete="${escapeHtml(w.id)}">删除</button></td></tr>`).join('');
    const empty=$('#library-empty'), noMatch=words.length>0&&!shown.length; empty.classList.toggle('hidden',shown.length>0); $('.word-table').style.display=shown.length?'table':'none';
    $('strong',empty).textContent=noMatch?'没有找到匹配的单词':'这里还没有单词'; $('p',empty).textContent=noMatch?'试试其他搜索词，或切换筛选条件。':'上传一份词汇表，或手动添加你的第一个单词。'; $('#empty-add-word').style.display=noMatch?'none':'';
  }

  // Import parsing: vocabulary items may be phrases (e.g. "look forward to"),
  // and their Chinese gloss often has no part-of-speech marker.
  const ENGLISH_ITEM = /^[A-Za-z][A-Za-z'’.-]*(?:\s+[A-Za-z][A-Za-z'’.-]*){0,11}$/;
  const HEADERS = /^(word|words|english|vocabulary|phrase|单词|英文|词汇|短语|词组|释义|中文|meaning|translation)$/i;
  function isEnglishItem(value) { const text=normalize(value); return text.length<=100 && ENGLISH_ITEM.test(text); }
  function isHeader(value) { return HEADERS.test(normalize(value).replace(/[：:]$/,'')); }
  function parseLine(line) {
    const raw=normalize(line).replace(/\s+/g,' '); if(!raw)return null;
    const first=raw.split(/[\t|｜,，;；]/,1)[0]; if(isHeader(first))return null;
    let word='',meaning='',context='';
    // Delimited files and pasted lists: phrase, then optional Chinese meaning.
    const delimited=String(line).match(/^\s*(.+?)\s*(?:\t+|[|｜]|[,，;；])\s*(.*?)\s*$/);
    if(delimited && isEnglishItem(delimited[1])) { word=normalize(delimited[1]); meaning=normalize(delimited[2]); }
    // Free-form text: identify a complete English word/phrase before its Chinese gloss.
    if(!word) {
      const m=raw.match(/^([A-Za-z][A-Za-z'’.-]*(?:\s+[A-Za-z][A-Za-z'’.-]*){0,11})\s+(?=[\u3400-\u9fff（(\/])(.+)$/);
      if(m && isEnglishItem(m[1])) { word=m[1]; meaning=m[2]; }
    }
    // A phrase on its own is still a valid vocabulary entry, with meaning to be filled later.
    if(!word && isEnglishItem(raw)) word=raw;
    if(!word) return null;
    meaning=normalize(meaning);
    if(meaning && !/[\u3400-\u9fff]/.test(meaning) && /[A-Za-z]/.test(meaning) && meaning.length<100) { context=meaning; meaning=''; }
    return {word:normalize(word),meaning:meaning||PLACEHOLDER,context};
  }
  function parseRows(rows) {
    const found=[];
    for(const row of rows) {
      const cells=(Array.isArray(row)?row:[row]).map(v=>String(v??'').trim());
      while(cells.length && !cells[0])cells.shift();
      if(!cells.length || cells.every(v=>!v))continue;
      if(cells.length>1 && isHeader(cells[0]))continue;
      // Excel columns may contain a multiword phrase in the first column and a
      // Chinese definition without any POS abbreviation in the next column.
      if(cells.length>1 && isEnglishItem(cells[0])) {
        const word=normalize(cells[0]), meaning=normalize(cells[1]||''), context=cells.slice(2).map(normalize).filter(Boolean).join(' / ');
        found.push({word,meaning:meaning||PLACEHOLDER,context});
        continue;
      }
      const item=parseLine(cells.join(' ')); if(item)found.push(item);
    }
    const unique=new Map();
    for(const item of found){const key=item.word.toLowerCase();if(!unique.has(key)||unique.get(key).meaning===PLACEHOLDER&&item.meaning!==PLACEHOLDER)unique.set(key,item);}
    return [...unique.values()];
  }
  function parseText(text) { return parseRows(String(text).replace(/\r/g,'').split('\n').map(line=>line.includes('\t')?line.split('\t'):[line])); }
  async function fileToWords(file) {
    const ext=file.name.split('.').pop().toLowerCase();
    if(['xlsx','xls'].includes(ext)){if(!window.XLSX)throw Error('Excel 解析组件未加载。请联网后刷新重试。');const wb=XLSX.read(await file.arrayBuffer(),{type:'array'});return wb.SheetNames.flatMap(name=>parseRows(XLSX.utils.sheet_to_json(wb.Sheets[name],{header:1,raw:false,defval:''})));}
    if(['txt','csv'].includes(ext)){if(ext==='csv'&&window.XLSX){const wb=XLSX.read(await file.arrayBuffer(),{type:'array'});return wb.SheetNames.flatMap(n=>parseRows(XLSX.utils.sheet_to_json(wb.Sheets[n],{header:1,raw:false,defval:''})));}return parseText(await file.text());}
    if(ext==='pdf'){if(!window.pdfjsLib)throw Error('PDF 解析组件未加载。请联网后刷新重试。');pdfjsLib.GlobalWorkerOptions.workerSrc='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';const pdf=await pdfjsLib.getDocument({data:await file.arrayBuffer()}).promise;let text='';for(let i=1;i<=pdf.numPages;i++){const page=await pdf.getPage(i),items=(await page.getTextContent()).items;let lastY=null;for(const item of items){if(lastY!==null&&Math.abs(item.transform[5]-lastY)>4)text+='\n';text+=item.str+' ';lastY=item.transform[5];}text+='\n';}return parseText(text);}
    if(ext==='docx'){if(!window.mammoth)throw Error('Word 解析组件未加载。请联网后刷新重试。');const out=await mammoth.extractRawText({arrayBuffer:await file.arrayBuffer()});return parseText(out.value);}
    if(ext==='pptx'){if(!window.JSZip)throw Error('PPT 解析组件未加载。请联网后刷新重试。');const zip=await JSZip.loadAsync(await file.arrayBuffer()),names=Object.keys(zip.files).filter(n=>/^ppt\/slides\/slide\d+\.xml$/.test(n)).sort((a,b)=>Number(a.match(/slide(\d+)/)[1])-Number(b.match(/slide(\d+)/)[1]));let text='';for(const name of names){const xml=await zip.file(name).async('text'),doc=new DOMParser().parseFromString(xml,'application/xml');text+=Array.from(doc.getElementsByTagName('a:t')).map(n=>n.textContent).join(' ')+'\n';}return parseText(text);}
    if(['doc','ppt'].includes(ext))throw Error(`暂不支持旧版 .${ext} 格式，请另存为 .${ext}x 后再上传。`);throw Error(`暂不支持 .${ext} 格式。`);
  }
  async function importFiles(fileList) {
    const files=[...fileList];if(!files.length)return;const status=$('#upload-status');status.textContent=`正在解析 ${files.length} 个文件…`;
    const parsed=[],errors=[];for(const file of files){try{parsed.push(...await fileToWords(file));}catch(error){errors.push(`${file.name}：${error.message}`);}}
    const seen=new Set();pendingImport=parsed.filter(item=>{const key=item.word.toLowerCase();if(seen.has(key))return false;seen.add(key);return true;}).map(item=>({...item,selected:true}));
    $('#file-input').value='';
    if(!pendingImport.length){status.textContent=errors.length?errors.join('；'):'没有识别到英文单词或短语。TXT/CSV/Excel 可按“英文短语,中文释义”排列；释义不需要标注词性。';if(errors.length)showToast('文件解析失败，请查看上传区提示');return;}
    const already=pendingImport.filter(item=>words.some(w=>w.word.toLowerCase()===item.word.toLowerCase())).length;
    $('#import-summary').textContent=`识别到 ${pendingImport.length} 个单词或短语${already?`，其中 ${already} 个已在词库中`:''}${errors.length?`；${errors.length} 个文件无法解析`:''}。请检查后点击“加入词库”。`;
    renderImportPreview();$('#import-modal').classList.remove('hidden');status.textContent=`已识别 ${pendingImport.length} 个单词或短语，请在弹窗中确认后加入词库。`;
  }
  function renderImportPreview(){const list=$('#import-list');list.innerHTML=pendingImport.map((item,i)=>`<div class="import-row"><label class="import-select"><input type="checkbox" data-import-select="${i}" ${item.selected?'checked':''} aria-label="选择 ${escapeHtml(item.word)}"></label><strong class="import-word">${escapeHtml(item.word)}</strong><input class="import-meaning" data-import-meaning="${i}" value="${escapeHtml(item.meaning===PLACEHOLDER?'':item.meaning)}" placeholder="待补充释义" aria-label="${escapeHtml(item.word)} 的中文释义"><span class="import-existing">${words.some(w=>w.word.toLowerCase()===item.word.toLowerCase())?'已存在':''}</span></div>`).join('');updateImportCount();}
  function updateImportCount(){const count=pendingImport.filter(w=>w.selected).length;$('#import-count').textContent=count;$('#confirm-import').disabled=count===0;$('#select-all-words').checked=pendingImport.length>0&&pendingImport.every(w=>w.selected);}
  function closeImport(){pendingImport=[];$('#import-modal').classList.add('hidden');}
  function confirmImport(){const selected=pendingImport.filter(w=>w.selected);let added=0,updated=0;for(const item of selected){const existing=words.find(w=>w.word.toLowerCase()===item.word.toLowerCase()),meaning=normalize(item.meaning)||PLACEHOLDER;if(existing){if(existing.meaning===PLACEHOLDER&&meaning!==PLACEHOLDER){existing.meaning=meaning;updated++;}if(!existing.context&&item.context)existing.context=item.context;}else{words.unshift({id:uid(),word:item.word,meaning,context:item.context||'',mastered:false,createdAt:Date.now()});added++;}}const saved=save();closeImport();render();$('#upload-status').textContent=`已加入词库：新增 ${added} 个${updated?`，补充释义 ${updated} 个`:''}。可在“我的词库”查看和编辑。`;if(saved)showToast(`成功加入 ${added} 个单词${updated?`，更新 ${updated} 个释义`:''}`);}

  function similarity(a,b){const x=(a||'').replace(/[\s，。；、,.!?！？]/g,''),y=(b||'').replace(/[\s，。；、,.!?！？]/g,'');if(!x||!y||x===PLACEHOLDER||y===PLACEHOLDER)return 0;let score=0;for(const ch of new Set(x))if(y.includes(ch))score++;return score/Math.max(1,Math.min(new Set(x).size,new Set(y).size));}
  function shuffle(items){for(let i=items.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[items[i],items[j]]=[items[j],items[i]];}return items;}
  function createQuiz(mode){const candidates=words.filter(w=>!w.mastered);if(!candidates.length){showToast('先添加待复习的单词吧');return;}let pool=candidates;if(mode==='related'&&candidates.length>1){const seed=candidates[Math.floor(Math.random()*candidates.length)],related=candidates.filter(w=>w.id===seed.id||similarity(seed.meaning,w.meaning)>.15);if(related.length>1)pool=related;else showToast('暂时没有明显关联词组，将随机练习全部待复习词。');}quiz={order:shuffle(pool.map(w=>w.id)),index:0,current:null,answered:false,marked:false,sessionMarked:new Set()};showView('quiz');nextQuestion();}
  const FALLBACK_MEANINGS=['充满活力','谨慎小心','逐渐变化','表达观点','取得进步','保持平衡','引起关注','提供帮助','做出选择','产生影响','发现机会','解决问题'];
  function getChoices(correct){const unique=new Map();for(const w of words){if(w.id!==correct.id&&w.meaning!==PLACEHOLDER&&w.meaning!==correct.meaning)unique.set(w.meaning,w.meaning);}const ranked=[...unique.values()].sort((a,b)=>similarity(correct.meaning,b)-similarity(correct.meaning,a));const selected=ranked.slice(0,3);for(const candidate of shuffle([...FALLBACK_MEANINGS])){if(selected.length>=3)break;if(candidate!==correct.meaning&&!selected.includes(candidate))selected.push(candidate);}return shuffle([correct.meaning,...selected]).map(meaning=>({meaning,correct:meaning===correct.meaning}));}
  function nextQuestion(){if(!quiz)return;if(quiz.index>=quiz.order.length){finishQuiz();return;}const word=words.find(w=>w.id===quiz.order[quiz.index]);if(!word){quiz.index++;nextQuestion();return;}quiz.current=word;quiz.answered=false;quiz.marked=false;$('#quiz-word').textContent=word.word;$('#quiz-pronunciation').textContent=word.context?`上下文：${word.context}`:'';$('#quiz-counter').textContent=`${quiz.index+1} / ${quiz.order.length}`;$('#progress-fill').style.width=`${quiz.index/quiz.order.length*100}%`;$('#answer-feedback').textContent='';$('#answer-feedback').className='answer-feedback';$('#next-word').disabled=true;$('#mark-word').classList.remove('marked');$('#mark-word').innerHTML='☆ <span>记住了，标记为已掌握</span>';$('#choices').innerHTML=getChoices(word).map((option,i)=>`<button class="choice-button" data-correct="${option.correct}"><span class="choice-letter">${String.fromCharCode(65+i)}</span>${escapeHtml(option.meaning)}</button>`).join('');}
  function answer(button){if(!quiz||quiz.answered)return;quiz.answered=true;const correct=button.dataset.correct==='true';$$('.choice-button').forEach(el=>{el.disabled=true;if(el.dataset.correct==='true')el.classList.add('correct');});const feedback=$('#answer-feedback');if(correct){feedback.textContent='回答正确！记住了可以标记为已掌握。';feedback.classList.add('is-correct');}else{button.classList.add('wrong');feedback.textContent=`正确释义：${quiz.current.meaning}${quiz.current.meaning===PLACEHOLDER?'（请在词库中补充释义）':''}`;feedback.classList.add('is-wrong');}$('#next-word').disabled=false;}
  function finishQuiz(){const masteredNow=quiz.sessionMarked.size;$('#progress-fill').style.width='100%';$('#quiz-word').textContent='练习完成';$('#quiz-pronunciation').textContent='本轮标记掌握 '+masteredNow+' 个单词';$('#choices').innerHTML=`<div class="completion-card"><div class="completion-icon">✦</div><strong>这一轮完成啦！</strong><p>还有 ${words.filter(w=>!w.mastered).length} 个词等待下次复习，继续加油。</p></div>`;$('#answer-feedback').textContent='';$('#quiz-actions').innerHTML='<button class="primary-button" id="quiz-home">返回学习首页 <span>→</span></button>';$('#quiz-counter').textContent='完成';$('#quiz-home').addEventListener('click',()=>{quiz=null;$('#quiz-actions').innerHTML='<button class="mark-button" id="mark-word">☆ <span>记住了，标记为已掌握</span></button><button class="next-button" id="next-word" disabled>下一题 <span>→</span></button>';bindQuizActions();showView('home');});}
  function markWord(){if(!quiz||!quiz.answered||!quiz.current||quiz.marked)return;quiz.current.mastered=true;quiz.marked=true;quiz.sessionMarked.add(quiz.current.id);save();render();$('#mark-word').classList.add('marked');$('#mark-word').innerHTML='✓ <span>已标记为掌握</span>';showToast('已加入已掌握词汇');}
  function bindQuizActions(){$('#mark-word').addEventListener('click',markWord);$('#next-word').addEventListener('click',()=>{if(!quiz?.answered)return;quiz.index++;nextQuestion();});}
  function exportWords(){if(!words.length){showToast('词库还是空的，添加单词后再导出');return;}const lines=[['单词','中文释义','上下文','状态'],...words.map(w=>[w.word,w.meaning,w.context,w.mastered?'已掌握':'待复习'])];const csv='\uFEFF'+lines.map(row=>row.map(cell=>`"${String(cell).replace(/"/g,'""')}"`).join(',')).join('\r\n');const link=document.createElement('a');link.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));link.download='词光词库.csv';link.click();URL.revokeObjectURL(link.href);showToast('词库 CSV 已导出');}

  $('#today-label').textContent=new Intl.DateTimeFormat('zh-CN',{month:'long',day:'numeric',weekday:'short'}).format(new Date());
  $$('.nav-item').forEach(button=>button.addEventListener('click',()=>showView(button.dataset.view)));
  $$('[data-open-library]').forEach(button=>button.addEventListener('click',()=>showView('library')));
  $('.brand').addEventListener('click',e=>{e.preventDefault();showView('home');});
  $$('.study-option').forEach(button=>button.addEventListener('click',()=>{$$('.study-option').forEach(b=>b.classList.remove('selected'));button.classList.add('selected');}));
  $('#start-quiz').addEventListener('click',()=>createQuiz($('.study-option.selected')?.dataset.mode||'all'));
  $('#add-word-open').addEventListener('click',()=>openModal());$('#empty-add-word').addEventListener('click',()=>openModal());$('#close-modal').addEventListener('click',closeModal);$('#cancel-modal').addEventListener('click',closeModal);
  $('#word-modal').addEventListener('click',e=>{if(e.target===$('#word-modal'))closeModal();});
  $('#word-form').addEventListener('submit',e=>{e.preventDefault();const word=normalize($('#word-input').value),meaning=normalize($('#meaning-input').value),context=normalize($('#context-input').value),id=e.currentTarget.dataset.editId;const duplicate=words.find(w=>w.word.toLowerCase()===word.toLowerCase()&&w.id!==id);if(duplicate){showToast('这个单词已经在词库中了');return;}addOrUpdate(word,meaning,context,id);closeModal();showToast(id?'单词已更新':'单词已添加');});
  $$('.filter-tab').forEach(button=>button.addEventListener('click',()=>{$$('.filter-tab').forEach(b=>b.classList.remove('active'));button.classList.add('active');filter=button.dataset.filter;renderTable();}));$('#word-search').addEventListener('input',renderTable);
  $('#word-table-body').addEventListener('click',e=>{const edit=e.target.closest('[data-edit]'),del=e.target.closest('[data-delete]');if(edit){const w=words.find(item=>item.id===edit.dataset.edit);if(w)openModal(w);}if(del){const w=words.find(item=>item.id===del.dataset.delete);if(w&&confirm(`确定删除“${w.word}”吗？`)){words=words.filter(item=>item.id!==w.id);save();render();showToast('单词已删除');}}});
  $('#export-words').addEventListener('click',exportWords);$('#file-input').addEventListener('change',e=>importFiles(e.target.files));
  const drop=$('#drop-zone');drop.addEventListener('dragover',e=>{e.preventDefault();drop.classList.add('dragging');});drop.addEventListener('dragleave',()=>drop.classList.remove('dragging'));drop.addEventListener('drop',e=>{e.preventDefault();drop.classList.remove('dragging');importFiles(e.dataTransfer.files);});
  $('#close-import').addEventListener('click',closeImport);$('#cancel-import').addEventListener('click',closeImport);$('#import-modal').addEventListener('click',e=>{if(e.target===$('#import-modal'))closeImport();});$('#confirm-import').addEventListener('click',confirmImport);
  $('#select-all-words').addEventListener('change',e=>{pendingImport.forEach(w=>w.selected=e.target.checked);renderImportPreview();});
  $('#import-list').addEventListener('change',e=>{const check=e.target.closest('[data-import-select]');if(check){pendingImport[Number(check.dataset.importSelect)].selected=check.checked;updateImportCount();}});
  $('#import-list').addEventListener('input',e=>{const input=e.target.closest('[data-import-meaning]');if(input)pendingImport[Number(input.dataset.importMeaning)].meaning=input.value;});
  $('#choices').addEventListener('click',e=>{const button=e.target.closest('.choice-button');if(button)answer(button);});bindQuizActions();
  $('#quit-quiz').addEventListener('click',()=>{if(confirm('退出本次自测？已标记的单词会保留。')){quiz=null;showView('home');}});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'){if(!$('#word-modal').classList.contains('hidden'))closeModal();if(!$('#import-modal').classList.contains('hidden'))closeImport();}});
  const dynamicStyle=document.createElement('style');dynamicStyle.textContent='.completion-card{grid-column:1/-1;background:#faf9ff;border:1px solid #eeebfc;border-radius:16px;padding:24px;color:#77758d}.completion-icon{font-size:30px;color:#8878e0;margin-bottom:9px}.completion-card strong{display:block;color:#38374a;font-size:16px}.completion-card p{font-size:12px;line-height:1.7;margin-bottom:0}';document.head.appendChild(dynamicStyle);
  render();
})();
