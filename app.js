// 화면(브라우저)에서 돌아가는 코드 — API 키는 여기 절대 넣지 않아요!
const fileInput = document.getElementById('file');
const fileName = document.getElementById('fileName');
const levelSelect = document.getElementById('level');
const makeBtn = document.getElementById('makeBtn');
const statusEl = document.getElementById('status');
const quizBox = document.getElementById('quiz');

const MAX_MB = 3;
let pdfBase64 = null;

function setStatus(msg, isError = false) {
  statusEl.textContent = msg;
  statusEl.className = isError ? 'error' : '';
}

// 요소를 만들 때 textContent만 사용 (AI가 준 글자를 innerHTML로 넣지 않기 = 보안 규칙)
function el(tag, text = '', cls = '') {
  const e = document.createElement(tag);
  e.textContent = text;
  if (cls) e.className = cls;
  return e;
}

// 1) PDF 고르면 base64 글자로 바꿔 두기
fileInput.addEventListener('change', () => {
  const file = fileInput.files[0];
  pdfBase64 = null;
  makeBtn.disabled = true;
  quizBox.replaceChildren();
  fileName.textContent = '';
  if (!file) return;

  if (file.type !== 'application/pdf') return setStatus('PDF 파일만 올릴 수 있어요.', true);
  if (file.size > MAX_MB * 1024 * 1024) return setStatus(`파일이 너무 커요. ${MAX_MB}MB 이하로 올려 주세요.`, true);

  fileName.textContent = `선택한 파일: ${file.name}`;
  const reader = new FileReader();
  reader.onload = () => {
    pdfBase64 = reader.result.split(',')[1];
    makeBtn.disabled = false;
    setStatus('');
  };
  reader.onerror = () => setStatus('파일을 읽지 못했어요. 다른 PDF로 해 보세요.', true);
  reader.readAsDataURL(file);
});

// 2) 버튼 누르면 내 서버(/api/quiz)에 보내기
makeBtn.addEventListener('click', async () => {
  if (!pdfBase64) return;
  makeBtn.disabled = true;
  quizBox.replaceChildren();
  setStatus('AI가 퀴즈를 만들고 있어요… (10~30초 걸려요)');

  try {
    const res = await fetch('/api/quiz', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pdfBase64, level: levelSelect.value })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `문제가 생겼어요 (코드 ${res.status})`);
    renderQuiz(data);
    setStatus('');
  } catch (err) {
    setStatus(err.message, true);
  } finally {
    makeBtn.disabled = false;
  }
});

// 3) 받은 퀴즈를 화면에 그리기
function renderQuiz(quiz) {
  const total = quiz.questions.length;
  let score = 0;
  let answered = 0;

  const scoreEl = el('p', `점수: 0 / ${total}`, 'score');
  quizBox.append(el('h2', quiz.title || '복습 퀴즈'), scoreEl);

  quiz.questions.forEach((q, i) => {
    const card = el('div', '', 'sheet q');
    const feedback = el('p', '', 'feedback');
    card.append(el('h3', `Q${i + 1}. ${q.question}`));

    const buttons = q.options.map((opt, j) => {
      const btn = el('button', `${j + 1}) ${opt}`, 'opt');
      btn.addEventListener('click', () => {
        buttons.forEach(b => (b.disabled = true));
        buttons[q.answer].classList.add('right');
        if (j === q.answer) {
          score++;
          feedback.textContent = `⭕ 정답! ${q.explanation}`;
        } else {
          btn.classList.add('wrong');
          feedback.textContent = `❌ 아쉬워요. ${q.explanation}`;
        }
        answered++;
        scoreEl.textContent = `점수: ${score} / ${total}` + (answered === total ? ' — 다 풀었어요!' : '');
      });
      return btn;
    });

    card.append(...buttons, feedback);
    quizBox.append(card);
  });
}
