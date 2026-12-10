// 서버 함수 (Vercel에서 실행) — API 키는 여기서만, 환경변수로 꺼내 써요.
export default async function handler(req, res) {
  // 1. POST 요청인지
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'POST 요청만 사용할 수 있어요.' });
  }

  // 2. API 키가 있는지
  const apiKey = process.env.GEMINI_API_KEY;
  const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
  if (!apiKey) {
    return res.status(500).json({ error: '서버에 GEMINI_API_KEY가 설정되지 않았어요. Vercel 환경변수를 확인하세요.' });
  }

  const { pdfBase64, level = '보통' } = req.body || {};
  if (!pdfBase64 || typeof pdfBase64 !== 'string') {
    return res.status(400).json({ error: 'PDF가 전달되지 않았어요.' });
  }

  // 3. 크기 확인 (3MB 이하)
  const sizeBytes = Math.floor((pdfBase64.length * 3) / 4);
  if (sizeBytes > 3 * 1024 * 1024) {
    return res.status(413).json({ error: '파일이 너무 커요. 3MB 이하로 올려 주세요.' });
  }

  // 4. 진짜 PDF인지 (PDF 파일은 항상 "%PDF"로 시작 → base64로는 "JVBER")
  if (!pdfBase64.startsWith('JVBER')) {
    return res.status(400).json({ error: 'PDF 파일이 아니에요.' });
  }

  const safeLevel = ['쉬움', '보통', '어려움'].includes(level) ? level : '보통';

  const prompt = `너는 친절한 선생님이야. 첨부한 PDF 수업 자료를 읽고 학생 복습용 객관식 퀴즈를 만들어 줘.
규칙:
- 문제는 정확히 5개, 보기는 각 4개
- 난이도: ${safeLevel}
- 모두 PDF 내용에 근거할 것 (지어내지 말 것)
- 한국어로 쉽게
- answer는 정답 보기의 번호(0부터 시작하는 숫자: 0,1,2,3)
- explanation은 왜 정답인지 1~2문장
아래 JSON 형식으로만 답해 (다른 말, 마크다운 금지):
{"title":"퀴즈 제목","questions":[{"question":"문제","options":["보기1","보기2","보기3","보기4"],"answer":0,"explanation":"해설"}]}`;

  try {
    // 5. Gemini 호출
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
    const geminiRes = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        contents: [{
          parts: [
            { inline_data: { mime_type: 'application/pdf', data: pdfBase64 } },
            { text: prompt }
          ]
        }],
        generationConfig: { responseMimeType: 'application/json', temperature: 0.7 }
      })
    });

    if (geminiRes.status === 429) {
      return res.status(429).json({ error: '요청이 너무 많아요. 1분 정도 기다렸다가 다시 해 주세요.' });
    }
    if (!geminiRes.ok) {
      const detail = await geminiRes.text();
      console.error('Gemini 오류:', geminiRes.status, detail); // Vercel Logs에서 볼 수 있어요
      return res.status(502).json({ error: `AI 호출에 실패했어요 (코드 ${geminiRes.status}). 모델 이름과 API 키를 확인하세요.` });
    }

    // 6. JSON 정리
    const data = await geminiRes.json();
    const text = (data?.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('');
    const clean = text.replace(/```json|```/g, '').trim();
    const quiz = JSON.parse(clean);

    const ok = Array.isArray(quiz.questions) && quiz.questions.length > 0 && quiz.questions.every(q =>
      typeof q.question === 'string' &&
      Array.isArray(q.options) && q.options.length === 4 &&
      Number.isInteger(q.answer) && q.answer >= 0 && q.answer <= 3
    );
    if (!ok) throw new Error('퀴즈 형식이 이상해요');

    return res.status(200).json(quiz);
  } catch (err) {
    console.error('서버 오류:', err);
    return res.status(500).json({ error: 'AI 답변을 정리하지 못했어요. 한 번 더 눌러 주세요.' });
  }
}
